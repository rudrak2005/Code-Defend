"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";

export function OnboardingForm() {
  const router = useRouter();
  const [age18Confirmed, setAge18Confirmed] = useState(false);
  const [dpdpConsentAccepted, setDpdpConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = age18Confirmed && dpdpConsentAccepted && !submitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age18Confirmed,
          dpdpConsentAccepted,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Failed to save consent");
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save consent");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)] p-4 text-xs leading-relaxed text-[var(--muted-foreground)]">
        <p className="mb-2 font-semibold text-zinc-200">
          DPDP Act 2023 — Itemized Data Processing Notice
        </p>
        <ul className="list-disc space-y-1.5 pl-4">
          <li>
            <strong>Zero Raw Code Storage:</strong> PR diffs are sliced locally in your browser via{" "}
            <code>web-tree-sitter</code> WASM. Raw source code is never stored in our database.
          </li>
          <li>
            <strong>Zero Raw Audio Storage:</strong> Voice recordings are transcribed and discarded;
            only rubric scores, commit SHA, and Ed25519 proof signatures are retained.
          </li>
          <li>
            <strong>Security Audit Logs:</strong> Login and consent events (with SHA-256 hashed IP)
            are retained for 1 year per DPDP Rule 6. You can erase your account anytime.
          </li>
        </ul>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--border)] p-3.5 text-sm transition hover:border-zinc-700">
        <input
          type="checkbox"
          checked={age18Confirmed}
          onChange={(e) => setAge18Confirmed(e.target.checked)}
          className="mt-1 h-4 w-4 accent-[var(--primary)]"
        />
        <span>
          <strong>I confirm that I am 18 years of age or older</strong> (required under the Digital
          Personal Data Protection Act, 2023).
        </span>
      </label>

      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--border)] p-3.5 text-sm transition hover:border-zinc-700">
        <input
          type="checkbox"
          checked={dpdpConsentAccepted}
          onChange={(e) => setDpdpConsentAccepted(e.target.checked)}
          className="mt-1 h-4 w-4 accent-[var(--primary)]"
        />
        <span>
          I consent to CodeDefend storing my GitHub username, PR defense metadata, rubric scores,
          and Ed25519 proof signatures as described above.
        </span>
      </label>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={!canSubmit}
        className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <CheckCircle2 className="h-4 w-4" />
        )}
        <span>{submitting ? "Activating account..." : "Confirm & Continue to Dashboard"}</span>
      </button>
    </form>
  );
}
