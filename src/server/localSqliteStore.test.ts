import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { openLocalSqliteStore } from "./localSqliteStore.js";

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-local-sqlite-"));
  const legacyJsonPath = path.join(dir, "data", "db.json");
  const databasePath = path.join(dir, "data", "billing-on-hand.sqlite");
  fs.mkdirSync(path.dirname(legacyJsonPath), { recursive: true });
  return { dir, legacyJsonPath, databasePath };
}

test("imports existing JSON once and preserves an unchanged backup", () => {
  const paths = fixture();
  const legacy = {
    business: { name: "Offline Shop" },
    items: [{ id: "item-1", stockQuantity: 17 }],
    invoices: [{ id: "invoice-1", totalAmount: 125.5 }]
  };
  const original = JSON.stringify(legacy, null, 2);
  fs.writeFileSync(paths.legacyJsonPath, original, "utf8");

  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [], invoices: [] }
  });
  try {
    assert.equal(store.migration.migratedFromJson, true);
    assert.equal(store.migration.schemaVersion, 1);
    assert.ok(store.migration.legacyBackupPath);
    assert.equal(fs.readFileSync(store.migration.legacyBackupPath!, "utf8"), original);
    assert.deepEqual(store.read(), legacy);
    assert.equal(fs.readFileSync(paths.legacyJsonPath, "utf8"), original);
  } finally {
    store.close();
  }
});

test("does not re-import a changed legacy JSON file after SQLite is initialized", () => {
  const paths = fixture();
  const first = { business: { name: "Original" }, items: [] };
  fs.writeFileSync(paths.legacyJsonPath, JSON.stringify(first), "utf8");

  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  store.close();
  fs.writeFileSync(paths.legacyJsonPath, JSON.stringify({ business: { name: "Changed" }, items: [] }), "utf8");

  const reopened = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  try {
    assert.equal(reopened.migration.migratedFromJson, false);
    assert.deepEqual(reopened.read(), first);
  } finally {
    reopened.close();
  }
});

test("writes are durable across close and reopen", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: { name: "New Shop" }, items: [] }
  });
  store.write({ business: { name: "Updated Shop" }, items: [{ id: "a" }] });
  store.close();

  const reopened = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  try {
    assert.deepEqual(reopened.read(), {
      business: { name: "Updated Shop" },
      items: [{ id: "a" }]
    });
  } finally {
    reopened.close();
  }
});

test("refuses malformed legacy JSON without replacing the source file", () => {
  const paths = fixture();
  const malformed = "{not-json";
  fs.writeFileSync(paths.legacyJsonPath, malformed, "utf8");

  assert.throws(
    () => openLocalSqliteStore({
      databasePath: paths.databasePath,
      legacyJsonPath: paths.legacyJsonPath,
      initialState: { business: {}, items: [] }
    }),
    /not valid JSON/
  );
  assert.equal(fs.readFileSync(paths.legacyJsonPath, "utf8"), malformed);
});

test("refuses a database whose stored payload checksum does not match", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  store.close();

  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(paths.databasePath);
  db.prepare("UPDATE boh_local_state SET payload_json = ? WHERE id = 1").run("{\"business\":{}}");
  db.close();

  assert.throws(
    () => openLocalSqliteStore({
      databasePath: paths.databasePath,
      legacyJsonPath: paths.legacyJsonPath,
      initialState: { business: {}, items: [] }
    }),
    /integrity check failed/
  );
});
