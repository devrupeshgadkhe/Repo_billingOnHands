import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sha256Hex } from "./cloud/syncService.js";
import {
  readLocalCloudSyncConfig,
  readLocalOutbox,
  readLocalSyncInbox,
  writeLocalCloudSyncConfig,
  writeLocalOutbox,
  writeLocalSyncInbox,
  type LocalOutboxEntry,
  type LocalSyncInboxEntry
} from "./localSyncReadiness.js";
import {
  createLocalSyncBackupBundle,
  prepareLocalSyncBackupRestore,
  validateLocalSyncBackupBundle
} from "./localSyncBackup.js";

const IDENTITY = {
  clientId: "BOH-TESTCLIENT01",
  deviceId: "DEV-DEVICE1",
  tenantId: "10000000-0000-0000-0000-000000000001",
  shopId: "20000000-0000-0000-0000-000000000001"
};

function withDirectory(run: (directory: string) => void): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-sync-backup-test-"));
  try { run(directory); }
  finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

function configure(directory: string, overrides: Partial<typeof IDENTITY> = {}): void {
  writeLocalCloudSyncConfig(directory, {
    ...IDENTITY,
    ...overrides,
    deviceName: "Backup Test Device",
    planTier: "remote",
    cloudSyncEnabled: true,
    subscriptionStatus: "active",
    migrationStatus: "completed",
    cloudApiBaseUrl: "https://cloud.example.test",
    lastSyncedSeq: 8,
    lastBootstrapAt: "2026-12-24T08:00:00.000Z",
    lastBootstrapChecksum: "a".repeat(64),
    updatedAt: "2026-12-24T08:00:00.000Z"
  });
}

function outboxEntry(overrides: Partial<LocalOutboxEntry> = {}): LocalOutboxEntry {
  return {
    mutationId: "mutation-backup-test-0001",
    clientId: IDENTITY.clientId,
    deviceId: IDENTITY.deviceId,
    entityType: "store_state_delta",
    entityId: IDENTITY.shopId,
    operation: "upsert",
    baseVersion: null,
    payload: { checksum: "b".repeat(64) },
    payloadHash: "c".repeat(64),
    clientTimestamp: "2026-12-24T09:00:00.000Z",
    status: "pending",
    syncSeq: null,
    errorCode: null,
    ...overrides
  };
}

function inboxEntry(syncSeq: number, overrides: Partial<LocalSyncInboxEntry> = {}): LocalSyncInboxEntry {
  const change = {
    syncSeq,
    mutationId: `remote-mutation-${syncSeq}`,
    deviceId: "DEV-REMOTEDEVICE1",
    entityType: "item",
    entityId: `item-${syncSeq}`,
    operation: "upsert" as const,
    version: 1,
    payload: { id: `item-${syncSeq}`, name: "Remote item" },
    occurredAt: "2026-12-24T09:00:00.000Z"
  };
  return {
    ...change,
    payloadHash: sha256Hex(change),
    receivedAt: "2026-12-24T09:01:00.000Z",
    status: "pending",
    ...overrides
  };
}

test("creates an identity-bound sync backup without exporting credentials or cloud configuration", () => {
  withDirectory(directory => {
    configure(directory);
    writeLocalOutbox(directory, [outboxEntry()]);
    writeLocalSyncInbox(directory, [inboxEntry(9)]);
    const bundle = createLocalSyncBackupBundle(directory);
    assert.equal(bundle.version, 1);
    assert.deepEqual(bundle.identity, IDENTITY);
    assert.equal(bundle.outbox.length, 1);
    assert.equal(bundle.inbox.length, 1);
    assert.equal("licenseKey" in bundle, false);
    assert.equal("entitlementSig" in bundle, false);
    assert.equal("cloudApiBaseUrl" in bundle, false);
    assert.equal("lastSyncedSeq" in bundle, false);
    assert.deepEqual(validateLocalSyncBackupBundle(bundle), bundle);
  });
});

