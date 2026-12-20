import type { CloudPgClient } from "./tenantTransaction.ts";

export interface AuthUserRecord {
  userId: string;
  passwordHash: string;
  accountStatus: string;
}

export interface ResolvedAuthSession {
  sessionId: string;
  userId: string;
  absoluteExpiresAt: Date | string;
}

function firstRow<T>(rows: T[]): T | null {
  return rows.length > 0 ? rows[0] : null;
}

/** Uses the narrow SECURITY DEFINER function; never queries app_users directly. */
export async function lookupAuthUser(
  client: CloudPgClient,
  identifier: string
): Promise<AuthUserRecord | null> {
  const result = await client.query<{
    user_id: string;
    password_hash: string;
    account_status: string;
  }>(
    "SELECT user_id, password_hash, account_status " +
      "FROM app_private.lookup_auth_user($1)",
    [identifier]
  );

  const row = firstRow(result.rows);
  return row
    ? {
        userId: row.user_id,
        passwordHash: row.password_hash,
        accountStatus: row.account_status
      }
    : null;
}

export async function createAuthSession(
  client: CloudPgClient,
  input: {
    userId: string;
    tokenHash: Buffer;
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
  }
): Promise<string> {
  const result = await client.query<{ session_id: string }>(
    "SELECT app_private.create_auth_session($1, $2, $3, $4) AS session_id",
    [
      input.userId,
      input.tokenHash,
      input.idleExpiresAt,
      input.absoluteExpiresAt
    ]
  );

  const row = firstRow(result.rows);
  if (!row?.session_id) {
    throw new Error("Authentication session creation returned no session ID.");
  }
  return row.session_id;
}

export async function resolveAuthSession(
  client: CloudPgClient,
  tokenHash: Buffer,
  newIdleExpiresAt: Date
): Promise<ResolvedAuthSession | null> {
  const result = await client.query<{
    session_id: string;
    user_id: string;
    absolute_expires_at: Date | string;
  }>(
    "SELECT session_id, user_id, absolute_expires_at " +
      "FROM app_private.resolve_auth_session($1, $2)",
    [tokenHash, newIdleExpiresAt]
  );

  const row = firstRow(result.rows);
  return row
    ? {
        sessionId: row.session_id,
        userId: row.user_id,
        absoluteExpiresAt: row.absolute_expires_at
      }
    : null;
}

export async function revokeAuthSession(
  client: CloudPgClient,
  sessionId: string,
  userId: string,
  reason: string
): Promise<boolean> {
  const result = await client.query<{ revoked: boolean }>(
    "SELECT app_private.revoke_auth_session($1, $2, $3) AS revoked",
    [sessionId, userId, reason]
  );
  return firstRow(result.rows)?.revoked === true;
}

export async function revokeAllAuthSessions(
  client: CloudPgClient,
  userId: string,
  reason: string
): Promise<number> {
  const result = await client.query<{ revoked_count: number }>(
    "SELECT app_private.revoke_all_auth_sessions($1, $2) AS revoked_count",
    [userId, reason]
  );
  return Number(firstRow(result.rows)?.revoked_count ?? 0);
}

export async function issuePasswordResetToken(
  client: CloudPgClient,
  userId: string,
  tokenHash: Buffer,
  expiresAt: Date
): Promise<boolean> {
  const result = await client.query<{ issued: boolean }>(
    "SELECT app_private.issue_password_reset_token($1, $2, $3) AS issued",
    [userId, tokenHash, expiresAt]
  );
  return firstRow(result.rows)?.issued === true;
}

export async function consumePasswordResetToken(
  client: CloudPgClient,
  tokenHash: Buffer,
  newPasswordHash: string
): Promise<boolean> {
  const result = await client.query<{ consumed: boolean }>(
    "SELECT app_private.consume_password_reset_token($1, $2) AS consumed",
    [tokenHash, newPasswordHash]
  );
  return firstRow(result.rows)?.consumed === true;
}
