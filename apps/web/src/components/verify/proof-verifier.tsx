"use client";

import { verifyProofCard, type Ed25519Jwk, type ProofVerificationResult } from "@codedefend/rubric";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldLabelClass, fieldTextareaClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export interface ProofVerifierProps {
  initialJws?: string;
  initialPublicJwk?: string;
}

export function ProofVerifier({ initialJws = "", initialPublicJwk = "" }: ProofVerifierProps) {
  const [jws, setJws] = useState(initialJws);
  const [publicJwkInput, setPublicJwkInput] = useState(initialPublicJwk);
  const [result, setResult] = useState<ProofVerificationResult | null>(null);
  const [checking, setChecking] = useState(false);

  const runVerify = async (candidateJws: string): Promise<void> => {
    setChecking(true);
    try {
      const parsedJwk = JSON.parse(publicJwkInput) as Ed25519Jwk;
      const checked = await verifyProofCard(candidateJws, parsedJwk);
      setResult(checked);
    } catch (err) {
      setResult({
        valid: false,
        reason:
          err instanceof Error
            ? `${err.message} Paste valid signing key JSON from the link above and try again.`
            : "Signing key JSON looks invalid. Copy it again from the public keys link and retry.",
      });
    } finally {
      setChecking(false);
    }
  };

  const handleTamperOneChar = (): void => {
    const trimmed = jws.trim();
    if (!trimmed) return;
    const last = trimmed.slice(-1);
    const tampered = `${trimmed.slice(0, -1)}${last === "A" ? "B" : "A"}`;
    setJws(tampered);
    void runVerify(tampered);
  };

  return (
    <Card variant="action">
      <h2 className="cd-h3 text-[var(--text)]">Check a signed badge</h2>
      <p className="cd-body mt-1 text-[var(--text-muted)]">
        Verify any signed badge directly in your browser using the key from{" "}
        <a href="/.well-known/jwks.json" className={cn(buttonVariants({ variant: "link" }))}>
          public keys
        </a>
        .
      </p>

      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor="verify-jws" className={fieldLabelClass}>
            Badge signature token
          </label>
          <textarea
            id="verify-jws"
            rows={3}
            value={jws}
            onChange={(e) => setJws(e.target.value)}
            placeholder="Paste the full signed badge token..."
            className={cn(fieldTextareaClass, "mt-2 font-mono")}
          />
        </div>

        <div>
          <label htmlFor="verify-jwk" className={fieldLabelClass}>
            Public signing key (JSON)
          </label>
          <textarea
            id="verify-jwk"
            rows={3}
            value={publicJwkInput}
            onChange={(e) => setPublicJwkInput(e.target.value)}
            placeholder='{"kty":"OKP","crv":"Ed25519","x":"..."}'
            className={cn(fieldTextareaClass, "mt-2 font-mono")}
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <Button
            variant="primary"
            loading={checking}
            disabled={!jws.trim() || !publicJwkInput.trim()}
            onClick={() => void runVerify(jws)}
          >
            {checking ? "Checking..." : "Verify badge"}
          </Button>

          <Button
            variant="secondary"
            disabled={!jws.trim() || !publicJwkInput.trim()}
            onClick={handleTamperOneChar}
          >
            <ShieldAlert
              className="h-4 w-4 text-[var(--warning)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Test tamper detection</span>
          </Button>
        </div>
      </div>

      {result ? (
        <StatusAlert tone={result.valid ? "success" : "error"} className="mt-4">
          <p className="font-semibold">
            {result.valid ? "Verified — authentic signed badge" : `Not valid — ${result.reason}`}
          </p>
          {result.payload ? (
            <pre className="mt-2 overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs text-[var(--text)]">
              {JSON.stringify(result.payload, null, 2)}
            </pre>
          ) : null}
        </StatusAlert>
      ) : null}
    </Card>
  );
}
