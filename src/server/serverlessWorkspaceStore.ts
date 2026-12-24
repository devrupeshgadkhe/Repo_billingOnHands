/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Durable PostgreSQL-backed state synchronization for serverless runtimes (Vercel).
 * On local/desktop Electron, data persists directly on disk and this store is a no-op.
 * On serverless runtimes (VERCEL=1 / BOH_SERVERLESS=1), ephemeral /tmp files cannot
 * survive across cold starts or multiple Lambda instances, so workspace JSON state
 * (db.json, install-lock.json, sessions.json, cloud-sync-config.json) is synchronized
 * transparently with public._boh_serverless_state in Supabase/PostgreSQL.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const TRACKED_FILES = [
  { key: "install_lock", fileName: "install-lock.json" },
  { key: "db", fileName: "db.json" },
  { key: "sessions", fileName: "sessions.json" },
  { key: "cloud_sync_config", fileName: "cloud-sync-config.json" }
] as const;

type TrackedKey = (typeof TRACKED_FILES)[number]["key"];

let cachedPool: Pool | null = null;
let cachedPoolUrl = "";
let ensuredSchemaForUrl = "";

function resolveServerlessDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const isServerless = env.VERCEL === "1" || env.BOH_SERVERLESS === "1";
  if (!isServerless) return "";
  const raw = (env.CLOUD_DATABASE_URL || env.POSTGRES_URL || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return "";
    // Do not attempt network calls for synthetic test domains
    if (parsed.hostname.endsWith(".example") || parsed.hostname.endsWith(".test") || parsed.hostname === "example.com") {
      return "";
    }
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("sslcert");
    parsed.searchParams.delete("sslkey");
    parsed.searchParams.delete("sslrootcert");
    return parsed.toString();
  } catch {
    return "";
  }
}

function getPool(): Pool | null {
  const url = resolveServerlessDatabaseUrl();
  if (!url) return null;
  if (cachedPool && cachedPoolUrl === url) {
    return cachedPool;
  }
  if (cachedPool) {
    cachedPool.end().catch(() => {});
  }
  cachedPoolUrl = url;
  ensuredSchemaForUrl = "";
  cachedPool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 3_500,
    query_timeout: 8_000,
    application_name: "billing-on-hand-serverless-state"
  });
  return cachedPool;
}

async function ensureStateTable(pool: Pool): Promise<void> {
  if (ensuredSchemaForUrl === cachedPoolUrl) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public._boh_serverless_state (
      state_key text PRIMARY KEY,
      payload jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  ensuredSchemaForUrl = cachedPoolUrl;
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function readDiskSnapshotHashes(dbDir: string): Map<TrackedKey, string | null> {
  const hashes = new Map<TrackedKey, string | null>();
  for (const { key, fileName } of TRACKED_FILES) {
    const filePath = path.join(dbDir, fileName);
    try {
      if (fs.existsSync(filePath)) {
        hashes.set(key, sha256(fs.readFileSync(filePath, "utf8")));
      } else {
        hashes.set(key, null);
      }
    } catch {
      hashes.set(key, null);
    }
  }
  return hashes;
}

export interface ServerlessSyncContext {
  active: boolean;
  beforeHashes: Map<TrackedKey, string | null>;
}

/**
 * Hydrates DB_DIR on disk from PostgreSQL before an Express route reads it.
 */
export async function syncServerlessStateFromPg(
  dbDir: string,
  onSessionsHydrated?: () => void
): Promise<ServerlessSyncContext> {
  const pool = getPool();
  if (!pool) {
    return { active: false, beforeHashes: new Map() };
  }

  try {
    await ensureStateTable(pool);
    const res = await pool.query<{ state_key: string; payload: unknown }>(
      "SELECT state_key, payload FROM public._boh_serverless_state WHERE state_key = ANY($1::text[])",
      [TRACKED_FILES.map((f) => f.key)]
    );

    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    const rowMap = new Map<string, unknown>();
    for (const row of res.rows) {
      rowMap.set(row.state_key, row.payload);
    }

    let sessionsChanged = false;
    for (const { key, fileName } of TRACKED_FILES) {
      const filePath = path.join(dbDir, fileName);
      if (rowMap.has(key)) {
        const serialized = JSON.stringify(rowMap.get(key), null, 2);
        const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
        if (existing !== serialized) {
          fs.writeFileSync(filePath, serialized, "utf8");
          if (key === "sessions") sessionsChanged = true;
        }
      } else if (key === "install_lock" && fs.existsSync(filePath)) {
        // Ensure stale /tmp lock never survives when Postgres has no install lock
        fs.unlinkSync(filePath);
      }
    }

    if (sessionsChanged && onSessionsHydrated) {
      onSessionsHydrated();
    }

    return {
      active: true,
      beforeHashes: readDiskSnapshotHashes(dbDir)
    };
  } catch (err) {
    console.warn("[ServerlessStore] Sync from PostgreSQL skipped:", err instanceof Error ? err.message : err);
    return { active: false, beforeHashes: new Map() };
  }
}

/**
 * Persists any mutated DB_DIR JSON files back to PostgreSQL before sending the HTTP response.
 */
export async function flushServerlessStateToPg(
  dbDir: string,
  ctx: ServerlessSyncContext,
  method: string
): Promise<void> {
  if (!ctx.active) return;
  const upperMethod = (method || "GET").toUpperCase();
  if (upperMethod === "GET" || upperMethod === "HEAD" || upperMethod === "OPTIONS") {
    return;
  }

  const pool = getPool();
  if (!pool) return;

  try {
    await ensureStateTable(pool);
    const afterHashes = readDiskSnapshotHashes(dbDir);

    for (const { key, fileName } of TRACKED_FILES) {
      const before = ctx.beforeHashes.get(key) ?? null;
      const after = afterHashes.get(key) ?? null;
      if (before === after) continue;

      const filePath = path.join(dbDir, fileName);
      if (after === null) {
        await pool.query("DELETE FROM public._boh_serverless_state WHERE state_key = $1", [key]);
      } else {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        await pool.query(
          `INSERT INTO public._boh_serverless_state (state_key, payload, updated_at)
           VALUES ($1, $2::jsonb, now())
           ON CONFLICT (state_key)
           DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`,
          [key, JSON.stringify(parsed)]
        );
      }
    }
  } catch (err) {
    console.warn("[ServerlessStore] Flush to PostgreSQL failed:", err instanceof Error ? err.message : err);
  }
}

export async function closeServerlessStatePool(): Promise<void> {
  if (cachedPool) {
    const p = cachedPool;
    cachedPool = null;
    cachedPoolUrl = "";
    ensuredSchemaForUrl = "";
    await p.end().catch(() => {});
  }
}
