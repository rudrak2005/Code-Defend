"use client";

import { Check, Copy, ExternalLink, EyeOff, Share2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldInputClass } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import {
  buildProofMarkdownBadge,
  buildSocialShareUrls,
  DEFAULT_ANONYMIZED_REPO,
  type ProofCardData,
} from "@/lib/proof/proof-card-utils";
import { cn } from "@/lib/utils";

export interface ProofShareActionsProps {
  data: ProofCardData;
  appUrl: string;
  badgeBaseUrl: string;
  initialAnonymize?: boolean;
}

export function ProofShareActions({
  data,
  appUrl,
  badgeBaseUrl,
  initialAnonymize = false,
}: ProofShareActionsProps) {
  const { showToast } = useToast();
  const [anonymize, setAnonymize] = useState(initialAnonymize);
  const [customLabel, setCustomLabel] = useState(DEFAULT_ANONYMIZED_REPO);
  const [copied, setCopied] = useState(false);

  const markdown = useMemo(
    () => buildProofMarkdownBadge(data, { appUrl, badgeBaseUrl, anonymize, customLabel }),
    [data, appUrl, badgeBaseUrl, anonymize, customLabel],
  );

  const shareUrl = useMemo(() => {
    const base = `${appUrl.replace(/\/+$/, "")}/proof/${encodeURIComponent(data.slug)}`;
    if (!anonymize) return base;
    const params = new URLSearchParams({
      anon: "1",
      label: customLabel.trim() || DEFAULT_ANONYMIZED_REPO,
    });
    return `${base}?${params.toString()}`;
  }, [appUrl, data.slug, anonymize, customLabel]);

  const { xUrl, linkedInUrl } = useMemo(
    () => buildSocialShareUrls(shareUrl, data, { anonymize, customLabel }),
    [shareUrl, data, anonymize, customLabel],
  );

  const ogPreviewSrc = anonymize
    ? `/api/og/${encodeURIComponent(data.slug)}?anon=1&label=${encodeURIComponent(customLabel.trim() || DEFAULT_ANONYMIZED_REPO)}`
    : `/api/og/${encodeURIComponent(data.slug)}`;

  const handleCopyMarkdown = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      showToast("Badge markdown copied", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Could not copy markdown — select it manually.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <Card variant="action">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <EyeOff
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Private repo privacy</span>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--text)]">
            <input
              type="checkbox"
              checked={anonymize}
              onChange={(e) => setAnonymize(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>Hide repo name</span>
          </label>
        </div>

        {anonymize ? (
          <input
            type="text"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder={DEFAULT_ANONYMIZED_REPO}
            aria-label="Anonymized repository label"
            className={cn(fieldInputClass, "mt-3")}
          />
        ) : null}

        <div className="mt-5 border-t border-[var(--border)] pt-5">
          <p className="cd-body mb-2 text-[var(--text-muted)]">
            Markdown badge (paste into your GitHub PR description)
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 break-all rounded-[8px] border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 font-mono text-xs text-[var(--text)]">
              {markdown}
            </code>
            <Button variant="primary" onClick={() => void handleCopyMarkdown()}>
              {copied ? (
                <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{copied ? "Copied" : "Copy badge markdown"}</span>
            </Button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a
            href={xUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Share on X</span>
            <ExternalLink
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </a>

          <a
            href={linkedInUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Share on LinkedIn</span>
            <ExternalLink
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </a>

          <Link
            href={`/verify/${encodeURIComponent(data.slug)}`}
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            Verify signature
          </Link>
        </div>
      </Card>

      <Card variant="info">
        <p className="cd-caption mb-3">
          Link preview image (1200×630 via <code>/api/og/{data.slug}</code>)
        </p>
        <img
          src={ogPreviewSrc}
          alt={`CodeDefend signed badge preview for ${data.slug}`}
          width={1200}
          height={630}
          className="h-auto w-full rounded-[8px] border border-[var(--border)]"
        />
      </Card>
    </div>
  );
}
