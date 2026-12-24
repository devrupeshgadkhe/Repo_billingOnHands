import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import express from "express";
import type { DatabaseState } from "../types.js";
import { openLocalSqliteStore, type LocalSqliteStore } from "./localSqliteStore.js";
import { createLocalBackupSnapshot, readLocalBackupSnapshot } from "./localBackupStore.js";
import { createLocalBackupRouter } from "./localBackupRouter.js";
import { sha256Hex } from "./cloud/syncService.js";
import {
  createLocalSyncBackupBundle,
  prepareLocalSyncBackupRestore
} from "./localSyncBackup.js";
import {
  readLocalOutbox,
  readLocalSyncInbox,
  writeLocalCloudSyncConfig,
  writeLocalOutbox,
  writeLocalSyncInbox,
  type LocalOutboxEntry,
  type LocalSyncInboxEntry
} from "./localSyncReadiness.js";

const initialState = {
  business: { name: "Existing Shop", businessType: "grocery" },
  items: [{ id: "old-item", stockQuantity: 5 }],
  parties: [{ id: "old-party", currentBalance: 50 }],
  invoices: [{ id: "old-invoice", totalAmount: 100 }]
} as unknown as DatabaseState;
const incomingState = {
  business: { name: "Imported Shop", businessType: "restaurant" },
  items: [{ id: "new-item", stockQuantity: 22 }],
  parties: [{ id: "new-party", currentBalance: 0 }],
  invoices: [{ id: "new-invoice", totalAmount: 450 }]
} as unknown as DatabaseState;

