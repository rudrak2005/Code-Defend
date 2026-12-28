import { Lock } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function ByokDocsPage() {
  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-3xl py-8 sm:py-10">
      <div className="mb-8 border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">Bring your own key</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Use your own Gemini or OpenAI API key with zero server-side key storage.
        </p>
      </div>

      <article className="space-y-6">
        <Card variant="info">
          <h2 className="cd-h3 flex items-center gap-2 text-[var(--text)]">
            <Lock
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>How your key is protected</span>
          </h2>
          <ul className="cd-body mt-3 list-disc space-y-2 pl-5 text-[var(--text-muted)]">
            <li>
              Your API key is{" "}
              <strong className="text-[var(--text)]">stored encrypted on this device</strong> (or
              kept in memory for the current tab only).
            </li>
            <li>CodeDefend never saves API keys to cookies, URL links, or our server database.</li>
            <li>Requests pass through a stateless relay header and are never logged or stored.</li>
          </ul>
        </Card>

        <Card variant="info">
          <h2 className="cd-h3 text-[var(--text)]">Supported models</h2>
          <ul className="cd-body mt-3 list-disc space-y-2 pl-5 text-[var(--text-muted)]">
            <li>
              Questions and grading:{" "}
              <code className="text-[var(--text)]">gemini-3.1-flash-lite</code>
            </li>
            <li>
              Voice transcription: <code className="text-[var(--text)]">gemini-3.5-transcribe</code>{" "}
              or <code className="text-[var(--text)]">gpt-transcribe</code>
            </li>
          </ul>
        </Card>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/settings" className={cn(buttonVariants({ variant: "primary" }))}>
            Open key settings
          </Link>
          <Link href="/docs/ollama" className={cn(buttonVariants({ variant: "secondary" }))}>
            Offline Ollama guide
          </Link>
        </div>
      </article>
    </main>
  );
}
