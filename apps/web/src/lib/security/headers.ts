export interface SecurityHeader {
  key: string;
  value: string;
}

/**
 * Builds production Content-Security-Policy allowing:
 * - `'wasm-unsafe-eval'` for client-side `web-tree-sitter` WASM parsing
 * - `worker-src 'self' blob:` for the off-main-thread AST Web Worker
 * - Local Ollama NDA loopback endpoints (`localhost:11434` / `127.0.0.1:11434`)
 * - Local audio playback (`media-src 'self' blob:`)
 */
export function buildContentSecurityPolicy(options: { isDev?: boolean } = {}): string {
  const isDev = options.isDev ?? process.env.NODE_ENV !== "production";
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'"
    : "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";

  const directives = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://avatars.githubusercontent.com https://api.codedefend.dev http://localhost:8787 http://127.0.0.1:8787",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "connect-src 'self' http://localhost:11434 http://127.0.0.1:11434 http://localhost:8787 http://127.0.0.1:8787 https://generativelanguage.googleapis.com https://api.openai.com https://*.supabase.co https://api.codedefend.dev",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}

export function buildSecurityHeaders(): SecurityHeader[] {
  return [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy() },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    },
    {
      key: "Permissions-Policy",
      value: "microphone=(self), camera=(), geolocation=()",
    },
  ];
}