describe("local backup HTTP routes", () => {
  let directory: string;
  let backupDirectory: string;
  let syncDirectory: string;
  let server: import("node:http").Server;
  let baseUrl: string;
  let activeState: DatabaseState;
  let sqliteStore: LocalSqliteStore<DatabaseState> | null;
  let writeCount: number;

  beforeEach(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-backup-http-"));
    backupDirectory = path.join(directory, "backups");
    syncDirectory = path.join(directory, "sync");
    fs.mkdirSync(backupDirectory, { recursive: true });
    writeLocalCloudSyncConfig(syncDirectory, {
      clientId: "BOH-TESTCLIENT01",
      deviceId: "DEV-DEVICE1",
      deviceName: "Test Device",
      planTier: "remote",
      cloudSyncEnabled: true,
      subscriptionStatus: "active",
      migrationStatus: "completed",
      cloudApiBaseUrl: "https://cloud.example.test",
      tenantId: "10000000-0000-0000-0000-000000000001",
      shopId: "20000000-0000-0000-0000-000000000001",
      lastSyncedSeq: 8,
      lastBootstrapAt: "2026-12-24T08:00:00.000Z",
      lastBootstrapChecksum: "a".repeat(64),
      updatedAt: "2026-12-24T08:00:00.000Z"
    });
    activeState = structuredClone(initialState);
    sqliteStore = null;
    writeCount = 0;
    const app = express();
    app.use(express.json({ limit: "2mb" }));
    app.use("/api", createLocalBackupRouter({
      backupDirectory,
      readCurrentState: () => sqliteStore ? sqliteStore.read() : activeState,
      writeState: (state) => {
        writeCount++;
        if (sqliteStore) sqliteStore.write(state);
        else activeState = structuredClone(state);
      },
      readInstallLock: () => ({ businessModeLocked: true, businessType: "grocery" }),
      normalizeDatabaseState: (state) => structuredClone(state) as unknown as DatabaseState,
      generateBackupFileName: (name) => `${name.replace(/[^A-Za-z0-9_-]/g, "_")}_Safety.json`,
      createBackupPayload: (state) => ({
        ...(state as unknown as Record<string, unknown>),
        __bohLocalSyncBackup: createLocalSyncBackupBundle(syncDirectory)
      }),
      prepareSyncBackupRestore: (value) => prepareLocalSyncBackupRestore(syncDirectory, value)
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port.");
    baseUrl = `http://127.0.0.1:${address.port}/api`;
  });

  afterEach(async () => {
    if (server?.listening) await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
    sqliteStore?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  async function request(route: string, options: RequestInit = {}) {
    return fetch(`${baseUrl}${route}`, {
      ...options,
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
    });
  }

  async function runRestoreAssertions(mode: "json" | "sqlite", action: () => Promise<void>) {
    if (mode === "sqlite") {
      sqliteStore = openLocalSqliteStore<DatabaseState>({
        databasePath: path.join(directory, "state.sqlite"),
        legacyJsonPath: path.join(directory, "legacy.json"),
        initialState: activeState
      });
    }
    await action();
    const actual = sqliteStore ? sqliteStore.read() : activeState;
    assert.deepEqual(actual.items, incomingState.items);
    assert.deepEqual(actual.parties, incomingState.parties);
    assert.equal(actual.business.businessType, "grocery");
  }

  for (const mode of ["json", "sqlite"] as const) {
    it(`restores a backup file and exposes its safety snapshot with ${mode} persistence`, async () => {
      const source = createLocalBackupSnapshot(backupDirectory, "Imported_Shop.json", incomingState);
      await runRestoreAssertions(mode, async () => {
        const response = await request(`/backups/restore/${source.fileName}`, { method: "POST" });
        assert.equal(response.status, 200);
        const body = await response.json() as { safetyBackup: { fileName: string } };
        assert.ok(body.safetyBackup.fileName);
        assert.deepEqual(readLocalBackupSnapshot(backupDirectory, body.safetyBackup.fileName).items, initialState.items);
        assert.equal(writeCount, 1);
      });
    });

    it(`restores an uploaded payload and exposes its safety snapshot with ${mode} persistence`, async () => {
      await runRestoreAssertions(mode, async () => {
        const response = await request("/db/restore", { method: "POST", body: JSON.stringify(incomingState) });
        assert.equal(response.status, 200);
        const body = await response.json() as { safetyBackup: { fileName: string } };
        assert.ok(body.safetyBackup.fileName);
        assert.deepEqual(readLocalBackupSnapshot(backupDirectory, body.safetyBackup.fileName).items, initialState.items);
        assert.equal(writeCount, 1);
      });
    });
  }

  it("does not write active state when pre-restore snapshot creation fails", async () => {
    const source = createLocalBackupSnapshot(backupDirectory, "Imported_Shop.json", incomingState);
    const app = express();
    app.use(express.json());
    app.use("/api", createLocalBackupRouter({
      backupDirectory,
      readCurrentState: () => activeState,
      writeState: (state) => { writeCount++; activeState = state; },
      readInstallLock: () => ({ businessModeLocked: false }),
      normalizeDatabaseState: (state) => structuredClone(state) as unknown as DatabaseState,
      generateBackupFileName: () => "blocked.json",
      createSnapshot: () => { throw new Error("simulated snapshot storage failure"); }
    }));
    const failureServer = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      failureServer.once("listening", resolve);
      failureServer.once("error", reject);
    });
    const address = failureServer.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port.");
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/backups/restore/${source.fileName}`, { method: "POST" });
      assert.equal(response.status, 500);
      assert.equal(writeCount, 0);
      assert.deepEqual(activeState.items, initialState.items);
    } finally {
      await new Promise<void>((resolve, reject) => failureServer.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("rejects malformed payloads, invalid filenames and missing files without writes", async () => {
    assert.equal((await request("/db/restore", { method: "POST", body: JSON.stringify([]) })).status, 400);
    assert.equal((await request("/db/restore", { method: "POST", body: JSON.stringify({ business: {}, items: [] }) })).status, 400);
    assert.equal((await request("/backups/restore/%2E%2E%2Foutside.json", { method: "POST" })).status, 400);
    assert.equal((await request("/backups/restore/missing.json", { method: "POST" })).status, 404);
    assert.equal(writeCount, 0);
    assert.deepEqual(activeState.items, initialState.items);
  });

  it("downloads only validated backups with no-store headers", async () => {
    const source = createLocalBackupSnapshot(backupDirectory, "Download_Shop.json", incomingState);
    const response = await request(`/backups/download/${source.fileName}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-disposition") || "", /attachment/);
    assert.deepEqual((await response.json()).items, incomingState.items);
  });


  function sidecarOutbox(mutationId: string): LocalOutboxEntry {
    return {
      mutationId,
      clientId: "BOH-TESTCLIENT01",
      deviceId: "DEV-DEVICE1",
      entityType: "store_state_delta",
      entityId: "20000000-0000-0000-0000-000000000001",
      operation: "upsert",
      baseVersion: null,
      payload: { marker: mutationId },
      payloadHash: sha256Hex({ mutationId }),
      clientTimestamp: "2026-12-24T09:00:00.000Z",
      status: "pending",
      syncSeq: null,
      errorCode: null
    };
  }

  function sidecarInbox(syncSeq: number): LocalSyncInboxEntry {
    const change = {
      syncSeq,
      mutationId: `remote-${syncSeq}`,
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
      status: "pending"
    };
  }

  it("backs up and merges cloud sync queues with the business restore for JSON and SQLite", async () => {
    for (const mode of ["json", "sqlite"] as const) {
      writeLocalOutbox(syncDirectory, [sidecarOutbox("mutation-current-queue-0001")]);
      writeLocalSyncInbox(syncDirectory, [sidecarInbox(10)]);
      const sourceDirectory = path.join(directory, `source-${mode}`);
      fs.mkdirSync(sourceDirectory, { recursive: true });
      writeLocalCloudSyncConfig(sourceDirectory, {
        clientId: "BOH-TESTCLIENT01",
        deviceId: "DEV-DEVICE1",
        deviceName: "Test Device",
        planTier: "remote",
        cloudSyncEnabled: true,
        subscriptionStatus: "active",
        migrationStatus: "completed",
        cloudApiBaseUrl: "https://cloud.example.test",
        tenantId: "10000000-0000-0000-0000-000000000001",
        shopId: "20000000-0000-0000-0000-000000000001",
        lastSyncedSeq: 8,
        lastBootstrapAt: "2026-12-24T08:00:00.000Z",
        lastBootstrapChecksum: "a".repeat(64),
        updatedAt: "2026-12-24T08:00:00.000Z"
      });
      writeLocalOutbox(sourceDirectory, [sidecarOutbox("mutation-backup-queue-0001")]);
      writeLocalSyncInbox(sourceDirectory, [sidecarInbox(11)]);
      const bundle = createLocalSyncBackupBundle(sourceDirectory);
      const source = createLocalBackupSnapshot(
        backupDirectory,
        `Imported_With_Sync_${mode}.json`,
        { ...incomingState, __bohLocalSyncBackup: bundle }
      );
      await runRestoreAssertions(mode, async () => {
        const response = await request(`/backups/restore/${source.fileName}`, { method: "POST" });
        assert.equal(response.status, 200);
        const body = await response.json() as {
          safetyBackup: { fileName: string };
          syncQueues: { outboxEntries: number; inboxEntries: number };
        };
        assert.deepEqual(body.syncQueues, { outboxEntries: 2, inboxEntries: 2 });
        assert.deepEqual(readLocalOutbox(syncDirectory).map(entry => entry.mutationId).sort(), ["mutation-backup-queue-0001", "mutation-current-queue-0001"]);
        assert.deepEqual(readLocalSyncInbox(syncDirectory).map(entry => entry.syncSeq), [10, 11]);
        const safety = readLocalBackupSnapshot(backupDirectory, body.safetyBackup.fileName);
        const safetyBundle = safety.__bohLocalSyncBackup as { outbox: LocalOutboxEntry[]; inbox: LocalSyncInboxEntry[] };
        assert.deepEqual(safetyBundle.outbox.map(entry => entry.mutationId), ["mutation-current-queue-0001"]);
        assert.deepEqual(safetyBundle.inbox.map(entry => entry.syncSeq), [10]);
      });
      fs.rmSync(sourceDirectory, { recursive: true, force: true });
      writeLocalOutbox(syncDirectory, []);
      writeLocalSyncInbox(syncDirectory, []);
    }
  });


  it("restores uploaded JSON backups with same-device sync queue reconciliation", async () => {
    writeLocalOutbox(syncDirectory, [sidecarOutbox("mutation-current-upload-0001")]);
    writeLocalSyncInbox(syncDirectory, [sidecarInbox(20)]);
    const sourceDirectory = path.join(directory, "uploaded-source");
    fs.mkdirSync(sourceDirectory, { recursive: true });
    writeLocalCloudSyncConfig(sourceDirectory, {
      clientId: "BOH-TESTCLIENT01",
      deviceId: "DEV-DEVICE1",
      deviceName: "Test Device",
      planTier: "remote",
      cloudSyncEnabled: true,
      subscriptionStatus: "active",
      migrationStatus: "completed",
      cloudApiBaseUrl: "https://cloud.example.test",
      tenantId: "10000000-0000-0000-0000-000000000001",
      shopId: "20000000-0000-0000-0000-000000000001",
      lastSyncedSeq: 8,
      lastBootstrapAt: "2026-12-24T08:00:00.000Z",
      lastBootstrapChecksum: "a".repeat(64),
      updatedAt: "2026-12-24T08:00:00.000Z"
    });
    writeLocalOutbox(sourceDirectory, [sidecarOutbox("mutation-backup-upload-0001")]);
    writeLocalSyncInbox(sourceDirectory, [sidecarInbox(21)]);
    const bundle = createLocalSyncBackupBundle(sourceDirectory);
    const response = await request("/db/restore", {
      method: "POST",
      body: JSON.stringify({ ...incomingState, __bohLocalSyncBackup: bundle })
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { syncQueues: { outboxEntries: number; inboxEntries: number } };
    assert.deepEqual(body.syncQueues, { outboxEntries: 2, inboxEntries: 2 });
    assert.deepEqual(readLocalOutbox(syncDirectory).map(entry => entry.mutationId).sort(), [
      "mutation-backup-upload-0001",
      "mutation-current-upload-0001"
    ]);
    assert.deepEqual(readLocalSyncInbox(syncDirectory).map(entry => entry.syncSeq), [20, 21]);
  });

  it("rolls the business database back if applying restored sync queues fails", async () => {
    const rollbackApp = express();
    rollbackApp.use(express.json());
    rollbackApp.use("/api", createLocalBackupRouter({
      backupDirectory,
      readCurrentState: () => activeState,
      writeState: state => { writeCount++; activeState = structuredClone(state); },
      readInstallLock: () => ({ businessModeLocked: false }),
      normalizeDatabaseState: state => structuredClone(state) as unknown as DatabaseState,
      generateBackupFileName: () => "Sync_Restore_Rollback_Safety.json",
      prepareSyncBackupRestore: () => ({
        summary: { outboxEntries: 1, inboxEntries: 1 },
        apply: () => { throw new Error("simulated sidecar write failure"); }
      })
    }));
    const rollbackServer = rollbackApp.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      rollbackServer.once("listening", resolve);
      rollbackServer.once("error", reject);
    });
    const address = rollbackServer.address();
    if (!address || typeof address === "string") throw new Error("Rollback test server did not bind.");
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/db/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(incomingState)
      });
      assert.equal(response.status, 500);
      assert.equal(writeCount, 2);
      assert.deepEqual(activeState.items, initialState.items);
    } finally {
      await new Promise<void>((resolve, reject) => rollbackServer.close(error => error ? reject(error) : resolve()));
    }
  });

  it("rejects a backup from another cloud device before changing business data or queues", async () => {
    const foreignDirectory = path.join(directory, "foreign-device");
    fs.mkdirSync(foreignDirectory, { recursive: true });
    writeLocalCloudSyncConfig(foreignDirectory, {
      clientId: "BOH-OTHERCLIENT01",
      deviceId: "DEV-OTHERDEVICE1",
      deviceName: "Other Device",
      planTier: "remote",
      cloudSyncEnabled: true,
      subscriptionStatus: "active",
      migrationStatus: "completed",
      cloudApiBaseUrl: "https://cloud.example.test",
      tenantId: "10000000-0000-0000-0000-000000000001",
      shopId: "20000000-0000-0000-0000-000000000001",
      lastSyncedSeq: 0,
      lastBootstrapAt: null,
      lastBootstrapChecksum: null,
      updatedAt: "2026-12-24T08:00:00.000Z"
    });
    const foreignBundle = createLocalSyncBackupBundle(foreignDirectory);
    const source = createLocalBackupSnapshot(
      backupDirectory,
      "Foreign_Device_Backup.json",
      { ...incomingState, __bohLocalSyncBackup: foreignBundle }
    );
    const response = await request(`/backups/restore/${source.fileName}`, { method: "POST" });
    assert.equal(response.status, 409);
    assert.equal((await response.json() as { code: string }).code, "SYNC_BACKUP_RESTORE_REJECTED");
    assert.equal(writeCount, 0);
    assert.deepEqual(activeState.items, initialState.items);
    assert.equal(readLocalOutbox(syncDirectory).length, 0);
  });

  it("requires privileged authorization before backup export or restore and never writes on denial", async () => {
    const source = createLocalBackupSnapshot(backupDirectory, "Privileged_Shop.json", incomingState);
    const deniedApp = express();
    deniedApp.use(express.json());
    deniedApp.use("/api", createLocalBackupRouter({
      backupDirectory,
      readCurrentState: () => activeState,
      writeState: (state) => { writeCount++; activeState = state; },
      readInstallLock: () => ({ businessModeLocked: true, businessType: "grocery" }),
      normalizeDatabaseState: (state) => structuredClone(state) as unknown as DatabaseState,
      generateBackupFileName: () => "denied-safety.json",
      requireAdministration: (_req, res, _next) => { res.status(403).json({ error: "Owner/admin required." }); }
    }));
    const deniedServer = deniedApp.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      deniedServer.once("listening", resolve);
      deniedServer.once("error", reject);
    });
    const address = deniedServer.address();
    if (!address || typeof address === "string") throw new Error("Denied test server did not bind.");
    try {
      const base = `http://127.0.0.1:${address.port}/api`;
      const download = await fetch(`${base}/backups/download/${source.fileName}`);
      const restore = await fetch(`${base}/backups/restore/${source.fileName}`, { method: "POST" });
      const uploadRestore = await fetch(`${base}/db/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(incomingState)
      });
      assert.equal(download.status, 403);
      assert.equal(restore.status, 403);
      assert.equal(uploadRestore.status, 403);
      assert.equal(writeCount, 0);
      assert.deepEqual(activeState.items, initialState.items);
    } finally {
      await new Promise<void>((resolve, reject) => deniedServer.close(error => error ? reject(error) : resolve()));
    }
  });
});
