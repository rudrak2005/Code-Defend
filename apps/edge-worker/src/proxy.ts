import type { Context } from "hono";

export interface Env {
  ENVIRONMENT?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
}

export const RATE_LIMIT_MAX_PER_MIN = 60;
export const RATE_LIMIT_WINDOW_SEC = 60;
export const MAX_PROXY_BODY_BYTES = 10 * 1024 * 1024; // 10 MB cap for audio/STT & LLM payloads

export type SupportedProvider = "gemini" | "openai";

const SAFE_MODEL_PATTERN = /^[A-Za-z0-9._-]+$/;
const DEPRECATED_STT_MODELS = new Set(["whisper-1", "gpt-4o-transcribe", "gpt-4o-mini-transcribe"]);

interface LocalRateWindow {
  count: number;
  resetAtMs: number;
}

const localRateLimitMap = new Map<string, LocalRateWindow>();

export function resetLocalRateLimiter(): void {
  localRateLimitMap.clear();
}

export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip");
  if (cfIp?.trim()) return cfIp.trim();
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded?.trim()) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return "unknown";
}

/**
 * Strips CORS-breaking `x-stainless-*` headers and sensitive/hop-by-hop headers
 * before forwarding to upstream LLM providers.
 */
export function sanitizeForwardHeaders(incoming: Headers): Headers {
  const clean = new Headers();
  const blocked = new Set([
    "host",
    "origin",
    "referer",
    "content-length",
    "connection",
    "cookie",
    "authorization",
    "x-byok-key",
    "x-use-trial",
    "x-llm-provider",
    "x-llm-model",
    "x-llm-endpoint",
  ]);

  incoming.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower.startsWith("x-stainless-")) return;
    if (blocked.has(lower)) return;
    clean.set(key, value);
  });

  if (!clean.has("content-type")) {
    clean.set("content-type", "application/json");
  }

  return clean;
}

export async function checkRateLimit(
  ip: string,
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<{ allowed: boolean; count: number; remaining: number }> {
  const nowMs = Date.now();
  const bucket = Math.floor(nowMs / (RATE_LIMIT_WINDOW_SEC * 1000));
  const redisKey = `rl:llm:${ip}:${bucket}`;

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const baseUrl = env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, "");
    const res = await fetchFn(`${baseUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, RATE_LIMIT_WINDOW_SEC, "NX"],
      ]),
    });

    if (res.ok) {
      const data = (await res.json()) as Array<{ result?: number }>;
      const count = Number(data[0]?.result ?? 1);
      return {
        allowed: count <= RATE_LIMIT_MAX_PER_MIN,
        count,
        remaining: Math.max(0, RATE_LIMIT_MAX_PER_MIN - count),
      };
    }
  }

  // Fallback in-memory fixed-window limiter (used in local dev/unit tests without Upstash)
  const existing = localRateLimitMap.get(ip);
  if (!existing || nowMs >= existing.resetAtMs) {
    localRateLimitMap.set(ip, {
      count: 1,
      resetAtMs: nowMs + RATE_LIMIT_WINDOW_SEC * 1000,
    });
    return { allowed: true, count: 1, remaining: RATE_LIMIT_MAX_PER_MIN - 1 };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= RATE_LIMIT_MAX_PER_MIN,
    count: existing.count,
    remaining: Math.max(0, RATE_LIMIT_MAX_PER_MIN - existing.count),
  };
}

function buildUpstreamUrl(
  provider: SupportedProvider,
  model: string,
  endpointMode: string,
): string | null {
  if (provider === "openai") {
    if (endpointMode === "audio-transcriptions") {
      return "https://api.openai.com/v1/audio/transcriptions";
    }
    return "https://api.openai.com/v1/chat/completions";
  }

  if (endpointMode === "openai-compat") {
    return "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  }

  if (!SAFE_MODEL_PATTERN.test(model)) {
    return null;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

async function verifyAndConsumeTrialCredit(
  authHeader: string | null,
  env: Env,
  fetchFn: typeof fetch,
): Promise<{ ok: true } | { ok: false; status: 401 | 402 | 503; error: string }> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Missing Supabase JWT for trial access" };
  }
  const jwt = authHeader.slice("Bearer ".length).trim();
  if (!jwt) {
    return { ok: false, status: 401, error: "Missing Supabase JWT for trial access" };
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, status: 503, error: "Trial billing service is not configured" };
  }

  const supabaseBase = env.SUPABASE_URL.replace(/\/+$/, "");

  const userRes = await fetchFn(`${supabaseBase}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${jwt}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: "Invalid Supabase session token" };
  }
  const userData = (await userRes.json()) as { id?: string };
  if (!userData.id) {
    return { ok: false, status: 401, error: "Invalid Supabase session payload" };
  }

  const profileRes = await fetchFn(
    `${supabaseBase}/rest/v1/users?id=eq.${encodeURIComponent(userData.id)}&select=trial_credits`,
    {
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
    },
  );
  if (!profileRes.ok) {
    return { ok: false, status: 503, error: "Failed to check trial credits" };
  }

  const rows = (await profileRes.json()) as Array<{ trial_credits?: number }>;
  const credits = Number(rows[0]?.trial_credits ?? 0);
  if (credits <= 0) {
    return {
      ok: false,
      status: 402,
      error: "No free trial credits remaining. Add a BYOK API key or upgrade.",
    };
  }

  // Optimistic atomic decrement guarded by `trial_credits=gt.0`
  const patchRes = await fetchFn(
    `${supabaseBase}/rest/v1/users?id=eq.${encodeURIComponent(userData.id)}&trial_credits=gt.0`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ trial_credits: credits - 1 }),
    },
  );

  if (!patchRes.ok) {
    return { ok: false, status: 503, error: "Failed to decrement trial credit" };
  }

  const updated = (await patchRes.json()) as Array<{ trial_credits?: number }>;
  if (!Array.isArray(updated) || updated.length === 0) {
    return {
      ok: false,
      status: 402,
      error: "No free trial credits remaining. Add a BYOK API key or upgrade.",
    };
  }

  return { ok: true };
}

