import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearSessionMemorySecrets,
  decryptSecretWithKey,
  deleteByokKey,
  encryptSecretWithKey,
  generateAesGcmKey,
  loadByokKey,
  maskKeyHint,
  saveByokKey,
  validateByokKey,
} from "./key-store";

describe("AES-GCM BYOK Key Store (Day 19)", () => {
  afterEach(() => {
    clearSessionMemorySecrets();
    vi.restoreAllMocks();
  });

  it("encrypts and decrypts API keys with AES-GCM 256 and fresh random IV per write", async () => {
    const key = await generateAesGcmKey();
    const fakeApiKey = ["AIza", "SyFakeVaultEncryptionKey12345678"].join("");

    const enc1 = await encryptSecretWithKey("gemini", fakeApiKey, key);
    const enc2 = await encryptSecretWithKey("gemini", fakeApiKey, key);

    expect(enc1.ciphertextBase64).not.toContain(fakeApiKey);
    expect(enc1.ivBase64).not.toBe(enc2.ivBase64);
    expect(enc1.lastFourHint).toBe(maskKeyHint(fakeApiKey));

    const dec1 = await decryptSecretWithKey(enc1, key);
    expect(dec1).toBe(fakeApiKey);

    // Tampered ciphertext MUST fail authentication tag check.
    const tampered = {
      ...enc1,
      ciphertextBase64: enc1.ciphertextBase64.slice(0, -2) + "AA",
    };
    await expect(decryptSecretWithKey(tampered, key)).rejects.toThrow();
  });

  it("stores 0 plaintext keys in localStorage across save, load, and delete", async () => {
    const fakeStorage = new Map<string, string>();
    const setItemSpy = vi.fn((k: string, v: string) => {
      fakeStorage.set(k, v);
    });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => fakeStorage.get(k) ?? null,
      setItem: setItemSpy,
      removeItem: (k: string) => fakeStorage.delete(k),
    });

    const fakeKey = ["sk-", "FakeByokSessionOnlyKey987654321"].join("");
    const meta = await saveByokKey("openai", fakeKey, "session");
    expect(meta.storageMode).toBe("session");
    expect(meta.lastFourHint).toBe("••••4321");

    const loaded = await loadByokKey("openai");
    expect(loaded).toBe(fakeKey);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(fakeStorage.size).toBe(0);

    await deleteByokKey("openai");
    expect(await loadByokKey("openai")).toBeNull();
  });

  it("validates Gemini & OpenAI keys quickly (< 2s) and reports 401 cleanly", async () => {
    const okFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ models: [] }), { status: 200 }));
    const okResult = await validateByokKey("gemini", "fake-valid-key-123", okFetch);
    expect(okResult.ok).toBe(true);
    expect(okResult.latencyMs).toBeLessThan(2000);
    expect(okFetch.mock.calls[0]?.[0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models",
    );

    const badFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 401 }));
    const badResult = await validateByokKey("openai", "bad-key", badFetch);
    expect(badResult.ok).toBe(false);
    expect(badResult.status).toBe(401);
    expect(badResult.error).toContain("Invalid");
  });
});
