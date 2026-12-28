import { beforeEach, describe, expect, it, vi } from "vitest";

const mockOctokitRequest = vi.fn();
const mockGetInstallationOctokit = vi.fn(async () => ({
  request: mockOctokitRequest,
}));

vi.mock("@octokit/app", () => ({
  App: vi.fn().mockImplementation(() => ({
    getInstallationOctokit: mockGetInstallationOctokit,
  })),
}));

import {
  buildCheckRunPayload,
  buildDefenseUrl,
  buildPassedCheckRunPayload,
  CHECK_RUN_NAME,
  createDefenseCheckRun,
  normalizePrivateKey,
} from "./checks";

describe("GitHub non-blocking Check Run helper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes quoted single-line escaped PEM private keys", () => {
    const raw = '"-----BEGIN RSA PRIVATE KEY-----\\nabc123\\n-----END RSA PRIVATE KEY-----\\n"';
    const normalized = normalizePrivateKey(raw);
    expect(normalized).toBe(
      "-----BEGIN RSA PRIVATE KEY-----\nabc123\n-----END RSA PRIVATE KEY-----\n",
    );
  });

  it("builds session defense URLs and pending fallback URLs", () => {
    expect(
      buildDefenseUrl({
        appUrl: "http://localhost:3000/",
        sessionId: "sess-123",
        repoFullName: "rudrak2005/skill-drill-code",
        prNumber: 7,
      }),
    ).toBe("http://localhost:3000/defend/sess-123");

    expect(
      buildDefenseUrl({
        appUrl: "https://codedefend.dev",
        sessionId: null,
        repoFullName: "rudrak2005/skill-drill-code",
        prNumber: 7,
      }),
    ).toBe("https://codedefend.dev/defend/pending?repo=rudrak2005%2Fskill-drill-code&pr=7");
  });

  it("guarantees non-blocking neutral check run by default", () => {
    const payload = buildCheckRunPayload({
      repoFullName: "rudrak2005/skill-drill-code",
      prNumber: 7,
      headSha: "abc123def4567890",
      sessionId: "sess-123",
      appUrl: "https://codedefend.dev",
    });

    expect(payload.owner).toBe("rudrak2005");
    expect(payload.repo).toBe("skill-drill-code");
    expect(payload.name).toBe(CHECK_RUN_NAME);
    expect(payload.status).toBe("completed");
    expect(payload.conclusion).toBe("neutral");
    expect(payload.details_url).toBe("https://codedefend.dev/defend/sess-123");
    expect(payload.output.summary).toContain("Start 60s Defense");
    expect(payload.output.summary).toContain("neutral");
  });

  it("uses in_progress without premature failure when requireCheckRun=true", () => {
    const payload = buildCheckRunPayload({
      repoFullName: "rudrak2005/skill-drill-code",
      prNumber: 9,
      headSha: "deadbeef12345678",
      sessionId: "sess-456",
      appUrl: "https://codedefend.dev",
      requireCheckRun: true,
    });

    expect(payload.status).toBe("in_progress");
    expect(payload.conclusion).toBeUndefined();
  });

  it("creates check run via @octokit/app installation octokit", async () => {
    mockOctokitRequest.mockResolvedValue({
      data: {
        id: 555001,
        html_url: "https://github.com/rudrak2005/skill-drill-code/runs/555001",
      },
    });

    const created = await createDefenseCheckRun({
      installationId: 999001,
      appId: "123456",
      privateKey: "-----BEGIN RSA PRIVATE KEY-----\\nfake\\n-----END RSA PRIVATE KEY-----",
      repoFullName: "rudrak2005/skill-drill-code",
      prNumber: 7,
      headSha: "abc123def4567890",
      sessionId: "sess-123",
      appUrl: "https://codedefend.dev",
    });

    expect(mockGetInstallationOctokit).toHaveBeenCalledWith(999001);
    expect(mockOctokitRequest).toHaveBeenCalledWith(
      "POST /repos/{owner}/{repo}/check-runs",
      expect.objectContaining({
        owner: "rudrak2005",
        repo: "skill-drill-code",
        status: "completed",
        conclusion: "neutral",
      }),
    );
    expect(created.checkRunId).toBe(555001);
    expect(created.conclusion).toBe("neutral");
  });

  it("builds conclusion=success check run with Camo cache-busted badge markdown", () => {
    const passed = buildPassedCheckRunPayload({
      repoFullName: "rudrak2005/Code-Defend",
      prNumber: 42,
      headSha: "37ebac1abcdef9999",
      score: 92,
      verifyUrl: "https://codedefend.dev/verify/code-defend-pr-42",
      badgeBaseUrl: "https://api.codedefend.dev",
    });

    expect(passed.status).toBe("completed");
    expect(passed.conclusion).toBe("success");
    expect(passed.output.title).toBe("CodeDefend: Verified 92%");
    expect(passed.output.summary).toContain(
      "![CodeDefend](https://api.codedefend.dev/badge/rudrak2005/Code-Defend/42.svg?v=37ebac1abcde)",
    );
    expect(passed.output.summary).toContain("https://codedefend.dev/verify/code-defend-pr-42");
  });
});
