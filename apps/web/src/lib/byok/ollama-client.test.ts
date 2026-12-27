import { describe, expect, it, vi } from "vitest";
import {
  chatWithLocalOllama,
  DEFAULT_OLLAMA_BASE_URL,
  getOllamaCorsCommands,
  isLocalOllamaUrl,
  testOllamaConnection,
} from "./ollama-client";

describe("Local Ollama NDA Mode (Day 19)", () => {
  it("allows only local loopback URLs and blocks external cloud hosts", () => {
    expect(isLocalOllamaUrl("http://localhost:11434")).toBe(true);
    expect(isLocalOllamaUrl("http://127.0.0.1:11434")).toBe(true);
    expect(isLocalOllamaUrl("http://[::1]:11434")).toBe(true);

    expect(isLocalOllamaUrl("https://api.openai.com")).toBe(false);
    expect(isLocalOllamaUrl("https://generativelanguage.googleapis.com")).toBe(false);
    expect(isLocalOllamaUrl("http://evil.example:11434")).toBe(false);
    expect(isLocalOllamaUrl("javascript:alert(1)")).toBe(false);
  });

  it("generates exact OS-specific OLLAMA_ORIGINS commands", () => {
    const cmds = getOllamaCorsCommands("https://codedefend.dev");
    expect(cmds.unix).toBe('OLLAMA_ORIGINS="https://codedefend.dev" ollama serve');
    expect(cmds.powershell).toBe('$env:OLLAMA_ORIGINS="https://codedefend.dev"; ollama serve');
    expect(cmds.cmd).toBe("set OLLAMA_ORIGINS=https://codedefend.dev && ollama serve");
  });

  it("makes 0 external requests in chatWithLocalOllama and blocks non-local URLs", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ message: { content: "local defense ok" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await expect(
      chatWithLocalOllama({
        baseUrl: "https://api.openai.com",
        systemPrompt: "sys",
        userPrompt: "usr",
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(/blocked non-local/i);
    expect(mockFetch).not.toHaveBeenCalled();

    const out = await chatWithLocalOllama({
      baseUrl: DEFAULT_OLLAMA_BASE_URL,
      model: "qwen2.5-coder:7b",
      systemPrompt: "sys",
      userPrompt: "usr",
      fetchImpl: mockFetch,
    });
    expect(out.text).toBe("local defense ok");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0]?.[0]).toBe("http://localhost:11434/api/chat");
  });

  it("lists local models when reachable and returns CORS hint when blocked", async () => {
    const okFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ models: [{ name: "qwen2.5-coder:7b" }, { name: "llama3.1:8b" }] }),
          { status: 200 },
        ),
      );
    const ok = await testOllamaConnection(
      "http://localhost:11434",
      "https://codedefend.dev",
      okFetch,
    );
    expect(ok.ok).toBe(true);
    expect(ok.models).toEqual(["qwen2.5-coder:7b", "llama3.1:8b"]);

    const corsFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    const blocked = await testOllamaConnection(
      "http://localhost:11434",
      "https://codedefend.dev",
      corsFetch,
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.corsLikely).toBe(true);
    expect(blocked.corsCommands.powershell).toContain("OLLAMA_ORIGINS");
  });
});
