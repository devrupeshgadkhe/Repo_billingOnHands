import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  readLocalCloudSyncConfig,
  readLocalOutbox,
  readLocalSyncInbox,
  writeLocalOutbox,
  writeLocalSyncInbox,
  type LocalOutboxEntry,
  type LocalSyncInboxEntry
} from "./localSyncReadiness.js";
import { sha256Hex } from "./cloud/syncService.js";

export const LOCAL_SYNC_BACKUP_FIELD = "__bohLocalSyncBackup";

interface LocalSyncBackupIdentity {
  clientId: string;
  deviceId: string;
  tenantId: string;
  shopId: string;
}

export interface LocalSyncBackupBundle {
  version: 1;
  identity: LocalSyncBackupIdentity;
  outbox: LocalOutboxEntry[];
  inbox: LocalSyncInboxEntry[];
  checksum: string;
}

export interface PreparedLocalSyncBackupRestore {
  summary: { outboxEntries: number; inboxEntries: number };
  apply(): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function stableBundlePayload(bundle: Omit<LocalSyncBackupBundle, "checksum">): object {
  return {
    version: bundle.version,
    identity: {
      clientId: bundle.identity.clientId,
      deviceId: bundle.identity.deviceId,
      tenantId: bundle.identity.tenantId,
      shopId: bundle.identity.shopId
    },
    outbox: bundle.outbox,
    inbox: bundle.inbox
  };
}

function sameIdentity(a: LocalSyncBackupIdentity, b: LocalSyncBackupIdentity): boolean {
  return a.clientId === b.clientId &&
    a.deviceId === b.deviceId &&
    a.tenantId === b.tenantId &&
    a.shopId === b.shopId;
}

function validateQueues(outbox: unknown, inbox: unknown): {
  outbox: LocalOutboxEntry[];
  inbox: LocalSyncInboxEntry[];
} {
  if (!Array.isArray(outbox) || !Array.isArray(inbox)) {
    throw new Error("Backup sync queue structure is invalid.");
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-sync-backup-"));
  try {
    writeLocalOutbox(directory, outbox as LocalOutboxEntry[]);
    writeLocalSyncInbox(directory, inbox as LocalSyncInboxEntry[]);
    const checkedOutbox = readLocalOutbox(directory);
    const checkedInbox = readLocalSyncInbox(directory);
    const mutationIds = new Set<string>();
    for (const entry of checkedOutbox) {
      if (mutationIds.has(entry.mutationId)) {
        throw new Error("Backup outbox contains duplicate mutation IDs.");
      }
      mutationIds.add(entry.mutationId);
    }
    const sequences = new Set<number>();
    for (const entry of checkedInbox) {
      if (sequences.has(entry.syncSeq)) {
        throw new Error("Backup inbox contains duplicate cloud sequences.");
      }
      sequences.add(entry.syncSeq);
      const { payloadHash, receivedAt: _receivedAt, status: _status, ...change } = entry;
      if (sha256Hex(change) !== payloadHash) {
        throw new Error("Backup inbox payload checksum is invalid.");
      }
    }
    return { outbox: checkedOutbox, inbox: checkedInbox };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

/** Include validated, identity-bound sync queues in local backup files; credentials/config are deliberately excluded. */
export function createLocalSyncBackupBundle(dbDir: string): LocalSyncBackupBundle {
  const config = readLocalCloudSyncConfig(dbDir);
  const identity = {
    clientId: config.clientId,
    deviceId: config.deviceId,
    tenantId: config.tenantId,
    shopId: config.shopId
  };
  const queues = validateQueues(readLocalOutbox(dbDir), readLocalSyncInbox(dbDir));
  if (queues.outbox.some(entry =>
    entry.clientId !== identity.clientId || entry.deviceId !== identity.deviceId
  )) {
    throw new Error("Local outbox contains mutations from a different device identity; backup was blocked.");
  }
  const unsigned: Omit<LocalSyncBackupBundle, "checksum"> = {
    version: 1,
    identity,
    outbox: queues.outbox,
    inbox: queues.inbox
  };
  return { ...unsigned, checksum: sha256Hex(stableBundlePayload(unsigned)) };
}

/** Validate an imported queue bundle before any live business database write occurs. */
export function validateLocalSyncBackupBundle(value: unknown): LocalSyncBackupBundle {
  if (!isRecord(value) ||
      Object.keys(value).sort().join(",") !== "checksum,identity,inbox,outbox,version" ||
      value.version !== 1 ||
      typeof value.checksum !== "string" || !/^[a-f0-9]{64}$/i.test(value.checksum) ||
      !isRecord(value.identity) ||
      Object.keys(value.identity).sort().join(",") !== "clientId,deviceId,shopId,tenantId" ||
      typeof value.identity.clientId !== "string" || !value.identity.clientId.trim() ||
      typeof value.identity.deviceId !== "string" || !value.identity.deviceId.trim() ||
      typeof value.identity.tenantId !== "string" ||
      typeof value.identity.shopId !== "string") {
    throw new Error("Backup sync queue metadata is invalid.");
  }
  const queues = validateQueues(value.outbox, value.inbox);
  const unsigned: Omit<LocalSyncBackupBundle, "checksum"> = {
    version: 1,
    identity: {
      clientId: value.identity.clientId,
      deviceId: value.identity.deviceId,
      tenantId: value.identity.tenantId,
      shopId: value.identity.shopId
    },
    outbox: queues.outbox,
    inbox: queues.inbox
  };
  if (sha256Hex(stableBundlePayload(unsigned)) !== value.checksum.toLowerCase()) {
    throw new Error("Backup sync queue checksum does not match its contents.");
  }
  if (queues.outbox.some(entry =>
    entry.clientId !== unsigned.identity.clientId || entry.deviceId !== unsigned.identity.deviceId
  )) {
    throw new Error("Backup outbox contains mutations from a different device identity.");
  }
  return { ...unsigned, checksum: value.checksum.toLowerCase() };
}

function mergeOutbox(current: LocalOutboxEntry[], incoming: LocalOutboxEntry[]): LocalOutboxEntry[] {
  const merged = new Map(current.map(entry => [entry.mutationId, entry]));
  for (const candidate of incoming) {
    const existing = merged.get(candidate.mutationId);
    if (!existing) {
      merged.set(candidate.mutationId, candidate);
      continue;
    }
    const immutableMutationHash = (entry: LocalOutboxEntry) => sha256Hex({
      mutationId: entry.mutationId,
      clientId: entry.clientId,
      deviceId: entry.deviceId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      operation: entry.operation,
      baseVersion: entry.baseVersion,
      payload: entry.payload,
      payloadHash: entry.payloadHash,
      clientTimestamp: entry.clientTimestamp
    });
    if (immutableMutationHash(existing) !== immutableMutationHash(candidate) ||
        (existing.syncSeq !== null && candidate.syncSeq !== null && existing.syncSeq !== candidate.syncSeq)) {
      throw new Error("Backup outbox conflicts with an existing mutation; restore was not applied.");
    }
    if (existing.status === "conflict" || existing.status === "rejected") continue;
    if (candidate.status === "conflict" || candidate.status === "rejected") {
      merged.set(candidate.mutationId, candidate);
      continue;
    }
    if (candidate.status === "synced" && candidate.syncSeq !== null) {
      merged.set(candidate.mutationId, candidate);
    }
  }
  return [...merged.values()];
}

function mergeInbox(current: LocalSyncInboxEntry[], incoming: LocalSyncInboxEntry[]): LocalSyncInboxEntry[] {
  const merged = new Map(current.map(entry => [entry.syncSeq, entry]));
  for (const candidate of incoming) {
    const existing = merged.get(candidate.syncSeq);
    const changeHash = (entry: LocalSyncInboxEntry) => {
      const { payloadHash: _payloadHash, receivedAt: _receivedAt, status: _status, ...change } = entry;
      return sha256Hex(change);
    };
    if (existing && (existing.payloadHash !== candidate.payloadHash ||
        changeHash(existing) !== changeHash(candidate))) {
      throw new Error("Backup inbox conflicts with an existing cloud sequence; restore was not applied.");
    }
    if (!existing) merged.set(candidate.syncSeq, candidate);
  }
  return [...merged.values()].sort((a, b) => a.syncSeq - b.syncSeq);
}

/**
 * Merge only queues belonging to the currently configured device/shop. Never
 * restore credentials, entitlement state, device identity or cloud cursor from a backup.
 */
export function prepareLocalSyncBackupRestore(
  dbDir: string,
  value: unknown
): PreparedLocalSyncBackupRestore | null {
  if (value === undefined) return null;
  const incoming = validateLocalSyncBackupBundle(value);
  const config = readLocalCloudSyncConfig(dbDir);
  const activeIdentity = {
    clientId: config.clientId,
    deviceId: config.deviceId,
    tenantId: config.tenantId,
    shopId: config.shopId
  };
  if (!sameIdentity(incoming.identity, activeIdentity)) {
    throw new Error("This backup belongs to a different cloud device/shop. Restore its Cloud snapshot on the registered device instead.");
  }

  const previousOutbox = readLocalOutbox(dbDir);
  const previousInbox = readLocalSyncInbox(dbDir);
  const nextOutbox = mergeOutbox(previousOutbox, incoming.outbox);
  const nextInbox = mergeInbox(previousInbox, incoming.inbox);
  return {
    summary: { outboxEntries: nextOutbox.length, inboxEntries: nextInbox.length },
    apply(): void {
      try {
        writeLocalOutbox(dbDir, nextOutbox);
        writeLocalSyncInbox(dbDir, nextInbox);
      } catch (error) {
        try {
          writeLocalOutbox(dbDir, previousOutbox);
          writeLocalSyncInbox(dbDir, previousInbox);
        } catch (rollbackError) {
          throw new Error(
            `Sync queue restore failed and queue rollback also failed: ${rollbackError instanceof Error ? rollbackError.message : "unknown rollback error"}`
          );
        }
        throw error;
      }
    }
  };
}