export async function handleLlmProxy(
  c: Context<{ Bindings: Env }>,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const start = performance.now();
  const fetchFn = options.fetchImpl ?? fetch;
  const reqUrl = new URL(c.req.url);

  // Never allow API keys in query strings (prevents key leakage into proxy/CDN access logs).
  if (reqUrl.searchParams.has("key") || reqUrl.searchParams.has("api_key")) {
    return c.json(
      { error: "API keys must be sent in the X-BYOK-Key header, never in URL query params." },
      400,
    );
  }

  const env: Env = c.env ?? {};
  const ip = extractClientIp(c.req.raw.headers);
  const rateLimit = await checkRateLimit(ip, env, fetchFn);
  if (!rateLimit.allowed) {
    return c.json({ error: "Rate limit exceeded (60 requests/min/IP)." }, 429, {
      "Retry-After": String(RATE_LIMIT_WINDOW_SEC),
      "X-RateLimit-Limit": String(RATE_LIMIT_MAX_PER_MIN),
      "X-RateLimit-Remaining": "0",
    });
  }

  const rawProvider = (c.req.header("x-llm-provider") ?? "gemini").toLowerCase();
  if (rawProvider !== "gemini" && rawProvider !== "openai") {
    return c.json({ error: "Unsupported provider. Allowed: gemini, openai." }, 400);
  }
  const provider: SupportedProvider = rawProvider;
  const model =
    c.req.header("x-llm-model") ??
    (provider === "gemini" ? "gemini-3.1-flash-lite" : "gpt-transcribe");
  if (DEPRECATED_STT_MODELS.has(model.trim().toLowerCase())) {
    return c.json(
      {
        error: `Deprecated STT model "${model}" is not supported. Use gemini-3.5-transcribe or gpt-transcribe.`,
      },
      400,
    );
  }
  const endpointMode = (c.req.header("x-llm-endpoint") ?? "native").toLowerCase();
  const upstreamUrl = buildUpstreamUrl(provider, model, endpointMode);
  if (!upstreamUrl) {
    return c.json({ error: "Invalid model identifier." }, 400);
  }

  const contentLength = Number(c.req.header("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_PROXY_BODY_BYTES) {
    return c.json({ error: "Payload exceeds 10 MB limit." }, 413);
  }

  const useTrial = (c.req.header("x-use-trial") ?? "").toLowerCase() === "true";
  let apiKey = "";
  let mode: "byok" | "trial" = "byok";

  if (useTrial) {
    mode = "trial";
    const trialCheck = await verifyAndConsumeTrialCredit(
      c.req.header("authorization") ?? null,
      env,
      fetchFn,
    );
    if (!trialCheck.ok) {
      return c.json({ error: trialCheck.error }, trialCheck.status);
    }

    apiKey = provider === "gemini" ? (env.GEMINI_API_KEY ?? "") : (env.OPENAI_API_KEY ?? "");
    if (!apiKey) {
      return c.json({ error: `Server trial key is not configured for ${provider}.` }, 503);
    }
  } else {
    const byokKey = (c.req.header("x-byok-key") ?? "").trim();
    if (byokKey.length < 10) {
      return c.json({ error: "Missing or invalid X-BYOK-Key header." }, 401);
    }
    apiKey = byokKey;
  }

  const forwardHeaders = sanitizeForwardHeaders(c.req.raw.headers);
  if (provider === "gemini" && endpointMode !== "openai-compat") {
    forwardHeaders.set("x-goog-api-key", apiKey);
  } else {
    forwardHeaders.set("authorization", `Bearer ${apiKey}`);
  }

  const bodyBuffer = await c.req.arrayBuffer();
  if (bodyBuffer.byteLength > MAX_PROXY_BODY_BYTES) {
    return c.json({ error: "Payload exceeds 10 MB limit." }, 413);
  }

  const upstreamRes = await fetchFn(upstreamUrl, {
    method: "POST",
    headers: forwardHeaders,
    body: bodyBuffer,
  });

  const latencyMs = Math.round((performance.now() - start) * 100) / 100;
  // Structured log: NEVER log API keys, JWTs, or user source code / prompts.
  console.info(
    JSON.stringify({
      event: "llm_proxy",
      provider,
      mode,
      status: upstreamRes.status,
      latency_ms: latencyMs,
    }),
  );

  const responseText = await upstreamRes.text();
  return new Response(responseText, {
    status: upstreamRes.status,
    headers: {
      "Content-Type": upstreamRes.headers.get("content-type") ?? "application/json",
      "X-RateLimit-Limit": String(RATE_LIMIT_MAX_PER_MIN),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
      "X-Proxy-Mode": mode,
    },
  });
}
