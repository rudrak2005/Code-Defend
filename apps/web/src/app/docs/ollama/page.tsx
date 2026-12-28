import Link from "next/link";
import { OllamaCorsCommands } from "@/components/docs/ollama-cors-commands";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function OllamaDocsPage() {
  const fallbackOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? "https://codedefend.dev").replace(
    /\/+$/,
    "",
  );

  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-3xl py-8 sm:py-10">
      <div className="mb-8 border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">Local Ollama guide</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Run CodeDefend defenses locally on your computer with zero cloud LLM calls.
        </p>
      </div>

      <article className="space-y-6">
        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">Allow browser access with OLLAMA_ORIGINS</h2>
          <p className="cd-body mt-2 text-[var(--text-muted)]">
            Start Ollama with this site&apos;s origin allowed (localhost-only guard enforced):
          </p>
          <OllamaCorsCommands fallbackOrigin={fallbackOrigin} />
        </Card>

        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">Pull a fast local coding model</h2>
          <pre className="mt-3 overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-4 font-mono text-sm text-[var(--text)]">
            ollama pull qwen2.5-coder:7b
          </pre>
          <p className="cd-body mt-3 text-[var(--text-muted)]">
            CodeDefend enforces strict loopback-only URLs (<code>localhost</code>,{" "}
            <code>127.0.0.1</code>, <code>[::1]</code>) so local mode can never send code to an
            external host.
          </p>
        </Card>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/settings" className={cn(buttonVariants({ variant: "primary" }))}>
            Test Ollama in Settings
          </Link>
          <Link href="/privacy" className={cn(buttonVariants({ variant: "secondary" }))}>
            Privacy policy
          </Link>
        </div>
      </article>
    </main>
  );
}
