/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Local SQLite persistence foundation.
 *
 * The first migration deliberately stores the complete DatabaseState as one
 * checksummed JSON document inside SQLite. This preserves the existing domain
 * model while moving durable writes behind SQLite transactions. Normalized
 * business tables and LAN concurrency are separate, later migration stages.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const LOCAL_SCHEMA_VERSION = 1;
const STATE_ROW_ID = 1;

export interface LocalSqliteStoreOptions<T extends object> {
  databasePath: string;
  legacyJsonPath: string;
  initialState: T;
}

export interface LocalSqliteMigrationResult {
  migratedFromJson: boolean;
  legacyBackupPath: string | null;
  schemaVersion: number;
}

export interface LocalSqliteStore<T extends object> {
  readonly databasePath: string;
  readonly migration: LocalSqliteMigrationResult;
  read(): T;
  write(state: T): void;
  readMetadata(key: string): unknown | null;
  writeMetadata(key: string, value: unknown): void;
  close(): void;
}

function checksum(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function parseState<T extends object>(raw: string, source: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Cannot migrate local data: ${source} is not valid JSON.`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Cannot migrate local data: ${source} must contain a JSON object.`);
  }
  return parsed as T;
}

function serializeState(state: object): string {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new Error("Local database state must be a JSON object.");
  }
  const serialized = JSON.stringify(state);
  if (typeof serialized !== "string") {
    throw new Error("Local database state could not be serialized.");
  }
  return serialized;
}

function createLegacyBackup(legacyJsonPath: string): string | null {
  if (!fs.existsSync(legacyJsonPath)) return null;
  const backupPath = `${legacyJsonPath}.pre-sqlite-${Date.now()}.bak`;
  fs.copyFileSync(legacyJsonPath, backupPath, fs.constants.COPYFILE_EXCL);
  return backupPath;
}

