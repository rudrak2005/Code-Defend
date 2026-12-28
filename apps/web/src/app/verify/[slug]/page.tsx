import { createDbClient, defenseSessions, eq } from "@codedefend/db";
import { verifyProofCard, type Ed25519Jwk, type ProofVerificationResult } from "@codedefend/rubric";
import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProofVerifier } from "@/components/verify/proof-verifier";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface VerifyPageProps {
  params: Promise<{ slug: string }>;
}

export default async function VerifyProofPage({ params }: VerifyPageProps) {
  const { slug } = await params;

  const databaseUrl = process.env.DATABASE_URL;
  const rawPublicJwk = process.env.ED25519_PUBLIC_KEY_JWK?.trim();

  let session: {
    repoFullName: string;
    prNumber: number;
    commitSha: string;
    overallScore: number | null;
    passed: boolean;
    ed25519Jws: string | null;
    isPublicBadge: boolean;
  } | null = null;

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
          ed25519Jws: defenseSessions.ed25519Jws,
          isPublicBadge: defenseSessions.isPublicBadge,
        })
        .from(defenseSessions)
        .where(eq(defenseSessions.publicSlug, slug))
        .limit(1);
      const found = rows[0];
      if (found?.isPublicBadge) {
        session = found;
      }
    } catch {
      // Allow manual client-side verification even when DB is unreachable.
    } finally {
      await close();
    }
  }

  let serverVerification: ProofVerificationResult | null = null;
  if (session?.ed25519Jws && rawPublicJwk) {
    try {
      const pubJwk = JSON.parse(rawPublicJwk) as Ed25519Jwk;
      serverVerification = await verifyProofCard(session.ed25519Jws, pubJwk);
    } catch {
      serverVerification = { valid: false, reason: "Server public signing key is invalid." };
    }
  }

  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-3xl space-y-6 py-8 sm:py-10">
      <div className="border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">Verify a signed badge</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Badge ID: <code className="text-[var(--text)]">{slug}</code>
        </p>
      </div>

      {session ? (
        <Card
          variant="stat"
          className={
            serverVerification?.valid
              ? "border-[var(--accent-border)] bg-[var(--accent-surface)]"
              : "border-[var(--warning-border)] bg-[var(--warning-surface)]"
          }
        >
          <div className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
            {serverVerification?.valid ? (
              <>
                <CheckCircle2
                  className="h-5 w-5 text-[var(--accent)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Verified signed badge</span>
              </>
            ) : (
              <>
                <XCircle
                  className="h-5 w-5 text-[var(--warning)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {serverVerification?.reason ?? "Badge verification key is not configured yet."}
                </span>
              </>
            )}
          </div>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="cd-caption">Repository and PR</dt>
              <dd className="mt-1 font-medium text-[var(--text)]">
                {session.repoFullName} #{session.prNumber}
              </dd>
            </div>
            <div>
              <dt className="cd-caption">Commit SHA</dt>
              <dd className="mt-1 font-mono text-[var(--text)]">{session.commitSha}</dd>
            </div>
            <div>
              <dt className="cd-caption">Score</dt>
              <dd className="mt-1 font-semibold text-[var(--text)]">
                {session.overallScore ?? "—"} / 100
              </dd>
            </div>
            <div>
              <dt className="cd-caption">Status</dt>
              <dd className="mt-1 text-[var(--text)]">{session.passed ? "Passed" : "Pending"}</dd>
            </div>
          </dl>
        </Card>
      ) : (
        <Card
          variant="info"
          className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center"
        >
          <p className="cd-body text-[var(--text-muted)]">
            No signed badge found for <code className="text-[var(--text)]">{slug}</code> yet. Open
            our sample badge or check a signature below.
          </p>
          <Link href="/proof/demo" className={cn(buttonVariants({ variant: "secondary" }))}>
            View sample badge
          </Link>
        </Card>
      )}

      <ProofVerifier initialJws={session?.ed25519Jws ?? ""} initialPublicJwk={rawPublicJwk ?? ""} />

      <div className="flex flex-wrap gap-3">
        <a href="/.well-known/jwks.json" className={cn(buttonVariants({ variant: "secondary" }))}>
          View public keys
        </a>
        <Link href="/" className={cn(buttonVariants({ variant: "secondary" }))}>
          Back home
        </Link>
      </div>
    </main>
  );
}
