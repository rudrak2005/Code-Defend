"use client";

import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { StatusAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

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
        throw new Error(body.error ?? "Could not save consent. Please try again.");
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save consent. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <p className="font-semibold text-[var(--text)]">Privacy notice</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-[var(--text)]">No source code stored by CodeDefend:</strong>{" "}
            Code is sliced in your browser and never saved in our database. Redacted snippets are
            sent to the AI provider (free-tier providers may retain prompts under their terms — use
            a paid key or local Ollama for strict NDAs).
          </li>
          <li>
            <strong className="text-[var(--text)]">No audio stored:</strong> Voice recordings are
            transcribed and discarded; only scores and badge signatures are kept.
          </li>
          <li>
            <strong className="text-[var(--text)]">Account control:</strong> Security audit logs are
            kept for 1 year per DPDP Rule 6. You can delete your account anytime.
          </li>
        </ul>
      </div>

      <div className="space-y-3 border-t border-[var(--border)] pt-5">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-[var(--text)]">
          <input
            type="checkbox"
            checked={age18Confirmed}
            onChange={(e) => setAge18Confirmed(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
          />
          <span>
            <strong>I confirm that I am 18 years of age or older</strong> (required under the
            Digital Personal Data Protection Act, 2023).
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 text-sm text-[var(--text)]">
          <input
            type="checkbox"
            checked={dpdpConsentAccepted}
            onChange={(e) => setDpdpConsentAccepted(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
          />
          <span className="text-[var(--text-muted)]">
            I consent to CodeDefend storing my GitHub username, PR defense metadata, scores, and
            signed badge metadata as described above.
          </span>
        </label>
      </div>

      {error ? <StatusAlert tone="error">{error}</StatusAlert> : null}

      <Button
        type="submit"
        variant="primary"
        disabled={!canSubmit}
        loading={submitting}
        className="w-full"
      >
        {!submitting ? <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" /> : null}
        <span>{submitting ? "Activating account..." : "Confirm and continue"}</span>
      </Button>
    </form>
  );
}
