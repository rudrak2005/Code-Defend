import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function PrivacyPage() {
  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-3xl py-8 sm:py-10">
      <div className="mb-8 border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">Privacy and zero-retention policy</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Built around client-side processing so your source code and voice never become permanent
          CodeDefend storage.
        </p>
      </div>

      <article className="space-y-6">
        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">What we never store</h2>
          <ul className="cd-body mt-3 list-disc space-y-2 pl-5 text-[var(--text-muted)]">
            <li>CodeDefend stores zero raw source code or full GitHub PR diffs in its database.</li>
            <li>CodeDefend stores zero raw voice audio blobs or recordings on its servers.</li>
            <li>Zero plaintext Gemini or OpenAI API keys in localStorage or PostgreSQL.</li>
            <li>Zero raw IP addresses (only SHA-256 salted hashes in security audit logs).</li>
          </ul>
        </Card>

        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">Third-party AI providers</h2>
          <p className="cd-body mt-2 text-[var(--text-muted)]">
            While CodeDefend itself does not keep your code or audio, trimmed and secret-redacted
            code slices (and audio when you pick voice mode) are sent to the AI provider you use —
            such as Google Gemini or OpenAI — to generate questions, transcribe speech, and score
            answers.
          </p>
          <p className="cd-body mt-3 text-[var(--text-muted)]">
            On <strong className="text-[var(--text)]">Google Gemini&apos;s free tier</strong>,
            submitted prompts and audio may be logged or used by Google to improve its models under
            their terms. For strict NDA or private company code, use a{" "}
            <strong className="text-[var(--text)]">paid API key</strong> or enable{" "}
            <strong className="text-[var(--text)]">local Ollama (offline mode)</strong> in Settings.
          </p>
        </Card>

        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">What metadata is stored</h2>
          <p className="cd-body mt-2 text-[var(--text-muted)]">
            Only minimal verification metadata: repository name, PR number, commit SHA, defense mode
            (<code>voice</code> or <code>text</code>), rubric scores, normalized revision topic
            tags, and the signed badge token.
          </p>
        </Card>

        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">
            DPDP Rule 6 (audit logs) and Rule 8 (right to erasure)
          </h2>
          <p className="cd-body mt-2 text-[var(--text-muted)]">
            You can permanently delete your account from Settings (
            <code>DELETE /api/v1/account</code>). Deletion wipes your local encrypted browser keys
            and removes your user row along with dependent database records via{" "}
            <code>ON DELETE CASCADE</code>: <code>defense_sessions</code>,{" "}
            <code>fsrs_concept_cards</code>, and <code>org_members</code>.
          </p>
          <p className="cd-body mt-3 text-[var(--text-muted)]">
            Per <strong className="text-[var(--text)]">DPDP Act Rule 6</strong>, only an anonymized
            security audit log entry (<code>actor_id = null</code>, with a salted SHA-256 hash
            instead of a raw IP address) is retained for 1 year.
          </p>
          <div className="mt-6">
            <Link href="/settings" className={cn(buttonVariants({ variant: "dangerOutline" }))}>
              Manage data and account deletion
            </Link>
          </div>
        </Card>
      </article>
    </main>
  );
}
