import { createHash } from "node:crypto";

export function hashClientIp(rawIp: string | null): string | null {
  if (!rawIp) return null;
  const trimmed = rawIp.split(",")[0]?.trim();
  if (!trimmed) return null;
  return createHash("sha256").update(trimmed).digest("hex");
}
