import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import {
  escapeXml,
  handleBadgeGet,
  handleBadgeUpdate,
  parsePrNumberParam,
  renderBadgeSvg,
  resetLocalBadgeCache,
  type BadgeEnv,
} from "./badge";

const TEST_SECRET = "test-badge-secret-123";

function createTestApp(): Hono<{ Bindings: BadgeEnv }> {
  const testApp = new Hono<{ Bindings: BadgeEnv }>();
  testApp.get("/badge/:owner/:repo/:pr", (c) => handleBadgeGet(c));
  testApp.post("/v1/badge/update", (c) => handleBadgeUpdate(c));
  return testApp;
}

describe("Dynamic GitHub PR SVG Badge & Redis Cache (Day 23)", () => {
  beforeEach(() => {
    resetLocalBadgeCache();
  });

  it("parses PR number with or without .svg suffix", () => {
    expect(parsePrNumberParam("42.svg")).toBe(42);
    expect(parsePrNumberParam("7")).toBe(7);
    expect(parsePrNumberParam("abc.svg")).toBeNull();
    expect(parsePrNumberParam("-5.svg")).toBeNull();
  });

  it("renders emerald Verified, amber Pending, rose Retry, and orange Outdated SVGs safely", () => {
    const verified = renderBadgeSvg({ status: "verified", score: 92 });
    expect(verified).toContain("Verified 92%");
    expect(verified).toContain("#10b981");

    const pending = renderBadgeSvg({ status: "pending" });
    expect(pending).toContain("Pending");
    expect(pending).toContain("#f59e0b");

    const failed = renderBadgeSvg({ status: "failed", score: 54 });
    expect(failed).toContain("Retry 54%");
    expect(failed).toContain("#ef4444");

    const outdated = renderBadgeSvg({ status: "outdated" });
    expect(outdated).toContain("Outdated");
    expect(outdated).toContain("#f97316");

    expect(escapeXml("<script>\"x\"&'y'</script>")).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&apos;y&apos;&lt;/script&gt;",
    );
  });

  it("serves Camo-friendly SVG headers, ETag/304, and marks new commits Outdated (no stale fallback)", async () => {
    const testApp = createTestApp();
    const env = { BADGE_UPDATE_SECRET: TEST_SECRET };

    // Initially Pending (MISS)
    const initial = await testApp.request("/badge/rudrak2005/Code-Defend/42.svg", {}, env);
    expect(initial.status).toBe(200);
    expect(initial.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(initial.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(initial.headers.get("x-badge-cache")).toBe("MISS");
    const pendingEtag = initial.headers.get("etag") ?? "";
    expect(pendingEtag).toMatch(/^"cd-[0-9a-f]{16}"$/);
    expect(await initial.text()).toContain("Pending");

    // Update badge to Verified 92% for old commit SHA
    const updateRes = await testApp.request(
      "/v1/badge/update",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Badge-Secret": TEST_SECRET },
        body: JSON.stringify({
          owner: "rudrak2005",
          repo: "Code-Defend",
          pr: 42,
          status: "verified",
          score: 92,
          commitSha: "37ebac1abcdef",
        }),
      },
      env,
    );
    expect(updateRes.status).toBe(200);

    // Cached read with matching ?v=commit_sha (HIT, < 40ms, new ETag)
    const t0 = performance.now();
    const hit = await testApp.request(
      "/badge/rudrak2005/Code-Defend/42.svg?v=37ebac1abcdef",
      {},
      env,
    );
    const latencyMs = performance.now() - t0;
    expect(hit.status).toBe(200);
    expect(latencyMs).toBeLessThan(40);
    expect(hit.headers.get("x-badge-cache")).toBe("HIT");
    const verifiedEtag = hit.headers.get("etag") ?? "";
    expect(verifiedEtag).not.toBe(pendingEtag);
    expect(await hit.text()).toContain("Verified 92%");

    // Requesting a NEW commit SHA MUST return Outdated instead of stale Verified 92%
    const stale = await testApp.request(
      "/badge/rudrak2005/Code-Defend/42.svg?v=deadbeef1234",
      {},
      env,
    );
    expect(stale.status).toBe(200);
    expect(stale.headers.get("x-badge-cache")).toBe("MISS");
    expect(await stale.text()).toContain("Outdated");

    // Matching If-None-Match returns 304 Not Modified
    const notModified = await testApp.request(
      "/badge/rudrak2005/Code-Defend/42.svg?v=37ebac1abcdef",
      {
        headers: { "If-None-Match": verifiedEtag },
      },
      env,
    );
    expect(notModified.status).toBe(304);
  });

  it("fails closed with 503 when BADGE_UPDATE_SECRET is missing and 401 on wrong secret", async () => {
    const testApp = createTestApp();

    const missingSecret = await testApp.request("/v1/badge/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner: "rudrak2005",
        repo: "Code-Defend",
        pr: 42,
        status: "verified",
        score: 90,
      }),
    });
    expect(missingSecret.status).toBe(503);

    const wrongSecret = await testApp.request(
      "/v1/badge/update",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Badge-Secret": "wrong" },
        body: JSON.stringify({
          owner: "rudrak2005",
          repo: "Code-Defend",
          pr: 42,
          status: "verified",
          score: 90,
        }),
      },
      { BADGE_UPDATE_SECRET: TEST_SECRET },
    );
    expect(wrongSecret.status).toBe(401);
  });
});
