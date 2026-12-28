"use client";

import { Check, ChevronDown, Copy, ExternalLink, Eye, EyeOff, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldInputClass, fieldLabelClass } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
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
import { loadOllamaSettings, saveOllamaSettings } from "@/lib/byok/ollama-settings";
import { cn } from "@/lib/utils";

interface ProviderFormState {
  input: string;
  show: boolean;
  storageMode: ByokStorageMode;
  meta: KeyMetadata | null;
  saving: boolean;
  testing: boolean;
  status: KeyValidationResult | null;
  message: string | null;
  messageTone: "success" | "error" | "info";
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
  messageTone: "info",
};

export function ByokSettingsPanel() {
  const { showToast } = useToast();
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
    const savedOllama = loadOllamaSettings();
    setOllamaEnabled(savedOllama.enabled);
    setOllamaUrl(savedOllama.baseUrl);
    setOllamaModel(savedOllama.model);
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

  const persistOllama = (enabled: boolean, baseUrl: string, model: string): void => {
    saveOllamaSettings({ enabled, baseUrl, model });
  };

  const updateProvider = (provider: ByokProvider, patch: Partial<ProviderFormState>): void => {
    setProviders((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], ...patch },
    }));
  };

  const handleSaveKey = async (provider: ByokProvider): Promise<void> => {
    const state = providers[provider];
    if (!state.input.trim()) {
      updateProvider(provider, { message: "Enter an API key first.", messageTone: "error" });
      return;
    }
    updateProvider(provider, { saving: true, message: null, status: null });
    try {
      const meta = await saveByokKey(provider, state.input, state.storageMode);
      updateProvider(provider, {
        input: "",
        meta,
        message: `Saved (${meta.storageMode === "indexeddb" ? "encrypted on this device" : "this tab only"}) · ${meta.lastFourHint}`,
        messageTone: "success",
      });
      showToast(`${provider === "gemini" ? "Gemini" : "OpenAI"} key saved`, "success");
    } catch (err) {
      updateProvider(provider, {
        message: err instanceof Error ? err.message : "Failed to save key.",
        messageTone: "error",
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
      message: "Key removed from your browser.",
      messageTone: "info",
    });
    showToast("Key removed", "info");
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
        persistOllama(ollamaEnabled, ollamaUrl, firstModel);
      }
    } finally {
      setOllamaTesting(false);
    }
  };

  const handleCopy = async (label: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(label);
      showToast(`${label} command copied`, "success");
      setTimeout(() => setCopiedCmd(null), 2000);
    } catch {
      showToast("Could not copy command — select it manually.", "error");
    }
  };

  const corsCommands = getOllamaCorsCommands(origin);

  const providerLabels: Array<{
    id: ByokProvider;
    title: string;
    description: string;
    placeholder: string;
    getKeyUrl?: string;
    primary?: boolean;
  }> = [
    {
      id: "gemini",
      title: "Gemini API key",
      description: "Used to generate questions, transcribe voice answers, and score defenses.",
      placeholder: "AIza... or AQ...",
      getKeyUrl: "https://aistudio.google.com/apikey",
      primary: true,
    },
    {
      id: "openai",
      title: "Optional voice key (OpenAI)",
      description: "Only needed if you want to transcribe voice answers with OpenAI.",
      placeholder: "sk-...",
    },
  ];

  return (
    <div className="space-y-6">
      <Card variant="action">
        <div className="mb-6">
          <h2 className="cd-h3 text-[var(--text)]">API keys</h2>
          <p className="cd-body mt-1 text-[var(--text-muted)]">
            Stored encrypted on this device — never saved to our database.
          </p>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {providerLabels.map(
            ({ id, title, description, placeholder, getKeyUrl, primary }, idx) => {
              const p = providers[id];
              return (
                <div key={id} className={idx > 0 ? "pt-6" : "pb-6"}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <label htmlFor={`byok-${id}`} className={fieldLabelClass}>
                          {title}
                        </label>
                        {getKeyUrl ? (
                          <a
                            href={getKeyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn(
                              buttonVariants({ variant: "link" }),
                              "!inline-flex items-center gap-1 text-xs",
                            )}
                          >
                            Get a key
                            <ExternalLink
                              className="h-4 w-4"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </a>
                        ) : null}
                      </div>
                      <p className="cd-body mt-1 text-[var(--text-muted)]">{description}</p>
                    </div>
                    <span
                      className={cn(
                        "text-xs font-medium",
                        p.meta ? "text-[var(--accent)]" : "text-[var(--text-muted)]",
                      )}
                    >
                      {p.meta ? `Saved ${p.meta.lastFourHint}` : "Not added"}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <div className="relative min-w-0 flex-1">
                      <input
                        id={`byok-${id}`}
                        type={p.show ? "text" : "password"}
                        value={p.input}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(e) => updateProvider(id, { input: e.target.value })}
                        placeholder={placeholder}
                        className={cn(fieldInputClass, "pr-11 font-mono")}
                      />
                      <button
                        type="button"
                        aria-label={p.show ? "Hide API key" : "Show API key"}
                        title={p.show ? "Hide API key" : "Show API key"}
                        onClick={() => updateProvider(id, { show: !p.show })}
                        className="absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text)]"
                      >
                        {p.show ? (
                          <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <select
                      aria-label={`${id} storage mode`}
                      value={p.storageMode}
                      onChange={(e) =>
                        updateProvider(id, { storageMode: e.target.value as ByokStorageMode })
                      }
                      className={cn(fieldInputClass, "sm:w-64")}
                    >
                      <option value="indexeddb">Stored encrypted on this device</option>
                      <option value="session">This tab only</option>
                    </select>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Button
                      variant={primary ? "primary" : "secondary"}
                      loading={p.saving}
                      onClick={() => void handleSaveKey(id)}
                    >
                      {p.saving ? "Saving..." : "Save key"}
                    </Button>

                    <Button
                      variant="secondary"
                      loading={p.testing}
                      onClick={() => void handleTestKey(id)}
                    >
                      {p.testing ? "Testing..." : "Test key"}
                    </Button>

                    {p.meta ? (
                      <Button variant="dangerOutline" onClick={() => void handleDeleteKey(id)}>
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>Remove</span>
                      </Button>
                    ) : null}
                  </div>

                  {p.status ? (
                    <StatusAlert tone={p.status.ok ? "success" : "error"} className="mt-3">
                      {p.status.ok
                        ? "Key works and is ready to use."
                        : `${p.status.error ?? "This key didn't work."} Check for extra spaces or create a new key and try again.`}
                    </StatusAlert>
                  ) : null}

                  {p.message ? (
                    <StatusAlert tone={p.messageTone} className="mt-3">
                      {p.message}
                    </StatusAlert>
                  ) : null}
                </div>
              );
            },
          )}
        </div>
      </Card>

      <details className="group rounded-[12px] border border-[var(--border)] bg-[var(--surface)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-[12px] px-4 py-4 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-raised)] marker:content-none sm:px-6">
          <span>Advanced</span>
          <ChevronDown
            className="h-4 w-4 text-[var(--text-muted)] transition-transform group-open:rotate-180"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </summary>

        <div className="border-t border-[var(--border)] p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="cd-h3 text-[var(--text)]">Local Ollama (offline mode)</h3>
              <p className="cd-body mt-1 text-[var(--text-muted)]">
                Run models on your own computer via <code>http://localhost:11434</code> with no
                cloud calls.
              </p>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--text)]">
              <input
                type="checkbox"
                checked={ollamaEnabled}
                onChange={(e) => {
                  const nextEnabled = e.target.checked;
                  setOllamaEnabled(nextEnabled);
                  persistOllama(nextEnabled, ollamaUrl, ollamaModel);
                  showToast(
                    nextEnabled ? "Offline Ollama mode enabled" : "Offline Ollama mode disabled",
                    "info",
                  );
                }}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>{ollamaEnabled ? "Enabled" : "Enable local mode"}</span>
            </label>
          </div>

          <p className="cd-caption mt-2">
            When enabled, questions and grading run directly on your computer — cloud voice
            transcription is disabled so nothing leaves your device.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ollama-url" className={fieldLabelClass}>
                Local Ollama endpoint
              </label>
              <input
                id="ollama-url"
                type="text"
                value={ollamaUrl}
                onChange={(e) => {
                  const nextUrl = e.target.value;
                  setOllamaUrl(nextUrl);
                  persistOllama(ollamaEnabled, nextUrl, ollamaModel);
                }}
                className={cn(fieldInputClass, "mt-2 font-mono")}
              />
            </div>

            <div>
              <label htmlFor="ollama-model" className={fieldLabelClass}>
                Local model name
              </label>
              {ollamaHealth?.ok && ollamaHealth.models.length > 0 ? (
                <select
                  id="ollama-model"
                  value={ollamaModel}
                  onChange={(e) => {
                    const nextModel = e.target.value;
                    setOllamaModel(nextModel);
                    persistOllama(ollamaEnabled, ollamaUrl, nextModel);
                  }}
                  className={cn(fieldInputClass, "mt-2 font-mono")}
                >
                  {ollamaHealth.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="ollama-model"
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => {
                    const nextModel = e.target.value;
                    setOllamaModel(nextModel);
                    persistOllama(ollamaEnabled, ollamaUrl, nextModel);
                  }}
                  className={cn(fieldInputClass, "mt-2 font-mono")}
                />
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              loading={ollamaTesting}
              onClick={() => void handleTestOllama()}
            >
              {ollamaTesting ? "Testing..." : "Test connection"}
            </Button>
          </div>

          {ollamaHealth ? (
            <StatusAlert tone={ollamaHealth.ok ? "success" : "warning"} className="mt-3">
              {ollamaHealth.ok
                ? `Connected (${ollamaHealth.models.length} models)`
                : ollamaHealth.error}
            </StatusAlert>
          ) : null}

          <div className="mt-6 border-t border-[var(--border)] pt-5">
            <p className="mb-2 text-sm font-semibold text-[var(--text)]">
              Setup commands for this origin
            </p>
            <div className="divide-y divide-[var(--border)]">
              {(
                [
                  { label: "Windows PowerShell", cmd: corsCommands.powershell },
                  { label: "Windows CMD", cmd: corsCommands.cmd },
                  { label: "macOS / Linux", cmd: corsCommands.unix },
                ] as const
              ).map(({ label, cmd }) => (
                <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="cd-caption">{label}</p>
                    <code className="break-all font-mono text-xs text-[var(--text)]">{cmd}</code>
                  </div>
                  <Button variant="secondary" onClick={() => void handleCopy(label, cmd)}>
                    {copiedCmd === label ? (
                      <Check
                        className="h-4 w-4 text-[var(--accent)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{copiedCmd === label ? "Copied" : "Copy"}</span>
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}
