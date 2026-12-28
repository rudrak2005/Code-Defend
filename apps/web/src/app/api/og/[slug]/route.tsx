import { createDbClient, defenseSessions, eq } from "@codedefend/db";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import {
  buildDemoProofCard,
  parseRubricAxes,
  resolveDisplayRepoName,
  type ProofCardData,
} from "@/lib/proof/proof-card-utils";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
): Promise<ImageResponse> {
  const { slug } = await context.params;
  const anon = request.nextUrl.searchParams.get("anon") === "1";
  const customLabel = request.nextUrl.searchParams.get("label") ?? undefined;

  let card: ProofCardData = buildDemoProofCard(slug);

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const { db, close } = createDbClient(databaseUrl);
    try {
      const rows = await db
        .select({
          repoFullName: defenseSessions.repoFullName,
          prNumber: defenseSessions.prNumber,
          commitSha: defenseSessions.commitSha,
          overallScore: defenseSessions.overallScore,
          passed: defenseSessions.passed,
          rubricJson: defenseSessions.rubricJson,
          ed25519Jws: defenseSessions.ed25519Jws,
          isPublicBadge: defenseSessions.isPublicBadge,
          createdAt: defenseSessions.createdAt,
        })
        .from(defenseSessions)
        .where(eq(defenseSessions.publicSlug, slug))
        .limit(1);

      const row = rows[0];
      if (row?.isPublicBadge) {
        card = {
          slug,
          repoFullName: row.repoFullName,
          prNumber: row.prNumber,
          commitSha: row.commitSha,
          username: "verified-author",
          overallScore: row.overallScore ?? 0,
          passed: row.passed,
          axes: parseRubricAxes(row.rubricJson),
          isVerified: Boolean(row.ed25519Jws && row.passed),
          createdAtIso: row.createdAt.toISOString(),
        };
      }
    } catch {
      // Fallback to demo/preview card when DB is unavailable.
    } finally {
      await close();
    }
  }

  const displayRepo = resolveDisplayRepoName(card.repoFullName, anon, customLabel);
  const axes = [
    { label: "Intent & Data Flow (25%)", score: card.axes.intent },
    { label: "Edge Cases & Failures (25%)", score: card.axes.edgeCase },
    { label: "Debugging Curveball (30%)", score: card.axes.curveball },
    { label: "Tradeoffs & Security (20%)", score: card.axes.security },
  ];

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "1200px",
        height: "630px",
        backgroundColor: "#09090b",
        color: "#fafafa",
        padding: "56px",
        fontFamily: "sans-serif",
        border: "2px solid #27272a",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              backgroundColor: "#10b981",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#09090b",
              fontWeight: 800,
              fontSize: "22px",
            }}
          >
            C
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            CodeDefend
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: "10px 20px",
            borderRadius: "999px",
            backgroundColor: card.passed ? "rgba(16,185,129,0.16)" : "rgba(245,158,11,0.16)",
            border: card.passed ? "1px solid #10b981" : "1px solid #f59e0b",
            color: card.passed ? "#6ee7b7" : "#fcd34d",
            fontSize: "20px",
            fontWeight: 600,
          }}
        >
          {card.isVerified ? "Verified Signed Badge" : "PR Defense Summary"}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", maxWidth: "700px" }}>
          <div style={{ fontSize: "22px", color: "#a1a1aa", marginBottom: "10px" }}>
            PR #{card.prNumber} · {card.commitSha.slice(0, 7)}
          </div>
          <div style={{ fontSize: "48px", fontWeight: 800, lineHeight: 1.15 }}>{displayRepo}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginTop: "32px" }}>
            {axes.map((axis) => (
              <div
                key={axis.label}
                style={{ display: "flex", flexDirection: "column", gap: "6px" }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "18px",
                    color: "#d4d4d8",
                  }}
                >
                  <span>{axis.label}</span>
                  <span style={{ fontWeight: 700 }}>{axis.score}/100</span>
                </div>
                <div
                  style={{
                    display: "flex",
                    width: "640px",
                    height: "12px",
                    borderRadius: "999px",
                    backgroundColor: "#27272a",
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(0, Math.min(100, axis.score)) * 6.4}px`,
                      height: "12px",
                      borderRadius: "999px",
                      backgroundColor:
                        axis.score >= 75 ? "#10b981" : axis.score >= 60 ? "#f59e0b" : "#ef4444",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            width: "280px",
            height: "280px",
            borderRadius: "28px",
            backgroundColor: "#18181b",
            border: card.passed ? "3px solid #10b981" : "3px solid #f59e0b",
          }}
        >
          <div style={{ fontSize: "88px", fontWeight: 900, color: "#10b981" }}>
            {card.overallScore}
          </div>
          <div style={{ fontSize: "24px", color: "#a1a1aa" }}>out of 100</div>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "18px",
          color: "#71717a",
          borderTop: "1px solid #27272a",
          paddingTop: "18px",
        }}
      >
        <span>Zero raw source code or audio retained (DPDP Act 2023)</span>
        <span>codedefend.dev/verify/{slug}</span>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
    },
  );
}
