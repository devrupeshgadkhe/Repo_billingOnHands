import {
  createAuthSession,
  lookupAuthUser,
  type AuthUserRecord
} from "./authRepository.ts";
import {
  createOpaqueSessionToken,
  type OpaqueSessionToken
} from "./sessionTokens.ts";
import type { CloudPgClient } from "./tenantTransaction.ts";

export interface CloudLoginResult {
  userId: string;
  sessionId: string;
  token: string;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
}

export interface CloudLoginDependencies {
  lookupUser(
    client: CloudPgClient,
    normalizedIdentifier: string
  ): Promise<AuthUserRecord | null>;
  verifyPassword(password: string, encodedHash: string): Promise<boolean>;
  createToken(): OpaqueSessionToken;
  createSession(
    client: CloudPgClient,
    input: {
      userId: string;
      tokenHash: Buffer;
      idleExpiresAt: Date;
      absoluteExpiresAt: Date;
    }
  ): Promise<string>;
  now(): Date;
}

const DEFAULT_DEPENDENCIES: CloudLoginDependencies = {
  lookupUser: lookupAuthUser,
  verifyPassword: async (password, encodedHash) => {
    const { verifyCloudPassword } = await import("./passwordService.ts");
    return verifyCloudPassword(password, encodedHash);
  },
  createToken: createOpaqueSessionToken,
  createSession: createAuthSession,
  now: () => new Date()
};

export class CloudAuthenticationError extends Error {
  constructor() {
    super("Invalid username/email or password.");
    this.name = "CloudAuthenticationError";
  }
}

/**
 * Password login core. The caller must apply IP/account rate limits and run
 * this function inside a short transaction. Raw tokens are returned only to
 * the trusted HTTP adapter so they can be placed in an HttpOnly cookie.
 */
export async function authenticateCloudUser(
  client: CloudPgClient,
  identifier: string,
  password: string,
  dependencies: CloudLoginDependencies = DEFAULT_DEPENDENCIES
): Promise<CloudLoginResult> {
  if (typeof identifier !== "string" || typeof password !== "string") {
    throw new CloudAuthenticationError();
  }

  const normalizedIdentifier = identifier.trim().toLowerCase();
  if (!normalizedIdentifier || normalizedIdentifier.length > 320 || !password) {
    throw new CloudAuthenticationError();
  }

  const user = await dependencies.lookupUser(client, normalizedIdentifier);
  if (!user || user.accountStatus !== "active") {
    throw new CloudAuthenticationError();
  }

  const validPassword = await dependencies.verifyPassword(
    password,
    user.passwordHash
  );
  if (!validPassword) {
    throw new CloudAuthenticationError();
  }

  const now = dependencies.now();
  const idleExpiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  const absoluteExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const opaqueToken = dependencies.createToken();

  const sessionId = await dependencies.createSession(client, {
    userId: user.userId,
    tokenHash: opaqueToken.tokenHash,
    idleExpiresAt,
    absoluteExpiresAt
  });

  return {
    userId: user.userId,
    sessionId,
    token: opaqueToken.token,
    idleExpiresAt,
    absoluteExpiresAt
  };
}
