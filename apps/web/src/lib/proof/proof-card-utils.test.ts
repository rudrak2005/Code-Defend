import { describe, expect, it } from "vitest";
import {
  buildDemoProofCard,
  buildProofMarkdownBadge,
  buildSocialShareUrls,
  DEFAULT_ANONYMIZED_REPO,
  parseRubricAxes,
  resolveDisplayRepoName,
} from "./proof-card-utils";

describe("Shareable Proof Card & OG utilities (Day 24)", () => {
  const demo = buildDemoProofCard("code-defend-pr-42");

  it("extracts and clamps 4-axis scores safely from rubric JSONB", () => {
    expect(parseRubricAxes(null)).toEqual({ intent: 0, edgeCase: 0, curveball: 0, security: 0 });
    expect(
      parseRubricAxes({
        intent_score: 95.4,
        edge_case_score: 120,
        curveball_score: -5,
        security_score: 88,
      }),
    ).toEqual({ intent: 95, edgeCase: 100, curveball: 0, security: 88 });
  });

  it("anonymizes private repo names completely across display name, badge markdown, and share URLs", () => {
    expect(resolveDisplayRepoName("acme/secret-banking-core", true)).toBe(DEFAULT_ANONYMIZED_REPO);
    expect(resolveDisplayRepoName("acme/secret-banking-core", true, "Internal Ledger API")).toBe(
      "Internal Ledger API",
    );

    const privateCard = { ...demo, repoFullName: "acme/secret-banking-core" };
    const md = buildProofMarkdownBadge(privateCard, {
      appUrl: "https://codedefend.dev",
      badgeBaseUrl: "https://api.codedefend.dev",
      anonymize: true,
      customLabel: "Private Fintech API",
    });

    expect(md).not.toContain("secret-banking-core");
    expect(md).toContain("Private Fintech API");
    expect(md).toContain("?v=37ebac1abcde");
    expect(md).toContain("?anon=1");

    const { xUrl, linkedInUrl } = buildSocialShareUrls(
      "https://codedefend.dev/proof/code-defend-pr-42?anon=1",
      privateCard,
      { anonymize: true, customLabel: "Private Fintech API" },
    );
    expect(decodeURIComponent(xUrl)).not.toContain("secret-banking-core");
    expect(decodeURIComponent(xUrl)).toContain("Private Fintech API");
    expect(linkedInUrl).toContain("https://www.linkedin.com/sharing/share-offsite/?url=");
  });
});
