import assert from "node:assert/strict";
import test from "node:test";
import {
  hashCloudPassword,
  validateNewPassword,
  verifyCloudPassword
} from "./passwordService.ts";
import {
  authenticateCloudUser,
  CloudAuthenticationError,
  type CloudLoginDependencies
} from "./authService.ts";
import type {
  CloudPgClient,
  CloudQueryResult
} from "./tenantTransaction.ts";

const userId = "a0000000-0000-0000-0000-000000000001";
const sessionId = "a5000000-0000-0000-0000-000000000001";
const now = new Date("2026-12-03T14:00:00.000Z");

class NoopClient implements CloudPgClient {
  async query<Row = unknown>(): Promise<CloudQueryResult<Row>> {
    return { rows: [], rowCount: 0 };
  }
  release() {}
}

test("new cloud passwords are Argon2id hashes and verify correctly", async () => {
  const password = "A-strong-password-2026";
  const hash = await hashCloudPassword(password);

  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyCloudPassword(password, hash), true);
  assert.equal(await verifyCloudPassword("wrong-password", hash), false);
  assert.equal(await verifyCloudPassword(password, "legacy-plaintext"), false);
});

test("new passwords enforce minimum and maximum length", () => {
  assert.throws(() => validateNewPassword("short"), /at least 12/);
  assert.throws(() => validateNewPassword("x".repeat(1025)), /too long/);
  assert.doesNotThrow(() => validateNewPassword("valid-password-123"));
});

test("login normalizes username identifier and creates a hashed opaque session after password verification", async () => {
  let stored: Parameters<CloudLoginDependencies["createSession"]>[1] | undefined;
  let lookupIdentifier = "";
  const dependencies: CloudLoginDependencies = {
    async lookupUser(_client, email) {
      lookupIdentifier = email;
      return { userId, passwordHash: "$argon2id$fixture", accountStatus: "active" };
    },
    async verifyPassword(password, hash) {
      return password === "correct-password" && hash === "$argon2id$fixture";
    },
    createToken() {
      return { token: "opaque-token-never-persisted", tokenHash: Buffer.alloc(32, 9) };
    },
    async createSession(_client, input) {
      stored = input;
      return sessionId;
    },
    now: () => now
  };

  const result = await authenticateCloudUser(
    new NoopClient(),
    " Owner.User ",
    "correct-password",
    dependencies
  );

  assert.equal(lookupIdentifier, "owner.user");
  assert.equal(result.userId, userId);
  assert.equal(result.sessionId, sessionId);
  assert.equal(result.token, "opaque-token-never-persisted");
  assert.equal(stored?.tokenHash.length, 32);
  assert.equal(stored?.idleExpiresAt.toISOString(), "2026-12-04T02:00:00.000Z");
  assert.equal(stored?.absoluteExpiresAt.toISOString(), "2026-12-10T14:00:00.000Z");
});

test("login fails generically for missing user, inactive user and wrong password", async () => {
  const base: CloudLoginDependencies = {
    async lookupUser() {
      return { userId, passwordHash: "$argon2id$fixture", accountStatus: "active" };
    },
    async verifyPassword() {
      return false;
    },
    createToken() {
      throw new Error("must not create token");
    },
    async createSession() {
      throw new Error("must not create session");
    },
    now: () => now
  };

  await assert.rejects(
    authenticateCloudUser(new NoopClient(), "person@example.test", "bad", {
      ...base,
      async lookupUser() { return null; }
    }),
    CloudAuthenticationError
  );
  await assert.rejects(
    authenticateCloudUser(new NoopClient(), "person@example.test", "bad", {
      ...base,
      async lookupUser() {
        return { userId, passwordHash: "$argon2id$fixture", accountStatus: "disabled" };
      }
    }),
    CloudAuthenticationError
  );
  await assert.rejects(
    authenticateCloudUser(new NoopClient(), "person@example.test", "bad", base),
    CloudAuthenticationError
  );
});
