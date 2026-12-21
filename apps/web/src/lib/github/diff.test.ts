import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDiffEtagCache,
  fetchPullRequestDiff,
  filterUnifiedDiff,
  MAX_FILE_DIFF_BYTES,
} from "./diff";

function makeSection(filePath: string, body = "+const ok = true;"): string {
  return `diff --git a/${filePath} b/${filePath}\n--- a/${filePath}\n+++ b/${filePath}\n@@ -1,1 +1,2 @@\n${body}`;
}

describe("PR diff filter & accuracy benchmark (5 OSS-style PR fixtures)", () => {
  beforeEach(() => {
    clearDiffEtagCache();
    vi.clearAllMocks();
  });

  it("excludes 100% of lockfiles, minified assets, and binaries across 5 realistic PRs", () => {
    const ossPrFixtures = [
      {
        name: "Next.js web PR (pnpm-lock + hero.png + source)",
        raw: [
          makeSection("apps/web/src/auth.ts", "+export function verifyToken() { return true; }"),
          makeSection("pnpm-lock.yaml", "+packages: { foo: 1.0.0 }"),
          makeSection("apps/web/public/hero.png", "GIT binary patch\nliteral 1234"),
        ].join("\n"),
        expectedKept: ["apps/web/src/auth.ts"],
        expectedSkipped: ["pnpm-lock.yaml", "apps/web/public/hero.png"],
      },
      {
        name: "npm library PR (package-lock + minified bundle + source)",
        raw: [
          makeSection("src/parser.ts", "+export function parse() {}"),
          makeSection("package-lock.json", '+  "lockfileVersion": 3'),
          makeSection("assets/widget.min.js", "+!function(){var a=1}()"),
          makeSection("assets/widget.js.map", '+{"version":3}'),
        ].join("\n"),
        expectedKept: ["src/parser.ts"],
        expectedSkipped: ["package-lock.json", "assets/widget.min.js", "assets/widget.js.map"],
      },
      {
        name: "Yarn React PR (yarn.lock + font + stylesheet + component)",
        raw: [
          makeSection("components/Modal.tsx", "+export const Modal = () => null;"),
          makeSection("yarn.lock", "+react@^19.0.0:"),
          makeSection(
            "public/fonts/inter.woff2",
            "Binary files /dev/null and b/public/fonts/inter.woff2 differ",
          ),
          makeSection("public/styles.min.css", "+body{margin:0}"),
        ].join("\n"),
        expectedKept: ["components/Modal.tsx"],
        expectedSkipped: ["yarn.lock", "public/fonts/inter.woff2", "public/styles.min.css"],
      },
      {
        name: "Rust service PR (Cargo.lock + logo.jpg + main.rs)",
        raw: [
          makeSection("src/main.rs", '+fn main() { println!("hi"); }'),
          makeSection("Cargo.lock", "+version = 3"),
          makeSection("docs/architecture.jpg", "GIT binary patch"),
        ].join("\n"),
        expectedKept: ["src/main.rs"],
        expectedSkipped: ["Cargo.lock", "docs/architecture.jpg"],
      },
      {
        name: "Go microservice PR (go.sum + dist artifact + handler.go)",
        raw: [
          makeSection("internal/handler.go", "+func Handle() error { return nil }"),
          makeSection("go.sum", "+github.com/pkg/errors v0.9.1 h1:abc"),
          makeSection("dist/server.js", "+module.exports = {}"),
          makeSection(
            "static/banner.webp",
            "Binary files a/static/banner.webp and b/static/banner.webp differ",
          ),
        ].join("\n"),
        expectedKept: ["internal/handler.go"],
        expectedSkipped: ["go.sum", "dist/server.js", "static/banner.webp"],
      },
    ];

    for (const fixture of ossPrFixtures) {
      const result = filterUnifiedDiff(fixture.raw);
      expect(result.keptFiles, fixture.name).toEqual(fixture.expectedKept);
      expect(
        result.skippedFiles.map((s) => s.filePath),
        fixture.name,
      ).toEqual(fixture.expectedSkipped);
    }
  });

  it("auto-skips oversized generated diff sections (> 512 KB)", () => {
    const hugeBody = "+" + "x".repeat(MAX_FILE_DIFF_BYTES + 1024);
    const raw = [makeSection("src/small.ts"), makeSection("src/generated-huge.ts", hugeBody)].join(
      "\n",
    );

    const result = filterUnifiedDiff(raw);
    expect(result.keptFiles).toEqual(["src/small.ts"]);
    expect(result.skippedFiles).toEqual([
      { filePath: "src/generated-huge.ts", reason: "oversized" },
    ]);
  });

  it("uses ETag caching and returns cached diff on 304 Not Modified", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(makeSection("src/index.ts", "+export const x = 1;"), {
          status: 200,
          headers: { etag: 'W/"etag-v1"' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }));

    const first = await fetchPullRequestDiff({
      owner: "rudrak2005",
      repo: "skill-drill-code",
      prNumber: 1,
      fetchImpl: mockFetch,
    });
    expect(first.cached).toBe(false);
    expect(first.etag).toBe('W/"etag-v1"');
    expect(first.keptFiles).toEqual(["src/index.ts"]);

    const second = await fetchPullRequestDiff({
      owner: "rudrak2005",
      repo: "skill-drill-code",
      prNumber: 1,
      fetchImpl: mockFetch,
    });
    expect(second.cached).toBe(true);
    expect(second.keptFiles).toEqual(["src/index.ts"]);

    const secondHeaders = mockFetch.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(secondHeaders["If-None-Match"]).toBe('W/"etag-v1"');
  });

  it("falls back to /files endpoint when GitHub returns 406 (300-file/size limit)", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("diff too large", { status: 406 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              filename: "src/service.ts",
              status: "modified",
              patch: "@@ -1,1 +1,2 @@\n+export const ok = true;",
            },
            {
              filename: "pnpm-lock.yaml",
              status: "modified",
              patch: "@@ -1,1 +1,2 @@\n+foo: bar",
            },
            {
              filename: "assets/logo.png",
              status: "added",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const result = await fetchPullRequestDiff({
      owner: "rudrak2005",
      repo: "big-oss-repo",
      prNumber: 42,
      githubToken: "gho_private_token",
      fetchImpl: mockFetch,
    });

    expect(result.fallbackUsed).toBe(true);
    expect(result.keptFiles).toEqual(["src/service.ts"]);
    expect(result.skippedFiles.map((s) => s.filePath)).toEqual([
      "pnpm-lock.yaml",
      "assets/logo.png",
    ]);

    const firstHeaders = mockFetch.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(firstHeaders.Authorization).toBe("Bearer gho_private_token");
  });
});
