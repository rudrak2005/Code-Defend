"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { getOllamaCorsCommands } from "@/lib/byok/ollama-client";

export interface OllamaCorsCommandsProps {
  fallbackOrigin: string;
}

export function OllamaCorsCommands({ fallbackOrigin }: OllamaCorsCommandsProps) {
  const { showToast } = useToast();
  const [origin, setOrigin] = useState(fallbackOrigin);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const commands = getOllamaCorsCommands(origin);

  async function handleCopy(label: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      showToast(`${label} command copied`, "success");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      showToast("Could not copy command — select it manually.", "error");
    }
  }

  return (
    <div className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
      {(
        [
          { label: "Windows PowerShell", cmd: commands.powershell },
          { label: "Windows CMD", cmd: commands.cmd },
          { label: "macOS / Linux", cmd: commands.unix },
        ] as const
      ).map(({ label, cmd }) => (
        <div key={label} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="min-w-0 flex-1">
            <p className="cd-caption">{label}</p>
            <code className="mt-1 block break-all font-mono text-sm text-[var(--text)]">{cmd}</code>
          </div>
          <Button variant="secondary" onClick={() => void handleCopy(label, cmd)}>
            {copied === label ? (
              <Check
                className="h-4 w-4 text-[var(--accent)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : (
              <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            {copied === label ? "Copied" : "Copy"}
          </Button>
        </div>
      ))}
    </div>
  );
}
