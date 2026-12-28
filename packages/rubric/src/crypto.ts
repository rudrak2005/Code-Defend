import { z } from "zod";

export const ProofPayloadSchema = z.object({
  repo: z.string().min(1),
  pr: z.number().int().positive(),
  commit_sha: z.string().regex(/^[0-9a-fA-F]{7,40}$/, "Invalid commit SHA"),
  user: z.string().min(1),
  score: z.number().min(0).max(100),
  timestamp: z.string().min(1),
});

export type ProofPayload = z.infer<typeof ProofPayloadSchema>;

export interface Ed25519Jwk {
  kty: "OKP";
  crv: "Ed25519";
  x: string;
  d?: string;
  kid?: string;
  alg?: "EdDSA";
  use?: "sig";
}

export interface GeneratedEd25519KeyPair {
  publicJwk: Ed25519Jwk;
  privateJwk: Ed25519Jwk;
  kid: string;
}

export interface ProofVerificationResult {
  valid: boolean;
  payload?: ProofPayload;
  header?: { alg: string; typ?: string; kid?: string };
  reason?: string;
}

/**
 * Recursively sorts object keys for deterministic canonical JSON serialization.
 * Prevents key-order mismatches from breaking Ed25519 signature verification.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const entries = sortedKeys.map(
    (key) => `${JSON.stringify(key)}:${canonicalJsonStringify(obj[key])}`,
  );
  return `{${entries.join(",")}}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error("Invalid base64url encoding");
  }
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function encodeTextUtf8(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode(text);
  const copy = new Uint8Array(new ArrayBuffer(bytes.length));
  copy.set(bytes);
  return copy;
}

export async function computeProofKid(publicJwk: Ed25519Jwk): Promise<string> {
  const canonical = canonicalJsonStringify({
    crv: publicJwk.crv,
    kty: publicJwk.kty,
    x: publicJwk.x,
  });
  const digest = await crypto.subtle.digest("SHA-256", encodeTextUtf8(canonical));
  return bytesToBase64Url(new Uint8Array(digest)).slice(0, 16);
}

/**
 * Generates an Ed25519 JWK keypair using standard Web Crypto API (works in Node 24+, Workers, Browser).
 */
export async function generateEd25519KeyPair(): Promise<GeneratedEd25519KeyPair> {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as {
    publicKey: CryptoKey;
    privateKey: CryptoKey;
  };

  const rawPub = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as Ed25519Jwk;
  const rawPriv = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as Ed25519Jwk;
  const kid = await computeProofKid(rawPub);

  const publicJwk: Ed25519Jwk = {
    kty: "OKP",
    crv: "Ed25519",
    x: rawPub.x,
    kid,
    alg: "EdDSA",
    use: "sig",
  };
  const privateJwk: Ed25519Jwk = {
    kty: "OKP",
    crv: "Ed25519",
    x: rawPriv.x,
    d: rawPriv.d,
    kid,
    alg: "EdDSA",
    use: "sig",
  };

  return { publicJwk, privateJwk, kid };
}

export async function toPublicJwks(
  publicJwk: Ed25519Jwk,
  kidOverride?: string,
): Promise<{ keys: Ed25519Jwk[] }> {
  const kid = kidOverride ?? publicJwk.kid ?? (await computeProofKid(publicJwk));
  return {
    keys: [
      {
        kty: "OKP",
        crv: "Ed25519",
        x: publicJwk.x,
        kid,
        alg: "EdDSA",
        use: "sig",
      },
    ],
  };
}

/**
 * Signs a canonical Proof-of-Understanding payload into a compact EdDSA JWS (`header.payload.sig`).
 */
export async function signProofCard(
  payload: ProofPayload,
  privateJwk: Ed25519Jwk,
  kidOverride?: string,
): Promise<string> {
  const validated = ProofPayloadSchema.parse(payload);
  if (!privateJwk.d) {
    throw new Error("Private Ed25519 JWK is missing the `d` parameter.");
  }

  const kid = kidOverride ?? privateJwk.kid ?? (await computeProofKid(privateJwk));
  const header = { alg: "EdDSA", kid, typ: "JWS" };

  const headerB64 = bytesToBase64Url(encodeTextUtf8(canonicalJsonStringify(header)));
  const payloadB64 = bytesToBase64Url(encodeTextUtf8(canonicalJsonStringify(validated)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "OKP", crv: "Ed25519", x: privateJwk.x, d: privateJwk.d },
    "Ed25519",
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign("Ed25519", cryptoKey, encodeTextUtf8(signingInput));
  const sigB64 = bytesToBase64Url(new Uint8Array(signature));
  return `${signingInput}.${sigB64}`;
}

/**
 * Verifies a compact Ed25519 JWS proof against the public JWK.
 * Rejects algorithm downgrades, malformed segments, and any 1-character payload/signature tamper.
 */
export async function verifyProofCard(
  jws: string,
  publicJwk: Ed25519Jwk,
): Promise<ProofVerificationResult> {
  try {
    const parts = jws.trim().split(".");
    if (parts.length !== 3) {
      return { valid: false, reason: "Invalid JWS format (expected 3 dot-separated parts)." };
    }
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) {
      return { valid: false, reason: "Empty JWS segment." };
    }

    const headerText = new TextDecoder().decode(base64UrlToBytes(headerB64));
    const header = JSON.parse(headerText) as { alg?: unknown; typ?: unknown; kid?: unknown };
    if (header.alg !== "EdDSA") {
      return { valid: false, reason: "Unsupported or disallowed JWS algorithm (expected EdDSA)." };
    }

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "OKP", crv: "Ed25519", x: publicJwk.x },
      "Ed25519",
      false,
      ["verify"],
    );

    const signingInput = `${headerB64}.${payloadB64}`;
    const sigBytes = base64UrlToBytes(sigB64);
    const verified = await crypto.subtle.verify(
      "Ed25519",
      cryptoKey,
      sigBytes,
      encodeTextUtf8(signingInput),
    );

    if (!verified) {
      return { valid: false, reason: "Signature mismatch — proof appears tampered." };
    }

    const payloadText = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsed = ProofPayloadSchema.safeParse(JSON.parse(payloadText));
    if (!parsed.success) {
      return { valid: false, reason: "Invalid proof payload structure." };
    }

    return {
      valid: true,
      payload: parsed.data,
      header: {
        alg: "EdDSA",
        typ: typeof header.typ === "string" ? header.typ : undefined,
        kid: typeof header.kid === "string" ? header.kid : undefined,
      },
    };
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : "Failed to verify proof JWS.",
    };
  }
}
