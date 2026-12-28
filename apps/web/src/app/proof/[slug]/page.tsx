import { createDbClient, defenseSessions, eq } from "@codedefend/db";
import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { ProofShareActions } from "@/components/proof/proof-share-actions";
import { Card } from "@/components/ui/card";
import {
  buildDemoProofCard,
  parseRubricAxes,
  resolveDisplayRepoName,
  type ProofCardData,
} from "@/lib/proof/proof-card-utils";

export const dynamic = "force-dynamic";

interface ProofPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ anon?: string; label?: string }>;
}

async function loadProofCard(slug: string): Promise<ProofCardData> {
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
        return {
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
      // Fallback to preview card when DB is unreachable.
    } finally {
      await close();
    }
  }

  return buildDemoProofCard(slug);
}

export async function generateMetadata({
  params,
  searchParams,
}: ProofPageProps): Promise<Metadata> {
  const { slug } = await params;
  const query = await searchParams;
  const card = await loadProofCard(slug);
  const anon = query.anon === "1";
  const displayName = resolveDisplayRepoName(card.repoFullName, anon, query.label);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

  const ogQuery = anon
    ? `?anon=1&label=${encodeURIComponent(query.label ?? "Private Fintech API")}`
    : "";
  const ogImageUrl = `${appUrl}/api/og/${encodeURIComponent(slug)}${ogQuery}`;
  const title = `CodeDefend signed badge: ${displayName} PR #${card.prNumber} (${card.overallScore}/100)`;
  const description = "Verified 60-second PR defense signed badge. No raw source code stored.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function ProofCardPage({ params, searchParams }: ProofPageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const card = await loadProofCard(slug);
  const anon = query.anon === "1";
  const displayRepo = resolveDisplayRepoName(card.repoFullName, anon, query.label);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const badgeBaseUrl = process.env.NEXT_PUBLIC_EDGE_WORKER_URL ?? "http://localhost:8787";

  const axes = [
    { label: "Intent and data flow", weight: "25%", score: card.axes.intent },
    { label: "Edge cases and failures", weight: "25%", score: card.axes.edgeCase },
    { label: "Follow-up question", weight: "30%", score: card.axes.curveball },
    { label: "Tradeoffs and security", weight: "20%", score: card.axes.security },
  ];

  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-3xl space-y-6 py-8 sm:py-10">
      <Card variant="stat" className="border-[var(--accent-border)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-6">
          <div className="min-w-0">
            <p className="cd-caption text-[var(--accent)]">
              {card.isVerified ? "Signed badge" : "Proof summary"}
            </p>
            <h1 className="cd-h1 mt-1 break-words text-[var(--text)]">{displayRepo}</h1>
            <p className="cd-body mt-1 text-[var(--text-muted)]">
              PR #{card.prNumber} · commit <code>{card.commitSha.slice(0, 7)}</code> · zero raw
              source code retained
            </p>
          </div>

          <div className="text-right">
            <div className="font-mono text-4xl font-bold text-[var(--text)]">
              {card.overallScore}
            </div>
            <div className="cd-caption">/ 100</div>
          </div>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          {axes.map((axis) => (
            <div key={axis.label}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[var(--text)]">
                  {axis.label} <span className="text-[var(--text-muted)]">({axis.weight})</span>
                </span>
                <span className="font-mono font-semibold text-[var(--text)]">{axis.score}</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-raised)]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, axis.score))}%`,
                    backgroundColor:
                      axis.score >= 75
                        ? "var(--accent)"
                        : axis.score >= 60
                          ? "var(--warning)"
                          : "var(--danger)",
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-2 border-t border-[var(--border)] pt-5 text-sm text-[var(--text-muted)]">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-[var(--accent)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>Public metadata only — no private source code or voice audio is ever exposed.</span>
        </div>
      </Card>

      <ProofShareActions
        data={card}
        appUrl={appUrl}
        badgeBaseUrl={badgeBaseUrl}
        initialAnonymize={anon}
      />
    </main>
  );
}
