import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { openLocalSqliteStore } from "./localSqliteStore.js";
import { BUSINESS_TYPES } from "../types.js";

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


test("refuses a write when the durable state row is missing", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  const db = new DatabaseSync(paths.databasePath);
  db.prepare("DELETE FROM boh_local_state WHERE id = 1").run();
  db.close();

  try {
    assert.throws(
      () => store.write({ business: { name: "Must not report success" }, items: [] }),
      /state row is missing/
    );
  } finally {
    store.close();
  }
});

test("refuses a database created by a newer schema version", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  store.close();

  const db = new DatabaseSync(paths.databasePath);
  db.prepare("UPDATE boh_local_state SET schema_version = 999 WHERE id = 1").run();
  db.close();

  assert.throws(
    () => openLocalSqliteStore({
      databasePath: paths.databasePath,
      legacyJsonPath: paths.legacyJsonPath,
      initialState: { business: {}, items: [] }
    }),
    /newer application version/
  );
});


test("refuses to expose SQLite state when its migration history is missing", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  store.close();

  const db = new DatabaseSync(paths.databasePath);
  db.prepare("DELETE FROM boh_local_migrations WHERE version = 1").run();
  db.close();

  assert.throws(
    () => openLocalSqliteStore({
      databasePath: paths.databasePath,
      legacyJsonPath: paths.legacyJsonPath,
      initialState: { business: {}, items: [] }
    }),
    /migration history is missing or inconsistent/
  );
});

test("rolls back a failed SQLite write and preserves the last committed state", () => {
  const paths = fixture();
  const initialState = { business: { name: "Committed Shop" }, items: [{ id: "safe" }] };
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState
  });
  const db = new DatabaseSync(paths.databasePath);
  db.exec(`
    CREATE TRIGGER reject_local_state_update
    BEFORE UPDATE ON boh_local_state
    BEGIN
      SELECT RAISE(ABORT, "simulated disk write failure");
    END;
  `);

  try {
    assert.throws(
      () => store.write({ business: { name: "Uncommitted Shop" }, items: [] }),
      /simulated disk write failure/
    );
    assert.deepEqual(store.read(), initialState);
  } finally {
    db.close();
    store.close();
  }
});

test("rejects a non-object write without changing the committed state", () => {
  const paths = fixture();
  const initialState = { business: { name: "Committed Shop" }, items: [] };
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState
  });

  try {
    assert.throws(
      () => store.write([] as unknown as typeof initialState),
      /must be a JSON object/
    );
    assert.deepEqual(store.read(), initialState);
  } finally {
    store.close();
  }
});


test("read revalidates schema version and migration history before exposing state", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: { name: "Protected" }, items: [] }
  });
  const db = new DatabaseSync(paths.databasePath);
  try {
    db.prepare("UPDATE boh_local_state SET schema_version = 0 WHERE id = 1").run();
    assert.throws(() => store.read(), /unsupported schema version/);
    db.prepare("UPDATE boh_local_state SET schema_version = 1 WHERE id = 1").run();
    db.prepare("DELETE FROM boh_local_migrations WHERE version = 1").run();
    assert.throws(() => store.read(), /migration history is missing or inconsistent/);
  } finally {
    db.close();
    store.close();
  }
});

test("read rejects a checksum mismatch introduced after the database was opened", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: { name: "Protected" }, items: [] }
  });
  const db = new DatabaseSync(paths.databasePath);
  try {
    db.prepare("UPDATE boh_local_state SET payload_json = ? WHERE id = 1").run(
      JSON.stringify({ business: { name: "Tampered" }, items: [] })
    );
    assert.throws(() => store.read(), /integrity check failed/);
  } finally {
    db.close();
    store.close();
  }
});

test("stores checksummed local metadata durably across SQLite restarts", () => {
  const paths = fixture();
  const first = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  first.writeMetadata("test-metadata", { enabled: true, count: 3 });
  assert.deepEqual(first.readMetadata("test-metadata"), { enabled: true, count: 3 });
  first.close();

  const second = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  try {
    assert.deepEqual(second.readMetadata("test-metadata"), { enabled: true, count: 3 });
    assert.equal(second.readMetadata("missing"), null);
    assert.throws(() => second.readMetadata("x".repeat(129)), /key is invalid/);
  } finally {
    second.close();
    fs.rmSync(paths.dir, { recursive: true, force: true });
  }
});

test("refuses tampered SQLite metadata without returning altered values", () => {
  const paths = fixture();
  const store = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [] }
  });
  store.writeMetadata("security", { revoked: true });
  const db = new DatabaseSync(paths.databasePath);
  db.prepare("UPDATE boh_local_metadata SET payload_json = ? WHERE metadata_key = ?")
    .run(JSON.stringify({ revoked: false }), "security");
  db.close();
  try {
    assert.throws(() => store.readMetadata("security"), /metadata integrity check failed/);
  } finally {
    store.close();
    fs.rmSync(paths.dir, { recursive: true, force: true });
  }
});


