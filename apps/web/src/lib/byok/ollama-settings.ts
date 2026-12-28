import {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  isLocalOllamaUrl,
  normalizeOllamaBaseUrl,
  type OllamaSettings,
} from "./ollama-client";

const STORAGE_KEY = "codedefend_ollama_settings_v1";

export const DEFAULT_OLLAMA_SETTINGS: OllamaSettings = {
  enabled: false,
  baseUrl: DEFAULT_OLLAMA_BASE_URL,
  model: DEFAULT_OLLAMA_MODEL,
};

/**
 * Loads non-secret local Ollama preferences (enabled toggle, localhost URL, model name).
 * Strictly enforces loopback URLs so saved settings can never point to a cloud host.
 */
export function loadOllamaSettings(): OllamaSettings {
  if (typeof window === "undefined") return DEFAULT_OLLAMA_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_OLLAMA_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<OllamaSettings>;
    const candidateUrl =
      typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
        ? normalizeOllamaBaseUrl(parsed.baseUrl)
        : DEFAULT_OLLAMA_BASE_URL;
    return {
      enabled: Boolean(parsed.enabled) && isLocalOllamaUrl(candidateUrl),
      baseUrl: isLocalOllamaUrl(candidateUrl) ? candidateUrl : DEFAULT_OLLAMA_BASE_URL,
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_OLLAMA_MODEL,
    };
  } catch {
    return DEFAULT_OLLAMA_SETTINGS;
  }
}

export function saveOllamaSettings(next: OllamaSettings): OllamaSettings {
  const cleanUrl = normalizeOllamaBaseUrl(next.baseUrl || DEFAULT_OLLAMA_BASE_URL);
  const safe: OllamaSettings = {
    enabled: Boolean(next.enabled) && isLocalOllamaUrl(cleanUrl),
    baseUrl: isLocalOllamaUrl(cleanUrl) ? cleanUrl : DEFAULT_OLLAMA_BASE_URL,
    model: next.model.trim() || DEFAULT_OLLAMA_MODEL,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }
  return safe;
}