test("rejects a changed sidecar payload when its backup checksum no longer matches", () => {
  withDirectory(directory => {
    configure(directory);
    const bundle = createLocalSyncBackupBundle(directory);
    const tampered = {
      ...bundle,
      inbox: [inboxEntry(10)]
    };
    assert.throws(() => validateLocalSyncBackupBundle(tampered), /checksum/);
  });
});

test("merges backup queues idempotently and never downgrades an acknowledged outbox mutation", () => {
  withDirectory(directory => {
    configure(directory);
    const current = outboxEntry({ status: "synced", syncSeq: 12 });
    const incoming = outboxEntry({ status: "pending", syncSeq: 12 });
    writeLocalOutbox(directory, [current]);
    writeLocalSyncInbox(directory, [inboxEntry(9)]);
    const bundle = {
      version: 1 as const,
      identity: IDENTITY,
      outbox: [incoming],
      inbox: [inboxEntry(9), inboxEntry(10)],
      checksum: ""
    };
    const unsigned = {
      version: bundle.version,
      identity: bundle.identity,
      outbox: bundle.outbox,
      inbox: bundle.inbox
    };
    bundle.checksum = sha256Hex(unsigned);
    const prepared = prepareLocalSyncBackupRestore(directory, bundle);
    assert.deepEqual(prepared?.summary, { outboxEntries: 1, inboxEntries: 2 });
    prepared?.apply();
    assert.equal(readLocalOutbox(directory)[0]?.status, "synced");
    assert.deepEqual(readLocalSyncInbox(directory).map(entry => entry.syncSeq), [9, 10]);
  });
});

test("rejects backup queues from a different registered device before changing either queue", () => {
  withDirectory(directory => {
    configure(directory);
    writeLocalOutbox(directory, [outboxEntry()]);
    const bundle = {
      version: 1 as const,
      identity: { ...IDENTITY, deviceId: "DEV-OTHERDEVICE1" },
      outbox: [outboxEntry({ deviceId: "DEV-OTHERDEVICE1" })],
      inbox: [],
      checksum: ""
    };
    bundle.checksum = sha256Hex({
      version: bundle.version,
      identity: bundle.identity,
      outbox: bundle.outbox,
      inbox: bundle.inbox
    });
    assert.throws(() => prepareLocalSyncBackupRestore(directory, bundle), /different cloud device\/shop/);
    assert.equal(readLocalOutbox(directory).length, 1);
  });
});

test("rejects a same-sequence inbox content conflict without changing current queues", () => {
  withDirectory(directory => {
    configure(directory);
    const existing = inboxEntry(9);
    writeLocalSyncInbox(directory, [existing]);
    const changed = inboxEntry(9, { payload: { id: "tampered" } });
    changed.payloadHash = sha256Hex({
      syncSeq: changed.syncSeq,
      mutationId: changed.mutationId,
      deviceId: changed.deviceId,
      entityType: changed.entityType,
      entityId: changed.entityId,
      operation: changed.operation,
      version: changed.version,
      payload: changed.payload,
      occurredAt: changed.occurredAt
    });
    const bundle = {
      version: 1 as const,
      identity: IDENTITY,
      outbox: [],
      inbox: [changed],
      checksum: ""
    };
    bundle.checksum = sha256Hex({
      version: bundle.version,
      identity: bundle.identity,
      outbox: bundle.outbox,
      inbox: bundle.inbox
    });
    assert.throws(() => prepareLocalSyncBackupRestore(directory, bundle), /conflicts with an existing cloud sequence/);
    assert.equal(readLocalSyncInbox(directory)[0]?.payloadHash, existing.payloadHash);
  });
});

test("returns no sidecar restore plan for legacy business-only backup files", () => {
  withDirectory(directory => {
    configure(directory);
    assert.equal(prepareLocalSyncBackupRestore(directory, undefined), null);
    assert.equal(readLocalCloudSyncConfig(directory).deviceId, IDENTITY.deviceId);
  });
});