test("round-trips every currently supported business mode through JSON-to-SQLite migration and restart", () => {
  // Derive the acceptance matrix from the application's actual mode registry so
  // newly added modes cannot silently escape the SQLite compatibility gate.
  for (const mode of BUSINESS_TYPES) {
    const paths = fixture();
    const state = {
      business: { name: `SQLite ${mode.id} Acceptance`, businessType: mode.id, state: "Maharashtra" },
      items: [{ id: `${mode.id}-item`, name: "Mode item", stockQuantity: 19, salePrice: 125 }],
      parties: [{ id: `${mode.id}-party`, name: "Mode party", currentBalance: 45 }],
      invoices: [{ id: `${mode.id}-invoice`, totalAmount: 250, status: "paid" }],
      transactions: [{ id: `${mode.id}-transaction`, amount: 25 }],
      quotations: [{ id: `${mode.id}-quotation`, totalAmount: 300 }],
      challans: [{ id: `${mode.id}-challan`, status: "delivered" }],
      offers: [{ id: `${mode.id}-offer`, enabled: true }],
      tables: mode.id === "restaurant" ? [{ id: "table-1", tableNumber: "1", status: "available" }] : [],
      serviceJobs: mode.id === "service_center" ? [{ id: "job-1", status: "received", lines: [] }] : [],
      liquorShop: ["liquor_shop", "wine_shop"].includes(mode.id)
        ? { products: [{ id: "bottle-1", stockBottles: 12 }], stockMovements: [], dailyClosings: [] }
        : undefined
    };
    const original = JSON.stringify(state, null, 2);
    fs.writeFileSync(paths.legacyJsonPath, original, "utf8");

    const first = openLocalSqliteStore({
      databasePath: paths.databasePath,
      legacyJsonPath: paths.legacyJsonPath,
      initialState: { business: {}, items: [], parties: [], invoices: [], transactions: [] }
    });
    try {
      assert.equal(first.migration.migratedFromJson, true, `${mode.id}: JSON import should run exactly once`);
      assert.deepEqual(first.read(), state, `${mode.id}: migrated state must be byte-shape equivalent`);
      first.write({ ...first.read(), acceptanceMarker: "saved-before-restart" });
    } finally {
      first.close();
    }

    const reopened = openLocalSqliteStore({
      databasePath: paths.databasePath,
      legacyJsonPath: paths.legacyJsonPath,
      initialState: { business: {}, items: [], parties: [], invoices: [], transactions: [] }
    });
    try {
      const persisted = reopened.read() as typeof state & { acceptanceMarker: string };
      assert.equal(persisted.business.businessType, mode.id);
      assert.equal(persisted.items[0].stockQuantity, 19);
      assert.equal(persisted.parties[0].currentBalance, 45);
      assert.equal(persisted.invoices[0].totalAmount, 250);
      assert.equal(persisted.acceptanceMarker, "saved-before-restart");
      assert.equal(fs.readFileSync(paths.legacyJsonPath, "utf8"), original,
        `${mode.id}: original JSON source must remain untouched`);
    } finally {
      reopened.close();
      fs.rmSync(paths.dir, { recursive: true, force: true });
    }
  }
});

test("preserves local data across simulated app upgrade and rollback; installer must retain app data", () => {
  const paths = fixture();
  const beforeUpgrade = {
    business: { name: "Upgrade Acceptance", businessType: "kirana" },
    items: [{ id: "upgrade-item", stockQuantity: 8 }],
    parties: [{ id: "upgrade-party", currentBalance: 50 }],
    invoices: [{ id: "upgrade-invoice", totalAmount: 500 }],
    transactions: []
  };
  const firstInstall = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: beforeUpgrade
  });
  firstInstall.write({
    ...beforeUpgrade,
    items: [{ id: "upgrade-item", stockQuantity: 6 }],
    upgradeMarker: "written-by-newer-app"
  });
  firstInstall.close();

  // A newer app opens the same user-data path without resetting the DB. A
  // rollback to the prior app build must likewise retain the committed state.
  const upgradedApp = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: { business: {}, items: [], parties: [], invoices: [], transactions: [] }
  });
  assert.equal((upgradedApp.read() as { upgradeMarker: string }).upgradeMarker, "written-by-newer-app");
  upgradedApp.close();

  const rolledBackApp = openLocalSqliteStore({
    databasePath: paths.databasePath,
    legacyJsonPath: paths.legacyJsonPath,
    initialState: beforeUpgrade
  });
  try {
    const recovered = rolledBackApp.read() as typeof beforeUpgrade & { upgradeMarker: string };
    assert.equal(recovered.items[0].stockQuantity, 6);
    assert.equal(recovered.upgradeMarker, "written-by-newer-app");
  } finally {
    rolledBackApp.close();
    fs.rmSync(paths.dir, { recursive: true, force: true });
  }

  const packageJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"));
  const installerHooks = fs.readFileSync(path.resolve(process.cwd(), "scripts/installer.nsh"), "utf8");
  assert.equal(packageJson.build?.nsis?.deleteAppDataOnUninstall, false,
    "NSIS must not remove customer app data during uninstall/upgrade");
  assert.match(installerHooks, /!macro customUnInstall[\s\S]*?\$\{ifNot\} \$\{isUpdated\}/,
    "custom uninstaller must distinguish an update from a true uninstall");
  assert.match(installerHooks, /Delete "\$APPDATA\\\$\{APP_FILENAME\}\\data\\install-lock\.json"/,
    "custom uninstaller may remove the install lock, not the customer database");
});