export function openLocalSqliteStore<T extends object>(
  options: LocalSqliteStoreOptions<T>
): LocalSqliteStore<T> {
  const databasePath = path.resolve(options.databasePath);
  const legacyJsonPath = path.resolve(options.legacyJsonPath);
  if (databasePath === legacyJsonPath) {
    throw new Error("SQLite database path must not overwrite the legacy JSON file.");
  }

  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  try {
    // WAL is safe here because LAN clients talk to the host API; they never
    // open this database file over a network share.
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = FULL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA wal_autocheckpoint = 1000;");
    const integrity = db.prepare("PRAGMA quick_check").all() as Array<{ quick_check: string }>;
    if (integrity.length !== 1 || integrity[0].quick_check !== "ok") {
      throw new Error("Local SQLite database integrity check failed; the database was not changed.");
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS boh_local_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        schema_version INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        payload_sha256 TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS boh_local_migrations (
        version INTEGER PRIMARY KEY,
        migration_name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS boh_local_metadata (
        metadata_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        payload_sha256 TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    const existing = db.prepare(
      "SELECT schema_version, payload_json, payload_sha256 FROM boh_local_state WHERE id = ?"
    ).get(STATE_ROW_ID) as
      | { schema_version: number; payload_json: string; payload_sha256: string }
      | undefined;

    let migration: LocalSqliteMigrationResult;
    if (existing) {
      if (!Number.isSafeInteger(existing.schema_version) || existing.schema_version < 1) {
        throw new Error("Local SQLite schema version metadata is invalid.");
      }
      if (existing.schema_version > LOCAL_SCHEMA_VERSION) {
        throw new Error("Local SQLite database was created by a newer application version.");
      }
      if (existing.schema_version !== LOCAL_SCHEMA_VERSION) {
        throw new Error("Local SQLite database requires an explicit schema migration before it can be opened.");
      }
      const appliedMigration = db.prepare(
        "SELECT migration_name FROM boh_local_migrations WHERE version = ?"
      ).get(existing.schema_version) as { migration_name: string } | undefined;
      if (!appliedMigration || appliedMigration.migration_name !== "json-state-envelope-to-sqlite") {
        throw new Error("Local SQLite migration history is missing or inconsistent; refusing to expose data.");
      }
      if (checksum(existing.payload_json) !== existing.payload_sha256) {
        throw new Error("Local SQLite data integrity check failed; the database was not changed.");
      }
      // Validate that the stored payload is still a valid object before exposing it.
      parseState<T>(existing.payload_json, "SQLite state");
      migration = {
        migratedFromJson: false,
        legacyBackupPath: null,
        schemaVersion: existing.schema_version
      };
    } else {
      // Never overwrite or delete db.json. Preserve it before the first import.
      const legacyExists = fs.existsSync(legacyJsonPath);
      const legacyBackupPath = legacyExists ? createLegacyBackup(legacyJsonPath) : null;
      const initialState = legacyExists
        ? parseState<T>(fs.readFileSync(legacyJsonPath, "utf8"), legacyJsonPath)
        : options.initialState;
      const payload = serializeState(initialState);

      db.exec("BEGIN IMMEDIATE;");
      try {
        db.prepare(
          "INSERT INTO boh_local_state (id, schema_version, payload_json, payload_sha256, updated_at) VALUES (?, ?, ?, ?, ?)"
        ).run(STATE_ROW_ID, LOCAL_SCHEMA_VERSION, payload, checksum(payload), new Date().toISOString());
        db.prepare(
          "INSERT OR IGNORE INTO boh_local_migrations (version, migration_name, applied_at) VALUES (?, ?, ?)"
        ).run(LOCAL_SCHEMA_VERSION, "json-state-envelope-to-sqlite", new Date().toISOString());
        db.exec("COMMIT;");
      } catch (error) {
        db.exec("ROLLBACK;");
        throw error;
      }
      migration = {
        migratedFromJson: legacyExists,
        legacyBackupPath,
        schemaVersion: LOCAL_SCHEMA_VERSION
      };
    }

    return {
      databasePath,
      migration,
      read(): T {
        const row = db.prepare(
          "SELECT schema_version, payload_json, payload_sha256 FROM boh_local_state WHERE id = ?"
        ).get(STATE_ROW_ID) as
          | { schema_version: number; payload_json: string; payload_sha256: string }
          | undefined;
        if (!row || row.schema_version !== LOCAL_SCHEMA_VERSION) {
          throw new Error("Local SQLite state is missing or uses an unsupported schema version.");
        }
        const appliedMigration = db.prepare(
          "SELECT migration_name FROM boh_local_migrations WHERE version = ?"
        ).get(row.schema_version) as { migration_name: string } | undefined;
        if (!appliedMigration || appliedMigration.migration_name !== "json-state-envelope-to-sqlite") {
          throw new Error("Local SQLite migration history is missing or inconsistent; refusing to expose data.");
        }
        if (checksum(row.payload_json) !== row.payload_sha256) {
          throw new Error("Local SQLite data integrity check failed.");
        }
        return parseState<T>(row.payload_json, "SQLite state");
      },
      write(state: T): void {
        const payload = serializeState(state);
        db.exec("BEGIN IMMEDIATE;");
        try {
          db.prepare(
            "UPDATE boh_local_state SET payload_json = ?, payload_sha256 = ?, updated_at = ? WHERE id = ?"
          ).run(payload, checksum(payload), new Date().toISOString(), STATE_ROW_ID);
          const row = db.prepare("SELECT changes() AS changes").get() as { changes: number };
          if (Number(row.changes) !== 1) {
            throw new Error("Local SQLite state row is missing; refusing to report a successful save.");
          }
          db.exec("COMMIT;");
        } catch (error) {
          db.exec("ROLLBACK;");
          throw error;
        }
      },
      readMetadata(key: string): unknown | null {
        if (!key || key.length > 128) throw new Error("Local metadata key is invalid.");
        const row = db.prepare(
          "SELECT payload_json, payload_sha256 FROM boh_local_metadata WHERE metadata_key = ?"
        ).get(key) as { payload_json: string; payload_sha256: string } | undefined;
        if (!row) return null;
        if (checksum(row.payload_json) !== row.payload_sha256) {
          throw new Error("Local SQLite metadata integrity check failed.");
        }
        return JSON.parse(row.payload_json) as unknown;
      },
      writeMetadata(key: string, value: unknown): void {
        if (!key || key.length > 128) throw new Error("Local metadata key is invalid.");
        const payload = JSON.stringify(value);
        if (typeof payload !== "string") throw new Error("Local metadata could not be serialized.");
        db.exec("BEGIN IMMEDIATE;");
        try {
          db.prepare(
            "INSERT INTO boh_local_metadata (metadata_key, payload_json, payload_sha256, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(metadata_key) DO UPDATE SET payload_json = excluded.payload_json, payload_sha256 = excluded.payload_sha256, updated_at = excluded.updated_at"
          ).run(key, payload, checksum(payload), new Date().toISOString());
          db.exec("COMMIT;");
        } catch (error) {
          db.exec("ROLLBACK;");
          throw error;
        }
      },
      close(): void {
        db.close();
      }
    };
  } catch (error) {
    try { db.close(); } catch {}
    throw error;
  }
}
