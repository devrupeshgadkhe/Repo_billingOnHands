import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";

export interface LocalMetadataAdapter {
  readMetadata(key: string): unknown | null;
  writeMetadata(key: string, value: unknown): void;
}

export interface LocalSessionRecord {
  username: string;
  createdAt: number;
  expiresAt: number;
  deviceId?: string;
}

const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_HASH_PATTERN = /^[a-f0-9]{64}$/i;

function tokenDigest(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

/**
 * Durable local sessions store only SHA-256 token digests on disk. Legacy
 * plaintext-token session files are migrated in place on first read.
 */
export class LocalSessionStore {
  private records: Record<string, LocalSessionRecord> | null = null;

  constructor(
    private readonly filePath: string,
    private readonly now: () => number = Date.now,
    private readonly ttlMs = DEFAULT_SESSION_TTL_MS,
    private readonly metadata?: LocalMetadataAdapter
  ) {}

  private load(): Record<string, LocalSessionRecord> {
    if (this.records) return this.records;
    const next: Record<string, LocalSessionRecord> = {};
    let migratedLegacyTokens = false;
    let migratedToMetadata = false;
    const stored = this.metadata?.readMetadata("local-sessions");

    try {
      if (stored !== null && stored !== undefined) {
        if (!isRecord(stored)) throw new Error("Local session metadata is invalid.");
        for (const [digest, value] of Object.entries(stored)) {
          if (!TOKEN_HASH_PATTERN.test(digest) || !isRecord(value) ||
              typeof value.username !== "string" ||
              typeof value.createdAt !== "number" || !Number.isSafeInteger(value.createdAt) ||
              typeof value.expiresAt !== "number" || !Number.isSafeInteger(value.expiresAt)) {
            throw new Error("Local session metadata is invalid.");
          }
          if (value.expiresAt > this.now() && value.createdAt <= this.now() + 5 * 60 * 1000) {
            next[digest.toLowerCase()] = {
              username: value.username.toLowerCase(),
              createdAt: value.createdAt,
              expiresAt: value.expiresAt,
              ...(typeof value.deviceId === "string" ? { deviceId: value.deviceId } : {})
            };
          }
        }
      } else if (fs.existsSync(this.filePath)) {
        const raw: unknown = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        migratedToMetadata = Boolean(this.metadata);
        if (isRecord(raw)) {
          for (const [storedKey, value] of Object.entries(raw)) {
            if (!isRecord(value) || typeof value.username !== "string" || !value.username.trim()) continue;
            const createdAt = value.createdAt;
            if (typeof createdAt !== "number" || !Number.isSafeInteger(createdAt) || createdAt <= 0) continue;
            const expiresAt = typeof value.expiresAt === "number" && Number.isSafeInteger(value.expiresAt)
              ? value.expiresAt
              : createdAt + this.ttlMs;
            if (expiresAt <= this.now() || createdAt > this.now() + 5 * 60 * 1000) continue;

            const digest = TOKEN_HASH_PATTERN.test(storedKey) ? storedKey.toLowerCase() : tokenDigest(storedKey);
            if (digest !== storedKey.toLowerCase()) migratedLegacyTokens = true;
            next[digest] = { username: value.username.toLowerCase(), createdAt, expiresAt, ...(typeof value.deviceId === "string" ? { deviceId: value.deviceId } : {}) };
          }
        }
      }
    } catch {
      // Metadata integrity failures must propagate; never overwrite a damaged SQLite record.
      if (this.metadata) throw new Error("Local session metadata is corrupt; access is blocked until it is repaired.");
      // A malformed legacy session file fails closed; it must never grant access.
    }

    this.records = next;
    if (migratedLegacyTokens || migratedToMetadata) this.persist();
    return next;
  }

  private persist(): void {
    if (this.metadata) {
      this.metadata.writeMetadata("local-sessions", this.records || {});
      return;
    }
    const directory = path.dirname(this.filePath);
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temporaryPath = `${this.filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      fs.writeFileSync(temporaryPath, JSON.stringify(this.records || {}), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(temporaryPath, this.filePath);
    } finally {
      if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath, { force: true });
    }
  }

  issue(username: string, deviceId?: string): string {
    const normalized = username.trim().toLowerCase();
    if (!normalized) throw new Error("A username is required to issue a local session.");
    const token = `sess_${randomBytes(32).toString("hex")}`;
    const createdAt = this.now();
    const records = this.load();
    records[tokenDigest(token)] = {
      username: normalized,
      createdAt,
      expiresAt: createdAt + this.ttlMs,
      ...(deviceId ? { deviceId } : {})
    };
    this.persist();
    return token;
  }

  verify(token: string): LocalSessionRecord | null {
    if (typeof token !== "string" || token.length > 256 || !/^sess_[a-z0-9._-]+$/i.test(token)) return null;
    const records = this.load();
    const digest = tokenDigest(token);
    const record = records[digest];
    if (!record) return null;
    if (record.expiresAt <= this.now() || record.createdAt > this.now() + 5 * 60 * 1000) {
      delete records[digest];
      this.persist();
      return null;
    }
    return { ...record };
  }

  revoke(token: string): boolean {
    if (typeof token !== "string" || token.length > 256 || !/^sess_[a-z0-9._-]+$/i.test(token)) return false;
    const records = this.load();
    const digest = tokenDigest(token);
    if (!records[digest]) return false;
    delete records[digest];
    this.persist();
    return true;
  }

  revokeDevice(deviceId: string): void {
    if (!deviceId) return;
    const records = this.load();
    let changed = false;
    for (const [digest, record] of Object.entries(records)) {
      if (record.deviceId === deviceId) {
        delete records[digest];
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  invalidateCache(): void {
    this.records = null;
  }

  revokeUser(username: string): void {
    const target = username.trim().toLowerCase();
    if (!target) return;
    const records = this.load();
    let changed = false;
    for (const [digest, record] of Object.entries(records)) {
      if (record.username === target) {
        delete records[digest];
        changed = true;
      }
    }
    if (changed) this.persist();
  }
}

export function extractLocalSessionToken(
  authorization?: string | null,
  legacyToken?: string | null,
  cookieToken?: string | null
): string {
  const bearer = typeof authorization === "string" ? authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() : "";
  return bearer || (typeof legacyToken === "string" ? legacyToken.trim() : "") ||
    (typeof cookieToken === "string" ? cookieToken.trim() : "");
}

export function canManageLocalUsers(user: {
  role?: unknown;
  permissions?: { access_control?: { view?: unknown; update?: unknown } } | null;
} | null | undefined): boolean {
  if (!user || typeof user.role !== "string") return false;
  const role = user.role.toLowerCase();
  if (role === "owner" || role === "admin") return true;
  return role === "manager" &&
    user.permissions?.access_control?.view === true &&
    user.permissions?.access_control?.update === true;
}
