import argon2 from "argon2";

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32
} as const;

export function validateNewPassword(password: string): void {
  if (typeof password !== "string" || password.length < 12) {
    throw new TypeError("Password must contain at least 12 characters.");
  }
  if (Buffer.byteLength(password, "utf8") > 1_024) {
    throw new TypeError("Password is too long.");
  }
}

export async function hashCloudPassword(password: string): Promise<string> {
  validateNewPassword(password);
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyCloudPassword(
  password: string,
  encodedHash: string
): Promise<boolean> {
  if (
    typeof password !== "string" ||
    typeof encodedHash !== "string" ||
    !encodedHash.startsWith("$argon2id$")
  ) {
    return false;
  }

  try {
    return await argon2.verify(encodedHash, password);
  } catch {
    return false;
  }
}
