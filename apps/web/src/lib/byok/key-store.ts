export type ByokProvider = "gemini" | "openai";
export type ByokStorageMode = "indexeddb" | "session";

export interface EncryptedByokRecord {
  provider: ByokProvider;
  ivBase64: string;
  ciphertextBase64: string;
  lastFourHint: string;
  updatedAtIso: string;
}

export interface KeyMetadata {
  provider: ByokProvider;
  lastFourHint: string;
  updatedAtIso: string;
  storageMode: ByokStorageMode;
}

export interface KeyValidationResult {
  ok: boolean;
  provider: ByokProvider;
  status: number;
  latencyMs: number;
  error?: string;
}

const DB_NAME = "codedefend_byok_v1";
const DB_VERSION = 1;
const STORE_CRYPTO_KEYS = "crypto_keys";
const STORE_SECRETS = "encrypted_secrets";
const MASTER_KEY_ID = "aes-gcm-master-v1";

// Strictly in-memory session cache (never written to localStorage or cookies).
const sessionMemorySecrets = new Map<ByokProvider, { key: string; meta: KeyMetadata }>();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function maskKeyHint(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

export function isIndexedDbAvailable(): boolean {
  return (
    typeof indexedDB !== "undefined" && typeof crypto !== "undefined" && Boolean(crypto.subtle)
  );
}

export async function generateAesGcmKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false, // non-extractable: JS can never export raw key material
    ["encrypt", "decrypt"],
  );
}

export async function encryptSecretWithKey(
  provider: ByokProvider,
  plaintext: string,
  cryptoKey: CryptoKey,
): Promise<EncryptedByokRecord> {
  const clean = plaintext.trim();
  if (!clean) {
    throw new Error("API key cannot be empty.");
  }
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(clean);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, encoded);

  return {
    provider,
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(ciphertext)),
    lastFourHint: maskKeyHint(clean),
    updatedAtIso: new Date().toISOString(),
  };
}

export async function decryptSecretWithKey(
  record: EncryptedByokRecord,
  cryptoKey: CryptoKey,
): Promise<string> {
  const iv = base64ToBytes(record.ivBase64);
  const ciphertext = base64ToBytes(record.ciphertextBase64);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ciphertext);
  return new TextDecoder().decode(plaintext);
}

function openByokDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CRYPTO_KEYS)) {
        db.createObjectStore(STORE_CRYPTO_KEYS);
      }
      if (!db.objectStoreNames.contains(STORE_SECRETS)) {
        db.createObjectStore(STORE_SECRETS, { keyPath: "provider" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB vault"));
  });
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

async function getOrCreateMasterKey(db: IDBDatabase): Promise<CryptoKey> {
  const tx = db.transaction(STORE_CRYPTO_KEYS, "readwrite");
  const store = tx.objectStore(STORE_CRYPTO_KEYS);
  const existing = (await idbRequest(store.get(MASTER_KEY_ID))) as CryptoKey | undefined;
  if (existing) return existing;

  const created = await generateAesGcmKey();
  await idbRequest(store.put(created, MASTER_KEY_ID));
  return created;
}

/**
 * Encrypts and stores a BYOK key either in AES-GCM IndexedDB or in-memory session storage.
 * NEVER writes API keys to localStorage, sessionStorage, cookies, or server DB.
 */
export async function saveByokKey(
  provider: ByokProvider,
  apiKey: string,
  storageMode: ByokStorageMode = "indexeddb",
): Promise<KeyMetadata> {
  const clean = apiKey.trim();
  if (!clean) {
    throw new Error("API key cannot be empty.");
  }

  const meta: KeyMetadata = {
    provider,
    lastFourHint: maskKeyHint(clean),
    updatedAtIso: new Date().toISOString(),
    storageMode,
  };

  if (storageMode === "session" || !isIndexedDbAvailable()) {
    const finalMeta: KeyMetadata = { ...meta, storageMode: "session" };
    sessionMemorySecrets.set(provider, { key: clean, meta: finalMeta });
    return finalMeta;
  }

  const db = await openByokDatabase();
  try {
    const cryptoKey = await getOrCreateMasterKey(db);
    const encrypted = await encryptSecretWithKey(provider, clean, cryptoKey);
    const tx = db.transaction(STORE_SECRETS, "readwrite");
    await idbRequest(tx.objectStore(STORE_SECRETS).put(encrypted));
    sessionMemorySecrets.set(provider, { key: clean, meta });
    return meta;
  } finally {
    db.close();
  }
}

export async function loadByokKey(provider: ByokProvider): Promise<string | null> {
  const mem = sessionMemorySecrets.get(provider);
  if (mem) return mem.key;

  if (!isIndexedDbAvailable()) return null;

  try {
    const db = await openByokDatabase();
    try {
      const tx = db.transaction([STORE_CRYPTO_KEYS, STORE_SECRETS], "readonly");
      const cryptoKey = (await idbRequest(tx.objectStore(STORE_CRYPTO_KEYS).get(MASTER_KEY_ID))) as
        CryptoKey | undefined;
      const record = (await idbRequest(tx.objectStore(STORE_SECRETS).get(provider))) as
        EncryptedByokRecord | undefined;
      if (!cryptoKey || !record) return null;

      const decrypted = await decryptSecretWithKey(record, cryptoKey);
      sessionMemorySecrets.set(provider, {
        key: decrypted,
        meta: {
          provider,
          lastFourHint: record.lastFourHint,
          updatedAtIso: record.updatedAtIso,
          storageMode: "indexeddb",
        },
      });
      return decrypted;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function getByokKeyMetadata(provider: ByokProvider): Promise<KeyMetadata | null> {
  const mem = sessionMemorySecrets.get(provider);
  if (mem) return mem.meta;

  if (!isIndexedDbAvailable()) return null;

  try {
    const db = await openByokDatabase();
    try {
      const tx = db.transaction(STORE_SECRETS, "readonly");
      const record = (await idbRequest(tx.objectStore(STORE_SECRETS).get(provider))) as
        EncryptedByokRecord | undefined;
      if (!record) return null;
      return {
        provider,
        lastFourHint: record.lastFourHint,
        updatedAtIso: record.updatedAtIso,
        storageMode: "indexeddb",
      };
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteByokKey(provider: ByokProvider): Promise<void> {
  sessionMemorySecrets.delete(provider);
  if (!isIndexedDbAvailable()) return;

  try {
    const db = await openByokDatabase();
    try {
      const tx = db.transaction(STORE_SECRETS, "readwrite");
      await idbRequest(tx.objectStore(STORE_SECRETS).delete(provider));
    } finally {
      db.close();
    }
  } catch {
    // Ignore deletion errors when vault doesn't exist yet.
  }
}

export function clearSessionMemorySecrets(): void {
  sessionMemorySecrets.clear();
}

/**
 * Performs a minimal live validation call directly against the provider's models endpoint
 * (target feedback < 2s). Zero secret logging.
 */
export async function validateByokKey(
  provider: ByokProvider,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KeyValidationResult> {
  const clean = apiKey.trim();
  if (!clean) {
    return { ok: false, provider, status: 400, latencyMs: 0, error: "Enter an API key first." };
  }

  const start = performance.now();
  try {
    const res =
      provider === "gemini"
        ? await fetchImpl("https://generativelanguage.googleapis.com/v1beta/models", {
            method: "GET",
            headers: { "x-goog-api-key": clean },
            signal: AbortSignal.timeout(8000),
          })
        : await fetchImpl("https://api.openai.com/v1/models", {
            method: "GET",
            headers: { Authorization: `Bearer ${clean}` },
            signal: AbortSignal.timeout(8000),
          });

    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      return {
        ok: false,
        provider,
        status: res.status,
        latencyMs,
        error:
          res.status === 401 || res.status === 403
            ? "Invalid or unauthorized API key."
            : `Provider returned HTTP ${res.status}.`,
      };
    }

    return { ok: true, provider, status: res.status, latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: false,
      provider,
      status: 0,
      latencyMs,
      error: err instanceof Error ? err.message : "Network error while validating API key.",
    };
  }
}
