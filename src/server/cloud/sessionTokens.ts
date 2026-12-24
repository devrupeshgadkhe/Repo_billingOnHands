import { createHash, randomBytes } from "node:crypto";

export interface OpaqueSessionToken {
  /** Raw bearer value; deliver only in the secure session cookie. */
  token: string;
  /** SHA-256 digest; this is the only value stored in PostgreSQL. */
  tokenHash: Buffer;
}

export function hashOpaqueSessionToken(token: string): Buffer {
  if (typeof token !== "string" || token.length === 0) {
    throw new TypeError("Session token is required.");
  }

  return createHash("sha256").update(token, "utf8").digest();
}

export function createOpaqueSessionToken(): OpaqueSessionToken {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashOpaqueSessionToken(token)
  };
}
