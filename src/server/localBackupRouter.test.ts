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
  let server: import("node:http").Server;
  let baseUrl: string;
  let activeState: DatabaseState;
  let sqliteStore: LocalSqliteStore<DatabaseState> | null;
  let writeCount: number;

  beforeEach(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-backup-http-"));
    backupDirectory = path.join(directory, "backups");
    fs.mkdirSync(backupDirectory, { recursive: true });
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
      generateBackupFileName: (name) => `${name.replace(/[^A-Za-z0-9_-]/g, "_")}_Safety.json`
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
