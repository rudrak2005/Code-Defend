import { toPublicJwks, type Ed25519Jwk } from "@codedefend/rubric";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Exposes the public Ed25519 JWK (`/.well-known/jwks.json`) for independent Proof Card verification.
 * Private key parameter `d` is NEVER exposed.
 */
export async function GET(): Promise<NextResponse> {
  const rawPublicJwk = process.env.ED25519_PUBLIC_KEY_JWK?.trim();
  if (!rawPublicJwk) {
    return NextResponse.json(
      { keys: [], error: "ED25519_PUBLIC_KEY_JWK is not configured yet." },
      { status: 503 },
    );
  }

  try {
    const parsed = JSON.parse(rawPublicJwk) as Ed25519Jwk;
    const jwks = await toPublicJwks(parsed);
    return NextResponse.json(jwks, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json(
      { keys: [], error: "Invalid ED25519_PUBLIC_KEY_JWK configuration." },
      { status: 500 },
    );
  }
}
