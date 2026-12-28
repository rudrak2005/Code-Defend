import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, buildSecurityHeaders } from "./headers";

describe("Security headers & CSP (Day 26)", () => {
  it("allows wasm-unsafe-eval, blob workers, local Ollama, and blocks framing in prod CSP", () => {
    const prodCsp = buildContentSecurityPolicy({ isDev: false });
    expect(prodCsp).toContain("'wasm-unsafe-eval'");
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).toContain("worker-src 'self' blob:");
    expect(prodCsp).toContain("media-src 'self' blob:");
    expect(prodCsp).toContain("http://localhost:11434");
    expect(prodCsp).toContain("frame-ancestors 'none'");
    expect(prodCsp).toContain("object-src 'none'");

    const devCsp = buildContentSecurityPolicy({ isDev: true });
    expect(devCsp).toContain("'unsafe-eval'");
    expect(devCsp).toContain("'wasm-unsafe-eval'");
  });

  it("emits required hardening headers including HSTS, X-Frame-Options, and Permissions-Policy", () => {
    const headers = buildSecurityHeaders();
    const map = new Map(headers.map((h) => [h.key, h.value]));

    expect(map.get("X-Frame-Options")).toBe("DENY");
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(map.get("Permissions-Policy")).toContain("microphone=(self)");
    expect(map.get("Permissions-Policy")).toContain("camera=()");
  });
});
