const SENSITIVE_HEADERS = new Set([
  "x-byok-key",
  "authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-goog-api-key",
  "x-razorpay-signature",
  "paddle-signature",
  "x-hub-signature-256",
  "x-badge-secret",
]);

const SENSITIVE_BODY_KEYS = new Set([
  "apikey",
  "api_key",
  "byokkey",
  "primarytranscript",
  "curveballanswer",
  "transcript",
  "audio",
  "audiobytes",
  "sourcecode",
  "rawcode",
  "diff",
  "code",
  "privatejwk",
  "privatekey",
  "token",
  "secret",
  "password",
]);

const INLINE_SECRET_PATTERN =
  /(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC )?PRIVATE KEY-----)/g;

export interface ScrubbableEvent {
  message?: string;
  request?: {
    url?: string;
    headers?: Record<string, string>;
    data?: unknown;
  };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  [key: string]: unknown;
}

export function scrubStringSecrets(input: string): string {
  return input.replace(INLINE_SECRET_PATTERN, "[REDACTED]");
}

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[DEPTH_LIMIT]";
  if (typeof value === "string") return scrubStringSecrets(value);
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, "");
      if (SENSITIVE_BODY_KEYS.has(normalized) || SENSITIVE_HEADERS.has(key.toLowerCase())) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = scrubValue(entry, depth + 1);
      }
    }
    return out;
  }
  return value;
}

/**
 * Sentry `beforeSend`-compatible scrubber (Day 27).
 * Strips API keys, auth headers, transcripts, audio buffers, and raw source code
 * before any error telemetry leaves the application.
 */
export function scrubEventForObservability<T extends ScrubbableEvent>(event: T): T {
  const cloned = scrubValue(event) as T;

  if (cloned.request?.url) {
    try {
      const parsed = new URL(cloned.request.url);
      for (const key of ["key", "api_key", "token", "access_token"]) {
        if (parsed.searchParams.has(key)) {
          parsed.searchParams.set(key, "[REDACTED]");
        }
      }
      cloned.request.url = parsed.toString();
    } catch {
      cloned.request.url = scrubStringSecrets(cloned.request.url);
    }
  }

  if (cloned.request?.headers) {
    const cleanHeaders: Record<string, string> = {};
    for (const [key, val] of Object.entries(cloned.request.headers)) {
      cleanHeaders[key] = SENSITIVE_HEADERS.has(key.toLowerCase())
        ? "[REDACTED]"
        : scrubStringSecrets(val);
    }
    cloned.request.headers = cleanHeaders;
  }

  return cloned;
}
