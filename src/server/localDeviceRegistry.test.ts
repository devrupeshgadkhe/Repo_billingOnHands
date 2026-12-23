import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { openLocalSqliteStore } from "./localSqliteStore.ts";
import { LocalDeviceRegistry } from "./localDeviceRegistry.ts";
import {
  canManageLocalUsers,
  extractLocalSessionToken,
  LocalSessionStore
} from "./localSessionStore.ts";

function removeTempDirectory(directory: string): void {
  // Windows can briefly retain SQLite/WAL handles after DatabaseSync.close().
  // Retry only transient handle-lock errors; preserve all other failures.
  for (let attempt = 0; ; attempt += 1) {
    try {
      fs.rmSync(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if ((code !== "EBUSY" && code !== "EPERM") || attempt >= 20) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

function withTempStore(run: (filePath: string) => void): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-local-sessions-"));
  try {
    run(path.join(directory, "sessions.json"));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("issues opaque sessions and persists only a SHA-256 token digest", () => {
  withTempStore((filePath) => {
    const store = new LocalSessionStore(filePath, () => 1_000_000);
    const token = store.issue("Owner");
    assert.match(token, /^sess_[a-f0-9]{64}$/);
    assert.equal(store.verify(token)?.username, "owner");
    const persisted = fs.readFileSync(filePath, "utf8");
    assert.equal(persisted.includes(token), false);
    assert.equal(Object.keys(JSON.parse(persisted)).length, 1);
  });
});

test("expires sessions after the configured lifetime", () => {
  withTempStore((filePath) => {
    let now = 2_000_000;
    const store = new LocalSessionStore(filePath, () => now, 1000);
    const token = store.issue("owner");
    assert.equal(store.verify(token)?.username, "owner");
    now += 1001;
    assert.equal(store.verify(token), null);
  });
});

test("migrates legacy plaintext token keys to hashed keys without changing identity", () => {
  withTempStore((filePath) => {
    const token = "sess_legacyuser_0123456789abcdef0123456789abcdef0123456789abcdef";
    fs.writeFileSync(filePath, JSON.stringify({
      [token]: { username: "LegacyUser", createdAt: 3_000_000 }
    }));
    const store = new LocalSessionStore(filePath, () => 3_000_100);
    assert.equal(store.verify(token)?.username, "legacyuser", "Existing unexpired sessions remain valid during digest migration.");
    const persisted = fs.readFileSync(filePath, "utf8");
    assert.equal(persisted.includes(token), false);
    assert.equal(Object.keys(JSON.parse(persisted)).length, 1);
  });
});

test("revokes every session for one user without affecting other users", () => {
  withTempStore((filePath) => {
    const store = new LocalSessionStore(filePath, () => 4_000_000);
    const first = store.issue("owner");
    const second = store.issue("owner");
    const other = store.issue("cashier");
    store.revokeUser("OWNER");
    assert.equal(store.verify(first), null);
    assert.equal(store.verify(second), null);
    assert.equal(store.verify(other)?.username, "cashier");
  });
});

test("malformed session files fail closed", () => {
  withTempStore((filePath) => {
    fs.writeFileSync(filePath, "{not-json");
    const store = new LocalSessionStore(filePath, () => 5_000_000);
    assert.equal(store.verify("sess_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), null);
  });
});

test("extracts bearer and legacy local token headers", () => {
  assert.equal(extractLocalSessionToken("Bearer sess_abc", null), "sess_abc");
  assert.equal(extractLocalSessionToken("invalid", "legacy-token"), "legacy-token");
  assert.equal(extractLocalSessionToken(null, null), "");
});

test("only owners, admins, and explicitly authorized managers can administer users", () => {
  assert.equal(canManageLocalUsers({ role: "owner" }), true);
  assert.equal(canManageLocalUsers({ role: "admin" }), true);
  assert.equal(canManageLocalUsers({ role: "manager", permissions: { access_control: { view: true, update: true } } }), true);
  assert.equal(canManageLocalUsers({ role: "manager", permissions: { access_control: { view: true, update: false } } }), false);
  assert.equal(canManageLocalUsers({ role: "staff" }), false);
  assert.equal(canManageLocalUsers(null), false);
});

test("binds a session to one device and revokes only that device's sessions", () => {
  withTempStore((filePath) => {
    const store = new LocalSessionStore(filePath, () => 6_000_000);
    const first = store.issue("cashier", "device_one");
    const second = store.issue("cashier", "device_two");
    const legacy = store.issue("cashier");
    assert.equal(store.verify(first)?.deviceId, "device_one");
    assert.equal(store.verify(second)?.deviceId, "device_two");
    store.revokeDevice("device_one");
    assert.equal(store.verify(first), null);
    assert.equal(store.verify(second)?.deviceId, "device_two");
    assert.equal(store.verify(legacy)?.deviceId, undefined);
  });
});

test("persists device-bound sessions in SQLite metadata across store restarts", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-session-sqlite-"));
  const filePath = path.join(directory, "sessions.json");
  const databasePath = path.join(directory, "local.sqlite");
  const open = () => openLocalSqliteStore({
    databasePath,
    legacyJsonPath: path.join(directory, "db.json"),
    initialState: {}
  });
  try {
    const firstDb = open();
    const firstStore = new LocalSessionStore(filePath, () => 7_000_000, undefined, firstDb);
    const token = firstStore.issue("cashier", "device_sqlite");
    firstDb.close();

    const secondDb = open();
    const secondStore = new LocalSessionStore(filePath, () => 7_000_001, undefined, secondDb);
    assert.equal(secondStore.verify(token)?.deviceId, "device_sqlite");
    secondStore.revokeDevice("device_sqlite");
    assert.equal(secondStore.verify(token), null);
    secondDb.close();
    assert.equal(fs.existsSync(filePath), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("persists pairing codes and device revocations in SQLite metadata across restarts", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-device-sqlite-"));
  const filePath = path.join(directory, "devices.json");
  const databasePath = path.join(directory, "local.sqlite");
  const open = () => openLocalSqliteStore({
    databasePath,
    legacyJsonPath: path.join(directory, "db.json"),
    initialState: {}
  });
  try {
    const firstDb = open();
    const firstRegistry = new LocalDeviceRegistry(filePath, () => 8_000_000, undefined, firstDb);
    const { code } = firstRegistry.issuePairingCode("owner", "LAN Tablet");
    firstDb.close();

    const secondDb = open();
    const secondRegistry = new LocalDeviceRegistry(filePath, () => 8_000_001, undefined, secondDb);
    const device = secondRegistry.consumePairingCode(code, "cashier");
    assert.ok(device);
    secondRegistry.revokeDevice(device.deviceId);
    secondDb.close();

    const thirdDb = open();
    const thirdRegistry = new LocalDeviceRegistry(filePath, () => 8_000_002, undefined, thirdDb);
    assert.equal(thirdRegistry.isDeviceActive(device.deviceId), false);
    assert.equal(thirdRegistry.consumePairingCode(code, "cashier"), null);
    thirdDb.close();
    assert.equal(fs.existsSync(filePath), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
