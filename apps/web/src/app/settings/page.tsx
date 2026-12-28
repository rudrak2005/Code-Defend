import { AccountErasureCard } from "@/components/settings/account-erasure-card";
import { ByokSettingsPanel } from "@/components/settings/byok-settings-panel";

export default function SettingsPage() {
  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-5xl py-8 sm:py-10">
      <div className="mb-8 border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">Settings</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Add your own API key for unlimited defenses, or manage your account.
        </p>
      </div>

      <ByokSettingsPanel />
      <AccountErasureCard />
    </main>
  );
}
