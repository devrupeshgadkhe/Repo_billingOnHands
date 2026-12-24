import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createLocalBackupSnapshot, LocalBackupError, readLocalBackupSnapshot } from "./localBackupStore.js";
import { openLocalSqliteStore } from "./localSqliteStore.js";

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-local-backup-"));
  return { directory, databasePath: path.join(directory, "billing-on-hand.sqlite"), legacyJsonPath: path.join(directory, "db.json") };
}
const fileName = "Offline_Shop_2026-12-24_11-00-00.json";
const currentState = {
  business: { name: "Offline Shop", businessType: "grocery" },
  items: [{ id: "item-1", stockQuantity: 8 }],
  parties: [{ id: "party-1", currentBalance: 120 }],
  invoices: [{ id: "invoice-1", totalAmount: 250 }],
  payments: [{ id: "payment-1", amount: 100 }]
};

test("creates complete atomic snapshots and never overwrites same-second backups", () => {
  const { directory } = fixture();
  try {
    const first = createLocalBackupSnapshot(directory, fileName, currentState);
    const second = createLocalBackupSnapshot(directory, fileName, { ...currentState, marker: "second" });
    assert.equal(first.fileName, fileName);
    assert.equal(second.fileName, "Offline_Shop_2026-12-24_11-00-00_1.json");
    assert.deepEqual(readLocalBackupSnapshot(directory, first.fileName), currentState);
    assert.equal(readLocalBackupSnapshot(directory, second.fileName).marker, "second");
    assert.deepEqual(fs.readdirSync(directory).filter(name => name.endsWith(".tmp")), []);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("rejects path traversal, unsafe names, missing files and malformed backup content", () => {
  const { directory } = fixture();
  try {
    for (const unsafe of ["../outside.json", "..\\outside.json", "C:\\outside.json", "nested/file.json", "backup.txt"]) {
      assert.throws(() => readLocalBackupSnapshot(directory, unsafe), (error: unknown) =>
        error instanceof LocalBackupError && error.code === "INVALID_FILENAME");
    }
    assert.throws(() => readLocalBackupSnapshot(directory, fileName), (error: unknown) =>
      error instanceof LocalBackupError && error.code === "NOT_FOUND");
    fs.writeFileSync(path.join(directory, fileName), "{bad json", "utf8");
    assert.throws(() => readLocalBackupSnapshot(directory, fileName), (error: unknown) =>
      error instanceof LocalBackupError && error.code === "INVALID_BACKUP");
    fs.writeFileSync(path.join(directory, fileName), JSON.stringify({ business: {}, items: [] }), "utf8");
    assert.throws(() => readLocalBackupSnapshot(directory, fileName), /missing required/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});


test("rejects backup files whose embedded cloud sync sidecar checksum is invalid", () => {
  const { directory } = fixture();
  try {
    createLocalBackupSnapshot(directory, fileName, {
      ...currentState,
      __bohLocalSyncBackup: {
        version: 1,
        identity: {
          clientId: "BOH-TESTCLIENT01",
          deviceId: "DEV-DEVICE1",
          tenantId: "10000000-0000-0000-0000-000000000001",
          shopId: "20000000-0000-0000-0000-000000000001"
        },
        outbox: [],
        inbox: [],
        checksum: "0".repeat(64)
      }
    });
    assert.throws(() => readLocalBackupSnapshot(directory, fileName), (error: unknown) =>
      error instanceof LocalBackupError && error.code === "INVALID_BACKUP");
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("retention keeps the newest configured number of valid snapshots", () => {
  const { directory } = fixture();
  try {
    const first = createLocalBackupSnapshot(directory, "Shop_2026-12-24_10-00-00.json", currentState, 2);
    fs.utimesSync(path.join(directory, first.fileName), new Date(1000), new Date(1000));
    const second = createLocalBackupSnapshot(directory, "Shop_2026-12-24_10-00-01.json", currentState, 2);
    fs.utimesSync(path.join(directory, second.fileName), new Date(2000), new Date(2000));
    const third = createLocalBackupSnapshot(directory, "Shop_2026-12-24_10-00-02.json", currentState, 2);
    assert.equal(fs.existsSync(path.join(directory, first.fileName)), false);
    assert.equal(fs.existsSync(path.join(directory, third.fileName)), true);
    assert.equal(fs.readdirSync(directory).filter(name => name.endsWith(".json")).length, 2);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("pre-restore safety snapshot survives a failed write and restored SQLite state survives restart", () => {
  const { directory, databasePath, legacyJsonPath } = fixture();
  const original = { ...currentState, items: [{ id: "before-restore", stockQuantity: 8 }] };
  const restored = { ...currentState, items: [{ id: "restored-item", stockQuantity: 31 }] };
  const first = openLocalSqliteStore({ databasePath, legacyJsonPath, initialState: original });
  const db = new DatabaseSync(databasePath);
  try {
    const source = createLocalBackupSnapshot(directory, fileName, restored);
    const safety = createLocalBackupSnapshot(directory, "Shop_PreRestore_2026-12-24_11-00-00.json", first.read());
    assert.deepEqual(readLocalBackupSnapshot(directory, source.fileName), restored);
    assert.deepEqual(readLocalBackupSnapshot(directory, safety.fileName), original);
    db.exec(`
      CREATE TRIGGER reject_backup_restore
      BEFORE UPDATE ON boh_local_state
      BEGIN
        SELECT RAISE(ABORT, 'simulated restore write failure');
      END;
    `);
    assert.throws(() => first.write(restored), /simulated restore write failure/);
    assert.deepEqual(first.read(), original);
    assert.deepEqual(readLocalBackupSnapshot(directory, safety.fileName), original);
    db.exec("DROP TRIGGER reject_backup_restore;");
    first.write(readLocalBackupSnapshot(directory, source.fileName) as typeof restored);
    assert.deepEqual(first.read(), restored);
  } finally { db.close(); first.close(); }
  const reopened = openLocalSqliteStore({ databasePath, legacyJsonPath, initialState: {} });
  try { assert.deepEqual(reopened.read(), restored); }
  finally { reopened.close(); fs.rmSync(directory, { recursive: true, force: true }); }
});
