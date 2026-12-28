import { describe, expect, it } from "vitest";
import {
  canonicalJsonStringify,
  generateEd25519KeyPair,
  signProofCard,
  toPublicJwks,
  verifyProofCard,
  type ProofPayload,
} from "./crypto";

const SAMPLE_PROOF: ProofPayload = {
  repo: "rudrak2005/Code-Defend",
  pr: 42,
  commit_sha: "37ebac1abc1234567890",
  user: "rudrak2005",
  score: 92,
  timestamp: "2026-12-27T16:15:00.000Z",
};

describe("Ed25519 Cryptographic Proof Signer & Verifier (Day 22)", () => {
  it("produces deterministic canonical JSON regardless of object key order", () => {
    const a = canonicalJsonStringify({ score: 92, repo: "a/b", nested: { z: 1, a: 2 } });
    const b = canonicalJsonStringify({ nested: { a: 2, z: 1 }, repo: "a/b", score: 92 });
    expect(a).toBe(b);
  });

  it("signs and verifies a valid Proof Card JWS in under 5ms (warm)", async () => {
    const { publicJwk, privateJwk, kid } = await generateEd25519KeyPair();

    // Warm up Web Crypto import path once, then measure steady-state sign + verify.
    await signProofCard(SAMPLE_PROOF, privateJwk, kid);

    const start = performance.now();
    const jws = await signProofCard(SAMPLE_PROOF, privateJwk, kid);
    const verified = await verifyProofCard(jws, publicJwk);
    const latencyMs = performance.now() - start;

    expect(verified.valid).toBe(true);
    expect(verified.payload).toEqual(SAMPLE_PROOF);
    expect(verified.header?.alg).toBe("EdDSA");
    expect(verified.header?.kid).toBe(kid);
    expect(latencyMs).toBeLessThan(5);

    const jwks = await toPublicJwks(publicJwk, kid);
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]?.d).toBeUndefined();
    expect(jwks.keys[0]?.x).toBe(publicJwk.x);
  });

  it("rejects 1-character tampered score, commit_sha, or signature (100% tamper rejection)", async () => {
    const { publicJwk, privateJwk } = await generateEd25519KeyPair();
    const jws = await signProofCard(SAMPLE_PROOF, privateJwk);
    const [headerB64, payloadB64, sigB64] = jws.split(".");

    // Tamper score: 92 -> 93
    const decoded = JSON.parse(
      Buffer.from(payloadB64 ?? "", "base64url").toString("utf8"),
    ) as ProofPayload;
    const tamperedScoreB64 = Buffer.from(
      canonicalJsonStringify({ ...decoded, score: 93 }),
      "utf8",
    ).toString("base64url");
    expect(
      (await verifyProofCard(`${headerB64}.${tamperedScoreB64}.${sigB64}`, publicJwk)).valid,
    ).toBe(false);

    // Tamper commit_sha by 1 char
    const tamperedShaB64 = Buffer.from(
      canonicalJsonStringify({ ...decoded, commit_sha: "47ebac1abc1234567890" }),
      "utf8",
    ).toString("base64url");
    expect(
      (await verifyProofCard(`${headerB64}.${tamperedShaB64}.${sigB64}`, publicJwk)).valid,
    ).toBe(false);

    // Tamper 1 char inside the signature payload (index 10 avoids unused trailing base64url padding bits)
    const sigChars = (sigB64 ?? "").split("");
    sigChars[10] = sigChars[10] === "A" ? "B" : "A";
    const tamperedSig = sigChars.join("");
    expect(
      (await verifyProofCard(`${headerB64}.${payloadB64}.${tamperedSig}`, publicJwk)).valid,
    ).toBe(false);
  });

  it("rejects wrong public key and alg=none downgrade attacks", async () => {
    const pair1 = await generateEd25519KeyPair();
    const pair2 = await generateEd25519KeyPair();
    const jws = await signProofCard(SAMPLE_PROOF, pair1.privateJwk);

    expect((await verifyProofCard(jws, pair2.publicJwk)).valid).toBe(false);

    const [, payloadB64, sigB64] = jws.split(".");
    const noneHeaderB64 = Buffer.from(JSON.stringify({ alg: "none", typ: "JWS" }), "utf8").toString(
      "base64url",
    );
    const noneResult = await verifyProofCard(
      `${noneHeaderB64}.${payloadB64}.${sigB64}`,
      pair1.publicJwk,
    );
    expect(noneResult.valid).toBe(false);
    expect(noneResult.reason).toContain("EdDSA");
  });
});
