import { afterEach, describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/health/db", () => {
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalUrl;
    }
  });

  it("returns 503 when DATABASE_URL is not configured", async () => {
    delete process.env.DATABASE_URL;
    const response = await GET();
    expect(response.status).toBe(503);

    const body = (await response.json()) as { status: string; service: string };
    expect(body.status).toBe("unconfigured");
    expect(body.service).toBe("codedefend-db");
  });
});
