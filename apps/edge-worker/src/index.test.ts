import { describe, expect, it } from "vitest";
import app from "./index";

describe("GET /health", () => {
  it("returns 200 OK with edge worker metadata", async () => {
    const response = await app.request("/health");
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      status: string;
      service: string;
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("codedefend-edge-worker");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("includes CORS headers allowing X-BYOK-Key", async () => {
    const response = await app.request("/health", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, X-BYOK-Key",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-headers")).toContain("X-BYOK-Key");
  });
});
