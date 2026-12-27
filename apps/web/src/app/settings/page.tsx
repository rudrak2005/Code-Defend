import { ShieldCheck } from "lucide-react";
import { ByokSettingsPanel } from "@/components/settings/byok-settings-panel";

export default function SettingsPage() {
  return (
    <main className="mx-auto min-h-[calc(100vh-3.5rem)] max-w-4xl px-6 py-10">
      <div className="mb-8 border-b border-[var(--border)] pb-5">
        <div className="mb-1 flex items-center gap-2 text-xs font-medium text-[var(--primary)]">
          <ShieldCheck className="h-4 w-4" />
          <span>Privacy & Bring Your Own Key (BYOK)</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Local NDA Mode</h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          Store your Gemini or OpenAI key in an AES-GCM encrypted browser vault, or run CodeDefend
          100% locally via Ollama with zero cloud calls.
        </p>
      </div>

      <ByokSettingsPanel />
    </main>
  );
}
