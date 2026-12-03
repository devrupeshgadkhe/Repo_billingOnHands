import assert from "node:assert/strict";
import test from "node:test";
import {
  createOpaqueSessionToken,
  hashOpaqueSessionToken
} from "./sessionTokens.ts";
import {
  createAuthSession,
  lookupAuthUser,
  resolveAuthSession,
  revokeAuthSession,
  type AuthUserRecord
} from "./authRepository.ts";
import type {
  CloudPgClient,
  CloudQueryResult
} from "./tenantTransaction.ts";

class ResultClient implements CloudPgClient {
  calls: Array<{ sql: string; values?: readonly unknown[] }> = [];
  nextRows: unknown[] = [];
  released = false;

  async query<Row = unknown>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<CloudQueryResult<Row>> {
    this.calls.push({ sql, values });
    return { rows: this.nextRows as Row[], rowCount: this.nextRows.length };
  }

  release(): void {
    this.released = true;
  }
}

test("opaque session token uses 256 random bits and stores only a 32-byte digest", () => {
  const first = createOpaqueSessionToken();
  const second = createOpaqueSessionToken();

  assert.equal(Buffer.from(first.token, "base64url").length, 32);
  assert.equal(first.tokenHash.length, 32);
  assert.notEqual(first.token, second.token);
  assert.notEqual(first.tokenHash.toString("hex"), second.tokenHash.toString("hex"));
  assert.equal(hashOpaqueSessionToken(first.token).toString("hex"), first.tokenHash.toString("hex"));
});

test("session token hashing is deterministic and rejects empty values", () => {
  const digest = hashOpaqueSessionToken("test-token");
  assert.equal(digest.length, 32);
  assert.equal(
    digest.toString("hex"),
    hashOpaqueSessionToken("test-token").toString("hex")
  );
  assert.throws(() => hashOpaqueSessionToken(""), /Session token is required/);
});

test("auth user lookup calls the narrow database function and maps a safe record", async () => {
  const client = new ResultClient();
  const row: AuthUserRecord = {
    userId: "a0000000-0000-0000-0000-000000000001",
    passwordHash: "$argon2id$fixture",
    accountStatus: "active"
  };
  client.nextRows = [{
    user_id: row.userId,
    password_hash: row.passwordHash,
    account_status: row.accountStatus
  }];

  const actual = await lookupAuthUser(client, "user@example.test");
  assert.deepEqual(actual, row);
  assert.match(client.calls[0].sql, /app_private\.lookup_auth_user/);
  assert.deepEqual(client.calls[0].values, ["user@example.test"]);
});

test("auth repository session calls use bound parameters and narrow SQL functions", async () => {
  const client = new ResultClient();
  const userId = "a0000000-0000-0000-0000-000000000001";
  const sessionId = "a5000000-0000-0000-0000-000000000001";
  const tokenHash = Buffer.alloc(32, 7);
  const idle = new Date("2026-12-03T12:00:00.000Z");
  const absolute = new Date("2026-12-10T12:00:00.000Z");

  client.nextRows = [{ session_id: sessionId }];
  assert.equal(
    await createAuthSession(client, {
      userId,
      tokenHash,
      idleExpiresAt: idle,
      absoluteExpiresAt: absolute
    }),
    sessionId
  );

  client.nextRows = [{
    session_id: sessionId,
    user_id: userId,
    absolute_expires_at: absolute
  }];
  assert.deepEqual(
    await resolveAuthSession(client, tokenHash, idle),
    { sessionId, userId, absoluteExpiresAt: absolute }
  );

  client.nextRows = [{ revoked: true }];
  assert.equal(await revokeAuthSession(client, sessionId, userId, "logout"), true);

  assert.match(client.calls[0].sql, /app_private\.create_auth_session/);
  assert.deepEqual(client.calls[0].values, [userId, tokenHash, idle, absolute]);
  assert.match(client.calls[1].sql, /app_private\.resolve_auth_session/);
  assert.match(client.calls[2].sql, /app_private\.revoke_auth_session/);
});
