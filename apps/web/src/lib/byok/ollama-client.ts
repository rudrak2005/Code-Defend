export const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";
export const DEFAULT_OLLAMA_MODEL = "qwen2.5-coder:7b";

export interface OllamaSettings {
  enabled: boolean;
  baseUrl: string;
  model: string;
}

export interface OllamaCorsCommands {
  unix: string;
  powershell: string;
  cmd: string;
}

export interface OllamaHealthResult {
  ok: boolean;
  latencyMs: number;
  models: string[];
  corsLikely: boolean;
  error?: string;
  corsCommands: OllamaCorsCommands;
}

export interface OllamaChatInput {
  baseUrl?: string;
  model?: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  fetchImpl?: typeof fetch;
}

const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Strictly enforces local-only loopback URLs so NDA Mode can NEVER silently send code to a cloud host.
 */
export function isLocalOllamaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return ALLOWED_LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function normalizeOllamaBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, "");
}

export function getOllamaCorsCommands(origin = "https://codedefend.dev"): OllamaCorsCommands {
  const safeOrigin = origin.trim() || "https://codedefend.dev";
  return {
    unix: `OLLAMA_ORIGINS="${safeOrigin}" ollama serve`,
    powershell: `$env:OLLAMA_ORIGINS="${safeOrigin}"; ollama serve`,
    cmd: `set OLLAMA_ORIGINS=${safeOrigin} && ollama serve`,
  };
}

export async function testOllamaConnection(
  baseUrl: string = DEFAULT_OLLAMA_BASE_URL,
  origin?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OllamaHealthResult> {
  const normalized = normalizeOllamaBaseUrl(baseUrl);
  const corsCommands = getOllamaCorsCommands(
    origin ?? (typeof window !== "undefined" ? window.location.origin : "https://codedefend.dev"),
  );

  if (!isLocalOllamaUrl(normalized)) {
    return {
      ok: false,
      latencyMs: 0,
      models: [],
      corsLikely: false,
      error: "NDA Mode only allows local loopback hosts (localhost, 127.0.0.1, or [::1]).",
      corsCommands,
    };
  }

  const start = performance.now();
  try {
    const res = await fetchImpl(`${normalized}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Math.round(performance.now() - start);

    if (!res.ok) {
      return {
        ok: false,
        latencyMs,
        models: [],
        corsLikely: res.status === 403,
        error: `Ollama returned HTTP ${res.status}.`,
        corsCommands,
      };
    }

    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const models = (data.models ?? [])
      .map((m) => m.name?.trim() ?? "")
      .filter((name) => name.length > 0);

    return {
      ok: true,
      latencyMs,
      models,
      corsLikely: false,
      corsCommands,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const message = err instanceof Error ? err.message : "Failed to reach local Ollama.";
    // Browser CORS rejections surface as TypeError ("Failed to fetch" / "Load failed").
    const corsLikely = err instanceof TypeError || /fetch|cors|network/i.test(message);
    return {
      ok: false,
      latencyMs,
      models: [],
      corsLikely,
      error: corsLikely
        ? "Could not connect to local Ollama (is it running with OLLAMA_ORIGINS allowed?)."
        : message,
      corsCommands,
    };
  }
}

/**
 * Sends a zero-cloud local chat completion request directly to `http://localhost:11434/api/chat`.
 */
export async function chatWithLocalOllama(input: OllamaChatInput): Promise<{
  text: string;
  model: string;
  latencyMs: number;
}> {
  const baseUrl = normalizeOllamaBaseUrl(input.baseUrl ?? DEFAULT_OLLAMA_BASE_URL);
  if (!isLocalOllamaUrl(baseUrl)) {
    throw new Error("NDA Mode blocked non-local URL. Only localhost / 127.0.0.1 is allowed.");
  }

  const model = input.model?.trim() || DEFAULT_OLLAMA_MODEL;
  const fetchFn = input.fetchImpl ?? fetch;
  const start = performance.now();

  const res = await fetchFn(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      options: {
        temperature: input.temperature ?? 0.1,
      },
      messages: [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: input.userPrompt },
      ],
    }),
  });

  const latencyMs = Math.round(performance.now() - start);
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Local Ollama error (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  const text = data.message?.content?.trim() ?? "";
  if (!text) {
    throw new Error("Local Ollama returned an empty message.");
  }

  return { text, model, latencyMs };
}
