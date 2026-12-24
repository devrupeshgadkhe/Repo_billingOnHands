import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { LOCAL_SYNC_BACKUP_FIELD, validateLocalSyncBackupBundle } from "./localSyncBackup.js";

export type LocalBackupErrorCode = "INVALID_FILENAME" | "NOT_FOUND" | "INVALID_BACKUP" | "TOO_LARGE";
export class LocalBackupError extends Error {
  constructor(public readonly code: LocalBackupErrorCode, message: string) {
    super(message);
    this.name = "LocalBackupError";
  }
}
export interface LocalBackupSnapshot { fileName: string; size: number; timestamp: string; }

const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
const BACKUP_FILENAME_PATTERN = /^[A-Za-z0-9_\u0900-\u097F-]{1,160}\.json$/u;

export function isSafeLocalBackupFilename(fileName: unknown): fileName is string {
  return typeof fileName === "string" &&
    BACKUP_FILENAME_PATTERN.test(fileName) &&
    path.basename(fileName) === fileName &&
    !fileName.includes("..") && !fileName.includes("/") && !fileName.includes("\\");
}

function cleanupOldSnapshots(directory: string, maxBackups: number): void {
  const files = fs.readdirSync(directory).flatMap((name) => {
    if (!name.endsWith(".json")) return [];
    try {
      const stat = fs.lstatSync(path.join(directory, name));
      return stat.isFile() ? [{ name, time: stat.mtimeMs }] : [];
    } catch { return []; }
  }).sort((a, b) => b.time - a.time);
  for (const file of files.slice(maxBackups)) {
    try { fs.unlinkSync(path.join(directory, file.name)); } catch {
      // Retention cleanup is best-effort; never invalidate a completed snapshot.
    }
  }
}

/** Write a complete local snapshot before exposing its final filename. */
export function createLocalBackupSnapshot(
  directory: string, requestedFileName: string, data: unknown, maxBackups = 60
): LocalBackupSnapshot {
  if (!isSafeLocalBackupFilename(requestedFileName)) {
    throw new LocalBackupError("INVALID_FILENAME", "Invalid backup filename.");
  }
  if (!Number.isSafeInteger(maxBackups) || maxBackups < 1) {
    throw new Error("Backup retention must be a positive safe integer.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new LocalBackupError("INVALID_BACKUP", "Backup data must be a JSON object.");
  }
  const payload = JSON.stringify(data, null, 2);
  if (typeof payload !== "string") throw new LocalBackupError("INVALID_BACKUP", "Backup data could not be serialized.");
  const size = Buffer.byteLength(payload, "utf8");
  if (size > MAX_BACKUP_BYTES) throw new LocalBackupError("TOO_LARGE", "Backup exceeds the 100 MB local backup limit.");

  fs.mkdirSync(directory, { recursive: true });
  const temporaryPath = path.join(directory, `.backup-${randomUUID()}.tmp`);
  let descriptor: number | null = null;
  let finalName = "";
  try {
    descriptor = fs.openSync(temporaryPath, "wx", 0o600);
    fs.writeFileSync(descriptor, payload, "utf8");
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = null;
    const stem = requestedFileName.slice(0, -".json".length);
    for (let suffix = 0; suffix < 10000; suffix++) {
      const candidate = suffix === 0 ? requestedFileName : `${stem}_${suffix}.json`;
      try {
        // Hard-link creation is atomic and refuses to replace an existing snapshot.
        fs.linkSync(temporaryPath, path.join(directory, candidate));
        finalName = candidate;
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    if (!finalName) throw new Error("Could not allocate a unique backup filename.");
    fs.unlinkSync(temporaryPath);
    cleanupOldSnapshots(directory, maxBackups);
    return { fileName: finalName, size, timestamp: new Date().toISOString() };
  } catch (error) {
    if (descriptor !== null) { try { fs.closeSync(descriptor); } catch {} }
    try { fs.unlinkSync(temporaryPath); } catch {}
    throw error;
  }
}

/** Read only a regular, bounded, structurally valid backup from the backup directory. */
export function readLocalBackupSnapshot(directory: string, fileName: unknown, maxBytes = MAX_BACKUP_BYTES): Record<string, unknown> {
  if (!isSafeLocalBackupFilename(fileName)) throw new LocalBackupError("INVALID_FILENAME", "Invalid backup filename.");
  const filePath = path.join(directory, fileName);
  let stat: fs.Stats;
  try { stat = fs.lstatSync(filePath); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new LocalBackupError("NOT_FOUND", "Backup file not found.");
    throw error;
  }
  if (!stat.isFile()) throw new LocalBackupError("INVALID_BACKUP", "Backup path is not a regular file.");
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || stat.size > maxBytes) {
    throw new LocalBackupError("TOO_LARGE", "Backup exceeds the permitted file size.");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(fs.readFileSync(filePath, "utf8")); } catch {
    throw new LocalBackupError("INVALID_BACKUP", "Backup file is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new LocalBackupError("INVALID_BACKUP", "Backup file must contain a JSON object.");
  }
  const backup = parsed as Record<string, unknown>;
  const business = backup.business;
  if (!business || typeof business !== "object" || Array.isArray(business) ||
      !Array.isArray(backup.items) || !Array.isArray(backup.parties) || !Array.isArray(backup.invoices)) {
    throw new LocalBackupError("INVALID_BACKUP", "Backup file is missing required business, items, parties or invoices sections.");
  }
  if (backup[LOCAL_SYNC_BACKUP_FIELD] !== undefined) {
    try {
      validateLocalSyncBackupBundle(backup[LOCAL_SYNC_BACKUP_FIELD]);
    } catch (error) {
      throw new LocalBackupError(
        "INVALID_BACKUP",
        error instanceof Error ? error.message : "Backup sync queue metadata is invalid."
      );
    }
  }
  return backup;
}
