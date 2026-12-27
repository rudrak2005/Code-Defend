"use client";

import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Terminal,
  Trash2,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  deleteByokKey,
  getByokKeyMetadata,
  loadByokKey,
  saveByokKey,
  validateByokKey,
  type ByokProvider,
  type ByokStorageMode,
  type KeyMetadata,
  type KeyValidationResult,
} from "@/lib/byok/key-store";
import {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  getOllamaCorsCommands,
  testOllamaConnection,
  type OllamaHealthResult,
} from "@/lib/byok/ollama-client";

interface ProviderFormState {
  input: string;
  show: boolean;
  storageMode: ByokStorageMode;
  meta: KeyMetadata | null;
  saving: boolean;
  testing: boolean;
  status: KeyValidationResult | null;
  message: string | null;
}

const INITIAL_PROVIDER: ProviderFormState = {
  input: "",
  show: false,
  storageMode: "indexeddb",
  meta: null,
  saving: false,
  testing: false,
  status: null,
  message: null,
};

export function ByokSettingsPanel() {
  const [providers, setProviders] = useState<Record<ByokProvider, ProviderFormState>>({
    gemini: { ...INITIAL_PROVIDER },
    openai: { ...INITIAL_PROVIDER },
  });

  const [ollamaEnabled, setOllamaEnabled] = useState(false);
  const [ollamaUrl, setOllamaUrl] = useState(DEFAULT_OLLAMA_BASE_URL);
  const [ollamaModel, setOllamaModel] = useState(DEFAULT_OLLAMA_MODEL);
  const [ollamaTesting, setOllamaTesting] = useState(false);
  const [ollamaHealth, setOllamaHealth] = useState<OllamaHealthResult | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://codedefend.dev");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
    void (async () => {
      const [geminiMeta, openaiMeta] = await Promise.all([
        getByokKeyMetadata("gemini"),
        getByokKeyMetadata("openai"),
      ]);
      setProviders((prev) => ({
        gemini: { ...prev.gemini, meta: geminiMeta },
        openai: { ...prev.openai, meta: openaiMeta },
      }));
    })();
  }, []);

  const updateProvider = (provider: ByokProvider, patch: Partial<ProviderFormState>): void => {
    setProviders((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], ...patch },
    }));
  };

  const handleSaveKey = async (provider: ByokProvider): Promise<void> => {
    const state = providers[provider];
    if (!state.input.trim()) {
      updateProvider(provider, { message: "Enter an API key first." });
      return;
    }
    updateProvider(provider, { saving: true, message: null, status: null });
    try {
      const meta = await saveByokKey(provider, state.input, state.storageMode);
      updateProvider(provider, {
        input: "",
        meta,
        message: `Saved encrypted (${meta.storageMode === "indexeddb" ? "AES-GCM IndexedDB" : "Session Memory"}) · ${meta.lastFourHint}`,
      });
    } catch (err) {
      updateProvider(provider, {
        message: err instanceof Error ? err.message : "Failed to save key.",
      });
    } finally {
      updateProvider(provider, { saving: false });
    }
  };

  const handleTestKey = async (provider: ByokProvider): Promise<void> => {
    const state = providers[provider];
    updateProvider(provider, { testing: true, status: null, message: null });
    try {
      const candidateKey = state.input.trim() || (await loadByokKey(provider)) || "";
      const result = await validateByokKey(provider, candidateKey);
      updateProvider(provider, { status: result });
    } finally {
      updateProvider(provider, { testing: false });
    }
  };

  const handleDeleteKey = async (provider: ByokProvider): Promise<void> => {
    await deleteByokKey(provider);
    updateProvider(provider, {
      input: "",
      meta: null,
      status: null,
      message: "Key deleted from local vault.",
    });
  };

  const handleTestOllama = async (): Promise<void> => {
    setOllamaTesting(true);
    setOllamaHealth(null);
    try {
      const res = await testOllamaConnection(ollamaUrl, origin);
      setOllamaHealth(res);
      const firstModel = res.models[0];
      if (res.ok && firstModel && !res.models.includes(ollamaModel)) {
        setOllamaModel(firstModel);
      }
    } finally {
      setOllamaTesting(false);
    }
  };

  const handleCopy = async (label: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(label);
      setTimeout(() => setCopiedCmd(null), 2000);
    } catch {
      setCopiedCmd(null);
    }
  };

  const corsCommands = getOllamaCorsCommands(origin);

  const providerLabels: Array<{ id: ByokProvider; title: string; placeholder: string }> = [
    {
      id: "gemini",
      title: "Google Gemini API Key (Probes, STT 3.5 Transcribe, Grader)",
      placeholder: "AIza... or AQ...",
    },
    {
      id: "openai",
      title: "OpenAI API Key (Optional gpt-transcribe STT)",
      placeholder: "sk-...",
    },
  ];

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
              <KeyRound className="h-4 w-4" />
              <span>Encrypted BYOK Key Vault</span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Keys are encrypted locally with Web Crypto <strong>AES-GCM 256</strong>{" "}
              (non-extractable device key in <code>IndexedDB</code>) or kept in session memory only.{" "}
              <strong>0 plaintext keys</strong> in <code>localStorage</code> or server DB.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero Plaintext Storage
          </span>
        </div>

        <div className="space-y-5">
          {providerLabels.map(({ id, title, placeholder }) => {
            const p = providers[id];
            return (
              <div key={id} className="rounded-lg border border-[var(--border)] bg-zinc-950/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`byok-${id}`} className="text-sm font-medium text-zinc-100">
                    {title}
                  </label>
                  {p.meta ? (
                    <span className="rounded bg-emerald-950/70 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                      Stored {p.meta.lastFourHint} ({p.meta.storageMode})
                    </span>
                  ) : (
                    <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                      Not configured
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <div className="relative min-w-[240px] flex-1">
                    <input
                      id={`byok-${id}`}
                      type={p.show ? "text" : "password"}
                      value={p.input}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => updateProvider(id, { input: e.target.value })}
                      placeholder={placeholder}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--muted)] px-3 py-2 pr-9 font-mono text-xs text-zinc-100 outline-none focus:border-[var(--primary)]"
                    />
                    <button
                      type="button"
                      aria-label={p.show ? "Hide API key" : "Show API key"}
                      onClick={() => updateProvider(id, { show: !p.show })}
                      className="absolute right-2.5 top-2 cursor-pointer text-zinc-400 hover:text-zinc-200"
                    >
                      {p.show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <select
                    aria-label={`${id} storage mode`}
                    value={p.storageMode}
                    onChange={(e) =>
                      updateProvider(id, { storageMode: e.target.value as ByokStorageMode })
                    }
                    className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-2.5 py-2 text-xs text-zinc-200"
                  >
                    <option value="indexeddb">AES-GCM IndexedDB</option>
                    <option value="session">Session Memory Only</option>
                  </select>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={p.saving}
                    onClick={() => void handleSaveKey(id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-50"
                  >
                    {p.saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Save Encrypted
                  </button>

                  <button
                    type="button"
                    disabled={p.testing}
                    onClick={() => void handleTestKey(id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-[var(--muted)] disabled:opacity-50"
                  >
                    {p.testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Test Key
                  </button>

                  {p.meta ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteKey(id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-800/60 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  ) : null}

                  {p.status ? (
                    <span
                      role="status"
                      className={`inline-flex items-center gap-1 text-xs ${
                        p.status.ok ? "text-emerald-300" : "text-red-300"
                      }`}
                    >
                      {p.status.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      {p.status.ok
                        ? `Valid (${p.status.latencyMs} ms)`
                        : `${p.status.error ?? "Invalid key"} (${p.status.latencyMs} ms)`}
                    </span>
                  ) : null}
                </div>

                {p.message ? <p className="mt-2 text-xs text-zinc-300">{p.message}</p> : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <WifiOff className="h-4 w-4" />
              <span>Local Ollama NDA Mode (Zero Cloud Calls)</span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              For strict NDA / enterprise repos. Browser calls{" "}
              <code>http://localhost:11434/api/chat</code> directly — zero external network
              requests.
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-200">
            <input
              type="checkbox"
              checked={ollamaEnabled}
              onChange={(e) => setOllamaEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            <span>{ollamaEnabled ? "NDA Local Mode ON" : "Enable Local Mode"}</span>
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-[var(--muted-foreground)]">
            Local Ollama Endpoint (loopback only)
            <input
              type="text"
              value={ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-[var(--primary)]"
            />
          </label>

          <label className="text-xs text-[var(--muted-foreground)]">
            Local Model Name
            {ollamaHealth?.ok && ollamaHealth.models.length > 0 ? (
              <select
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100"
              >
                {ollamaHealth.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-[var(--primary)]"
              />
            )}
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={ollamaTesting}
            onClick={() => void handleTestOllama()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--muted)] px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-50"
          >
            {ollamaTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Test Local Ollama
          </button>

          {ollamaHealth ? (
            <span
              role="status"
              className={`inline-flex items-center gap-1 text-xs ${
                ollamaHealth.ok ? "text-emerald-300" : "text-amber-300"
              }`}
            >
              {ollamaHealth.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {ollamaHealth.ok
                ? `Connected (${ollamaHealth.models.length} models · ${ollamaHealth.latencyMs} ms)`
                : ollamaHealth.error}
            </span>
          ) : null}
        </div>

        <div className="mt-5 rounded-lg border border-[var(--border)] bg-zinc-950 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Terminal className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>1-Click OLLAMA_ORIGINS Setup Guide (Fixes Browser CORS)</span>
          </div>
          <div className="space-y-2 text-xs">
            {(
              [
                { label: "Windows PowerShell", cmd: corsCommands.powershell },
                { label: "Windows CMD", cmd: corsCommands.cmd },
                { label: "macOS / Linux", cmd: corsCommands.unix },
              ] as const
            ).map(({ label, cmd }) => (
              <div
                key={label}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-zinc-900 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase tracking-wide text-[var(--muted-foreground)]">
                    {label}
                  </p>
                  <code className="break-all font-mono text-[11px] text-emerald-300">{cmd}</code>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(label, cmd)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                >
                  <Copy className="h-3 w-3" />
                  {copiedCmd === label ? "Copied!" : "Copy"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
