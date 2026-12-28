import { and, createDbClient, gt, eq, sql, users } from "@codedefend/db";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const RATE_LIMIT_MAX_PER_MIN = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

interface RateWindow {
  count: number;
  resetAt: number;
}

const localRateWindows = new Map<string, RateWindow>();

export function resetApiRateLimiter(): void {
  localRateWindows.clear();
}

export function getClientIp(request: NextRequest): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf?.trim()) return cf.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff?.trim()) return xff.split(",")[0]?.trim() || "unknown";
  return "local";
}

async function checkRateLimit(request: NextRequest): Promise<boolean> {
  const ip = getClientIp(request);
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, "");
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      const bucket = Math.floor(Date.now() / RATE_LIMIT_WINDOW_MS);
      const key = `rl:web:${ip}:${bucket}`;
      const res = await fetch(`${upstashUrl}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, Math.ceil(RATE_LIMIT_WINDOW_MS / 1000), "NX"],
        ]),
      });
      if (res.ok) {
        const data = (await res.json()) as Array<{ result?: number }>;
        return Number(data[0]?.result ?? 1) <= RATE_LIMIT_MAX_PER_MIN;
      }
    } catch {
      // Fall through to in-memory limiter if Upstash is unreachable.
    }
  }

  const now = Date.now();
  const existing = localRateWindows.get(ip);
  if (!existing || now >= existing.resetAt) {
    localRateWindows.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  existing.count += 1;
  return existing.count <= RATE_LIMIT_MAX_PER_MIN;
}

export type LlmAuthResult =
  | { ok: true; apiKey: string; mode: "byok" | "hosted"; userId: string | null }
  | { ok: false; response: NextResponse };

/**
 * Guards server-keyed AI routes against unauthenticated abuse and credit races:
 * - Always rate-limits by client IP.
 * - Valid `X-BYOK-Key` (>= 10 chars) runs directly with the caller's key (no credit spent).
 * - Hosted server key requires an authenticated Supabase user AND atomically decrements
 *   `users.trial_credits` (`WHERE trial_credits > 0`).
 */
export async function authorizeLlmRequest(
  request: NextRequest,
  provider: "gemini" | "openai",
  options: { consumeCredit?: boolean } = {},
): Promise<LlmAuthResult> {
  const allowed = await checkRateLimit(request);
  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Too many requests. Please wait a minute and try again." },
        { status: 429 },
      ),
    };
  }

  const byokKey = request.headers.get("x-byok-key")?.trim();
  if (byokKey) {
    if (byokKey.length < 10) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Your API key looks too short. Check it in Settings and try again." },
          { status: 400 },
        ),
      };
    }
    return { ok: true, apiKey: byokKey, mode: "byok", userId: null };
  }

  const serverKey =
    provider === "gemini" ? process.env.GEMINI_API_KEY?.trim() : process.env.OPENAI_API_KEY?.trim();

  if (!serverKey) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Add your ${provider === "gemini" ? "Gemini" : "OpenAI"} API key in Settings, or sign in to use free hosted credits.`,
        },
        { status: 401 },
      ),
    };
  }

  let userId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  if (!userId) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Sign in with GitHub to use free hosted credits, or add your own API key in Settings.",
        },
        { status: 401 },
      ),
    };
  }

  const shouldConsume = options.consumeCredit ?? true;
  if (shouldConsume) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Hosted credit service is not configured. Add your own API key in Settings." },
          { status: 503 },
        ),
      };
    }

    const { db, close } = createDbClient(databaseUrl);
    try {
      const updated = await db
        .update(users)
        .set({ trialCredits: sql`${users.trialCredits} - 1` })
        .where(and(eq(users.id, userId), gt(users.trialCredits, 0)))
        .returning({ trialCredits: users.trialCredits });

      if (updated.length === 0) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error:
                "No free hosted credits left. Add your own Gemini API key in Settings for unlimited runs.",
            },
            { status: 402 },
          ),
        };
      }
    } finally {
      await close();
    }
  }

  return { ok: true, apiKey: serverKey, mode: "hosted", userId };
}
