"use client";

import { AlertTriangle, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldInputClass } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { deleteByokKey } from "@/lib/byok/key-store";
import { cn } from "@/lib/utils";

export function AccountErasureCard() {
  const { showToast } = useToast();
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; tone: "success" | "error" | "info" } | null>(
    null,
  );

  const canDelete = confirmText.trim() === "DELETE_MY_ACCOUNT";

  const handleErase = async (): Promise<void> => {
    if (!canDelete) return;
    setBusy(true);
    setStatus(null);
    try {
      await Promise.all([deleteByokKey("gemini"), deleteByokKey("openai")]);
      const res = await fetch("/api/v1/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE_MY_ACCOUNT" }),
      });

      if (res.status === 401) {
        setStatus({
          text: "Saved browser keys removed. Sign in to delete your account.",
          tone: "info",
        });
        showToast("Local browser keys removed", "info");
        return;
      }

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setStatus({
          text: body.error ?? `Account deletion failed (${res.status}).`,
          tone: "error",
        });
        return;
      }

      setConfirmText("");
      setStatus({ text: "Your account and saved data have been deleted.", tone: "success" });
      showToast("Account deleted", "success");
    } catch {
      setStatus({ text: "Network error while deleting account.", tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card variant="info" className="mt-6 border-[var(--danger-border)] bg-[var(--danger-surface)]">
      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--danger)]">
        <AlertTriangle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        <span>Delete account</span>
      </div>
      <p className="cd-body mt-2 text-[var(--text-muted)]">
        Permanently removes your saved browser keys, defense sessions, and revision topics. See what
        is removed and kept on the{" "}
        <Link
          href="/privacy"
          className={cn(
            buttonVariants({ variant: "link" }),
            "text-[var(--danger)] hover:text-[var(--text)]",
          )}
        >
          Privacy page
        </Link>
        .
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="text"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder="Type DELETE_MY_ACCOUNT"
          aria-label="Type DELETE_MY_ACCOUNT to confirm permanent account deletion"
          className={cn(
            fieldInputClass,
            "flex-1 border-[var(--danger-border)] font-mono focus-visible:border-[var(--danger)] focus-visible:ring-[var(--danger)]",
          )}
        />
        <Button
          variant="danger"
          disabled={!canDelete}
          loading={busy}
          onClick={() => void handleErase()}
        >
          {!busy ? <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" /> : null}
          <span>{busy ? "Deleting..." : "Delete account"}</span>
        </Button>
      </div>

      {status ? (
        <StatusAlert tone={status.tone} className="mt-4">
          {status.text}
        </StatusAlert>
      ) : null}
    </Card>
  );
}
