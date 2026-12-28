const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { _electron: electron } = require("playwright");

const resultsDir = path.join(process.cwd(), "test-results");
const logPath = path.join(resultsDir, "electron-smoke.log");
const screenshotPath = path.join(resultsDir, "electron-smoke-failure.png");
const logLines = [];
let electronApp;

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  logLines.push(line);
  process.stdout.write(line + "\n");
}

async function writeDiagnostics(page, failed) {
  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(logPath, logLines.join("\n") + "\n", "utf8");
  if (failed && page && !page.isClosed()) {
    try {
      await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 10000 });
    } catch (error) {
      log(`Could not capture failure screenshot: ${error.message}`);
      fs.writeFileSync(logPath, logLines.join("\n") + "\n", "utf8");
    }
  }
}

(async () => {
  let page;
  let failed = false;
  const pageErrors = [];
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), "boh-electron-sqlite-e2e-"));
  const dataDir = path.join(userDataPath, "data");
  const legacyJsonPath = path.join(dataDir, "db.json");
  const sqlitePath = path.join(dataDir, "billing-on-hand.sqlite");
  const legacyFixture = {
    business: { name: "SQLite Migration E2E Shop", businessType: "general", state: "Maharashtra" },
    items: [{ id: "migration-item-1", name: "Legacy JSON Item", stockQuantity: 23, salePrice: 125, purchasePrice: 60 }],
    parties: [{ id: "projection-party-1", name: "Projection Customer", type: "customer" }],
    invoices: [
      { id: "projection-sale-1", invoiceNumber: "SALE-1", type: "sale", totalAmount: 100, items: [] },
      { id: "projection-purchase-1", invoiceNumber: "PUR-1", type: "purchase", totalAmount: 50, items: [] }
    ],
    transactions: [{ id: "projection-expense-1", date: "2026-12-24", type: "expense", amount: 20 }],
    users: [
      { username: "admin", passwordHash: "admin123", name: "Owner", role: "owner" },
      { username: "cashier", passwordHash: "cash123", name: "Cashier", role: "cashier" },
      {
        username: "limited", passwordHash: "limited123", name: "Limited Cashier", role: "cashier",
        permissions: {
          dashboard: { view: true }, items: { view: true }, sales: { view: true },
          parties: { view: false }, purchases: { view: false }, transactions: { view: false },
          godowns: { view: false }, offers: { view: false }, quotations: { view: false },
          challans: { view: false }, tables: { view: false }, reports: { view: false },
          access_control: { view: false }, settings: { view: false },
          liquor_rate_cards: { view: false }, liquor_daily_closing: { view: false }
        }
      }
    ]
  };
  const legacyFixtureText = JSON.stringify(legacyFixture, null, 2);

  try {
    fs.mkdirSync(resultsDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(legacyJsonPath, legacyFixtureText, "utf8");
    log("Starting Billing On Hand Electron SQLite migration/recovery end-to-end test.");
    log(`Working directory: ${process.cwd()}`);
    log(`Isolated Electron user data: ${userDataPath}`);
    log(`Electron binary: ${require("electron")}`);

    electronApp = await electron.launch({
      executablePath: require("electron"),
      args: [process.cwd(), `--user-data-dir=${userDataPath}`],
      timeout: 120000,
      env: {
        ...process.env,
        ELECTRON_IS_AUTOMATED_TEST: "1",
        ELECTRON_DISABLE_SECURITY_WARNINGS: "true"
      }
    });

    // Capture Electron main-process output as well as renderer output so a
    // backend boot failure is diagnosable in CI instead of appearing as a
    // generic localhost connection timeout.
    const mainProcess = electronApp.process();
    mainProcess.stdout?.on("data", (chunk) => log(`Electron main stdout: ${chunk.toString().trim()}`));
    mainProcess.stderr?.on("data", (chunk) => log(`Electron main stderr: ${chunk.toString().trim()}`));

    electronApp.on("console", (message) => {
      log(`Renderer console [${message.type()}]: ${message.text()}`);
    });
    electronApp.on("window", (window) => {
      log(`Electron window opened: ${window.url()}`);
    });

    page = await electronApp.firstWindow();
    page.setDefaultTimeout(60000);
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
      log(`Renderer page error: ${error.message}`);
    });

    await page.waitForLoadState("domcontentloaded");
    await page.locator("#root").waitFor({ state: "attached" });
    await page.waitForFunction(() => {
      const root = document.querySelector("#root");
      return Boolean(root && root.childElementCount > 0);
    }, null, { timeout: 90000 });

    const appUrl = page.url();
    const title = await page.title();
    log(`Application URL: ${appUrl}`);
    log(`Application title: ${title || "(empty title)"}`);

    assert.match(appUrl, /^http:\/\/127\.0\.0\.1:\d+\//, "Electron window should load the local application server.");

    const healthStatus = await page.evaluate(async () => {
      const response = await fetch("/api/health");
      return response.status;
    });
    log(`Local Express health endpoint status: ${healthStatus}`);
    assert.equal(healthStatus, 200, "Local Express backend health endpoint must return HTTP 200.");

    // Complete the isolated first-run setup, then prove that private business
    // endpoints reject anonymous access before signing in through the UI.
    const blockedSetup = await page.evaluate(async () => {
      const response = await fetch("/api/install/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessType: "general", setupMode: "clean" })
      });
      return response.status;
    });
    assert.equal(blockedSetup, 409, "First-run setup must not replace an existing unconfigured store without owner authorization.");

    const setupResult = await page.evaluate(async () => {
      const response = await fetch("/api/install/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessType: "general", setupMode: "keep_existing" })
      });
      return { status: response.status, body: await response.json() };
    });
    assert.equal(setupResult.status, 200, "Isolated first-run setup must lock the test installation.");
    await page.reload();
    await page.waitForLoadState("domcontentloaded");
    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 60000 });

    const anonymousStatuses = await page.evaluate(async () => {
      const db = await fetch("/api/db", { cache: "no-store" });
      const backup = await fetch("/api/db/backup");
      const restore = await fetch("/api/db/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: {}, items: [], parties: [], invoices: [] })
      });
      const reset = await fetch("/api/db/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      return { db: db.status, backup: backup.status, restore: restore.status, reset: reset.status };
    });
    assert.deepEqual(anonymousStatuses, { db: 401, backup: 401, restore: 401, reset: 401 },
      "Anonymous callers must not read, export, restore or reset the local business database.");

    const anonymousRegistration = await page.evaluate(async () => {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "attacker", password: "attacker-pass", name: "Unapproved User" })
      });
      return response.status;
    });
    assert.equal(anonymousRegistration, 403, "Public registration must not create employee accounts after the owner exists.");

    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();
    await page.waitForFunction(async () => {
      const response = await fetch("/api/db", { cache: "no-store" });
      return response.status === 200;
    }, null, { timeout: 60000 });

    const migratedState = await page.evaluate(async () => {
      const response = await fetch("/api/db", { cache: "no-store" });
      if (!response.ok) throw new Error(`Database read failed with HTTP ${response.status}`);
      return response.json();
    });
    assert.equal(migratedState.business.name, "SQLite Migration E2E Shop");
    assert.equal(migratedState.items.find((item) => item.id === "migration-item-1")?.stockQuantity, 23);
    assert.equal(migratedState.users?.[0]?.passwordHash, "••••••••",
      "The owner full state API must never disclose stored password hashes.");
    assert.equal(migratedState.invoices.some((invoice) => invoice.type === "purchase"), true,
      "Owner bootstrap must retain purchase invoices.");

    // A valid employee session can use normal business APIs, but cannot perform
    // owner-only reset, export or restore operations.
    const cashierAuthorization = await page.evaluate(async () => {
      const login = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "cashier", password: "cash123" })
      });
      if (!login.ok) throw new Error("Cashier login failed.");
      const db = await fetch("/api/db", { cache: "no-store" });
      const reset = await fetch("/api/db/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const backup = await fetch("/api/db/backup");
      const restore = await fetch("/api/db/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: {}, items: [], parties: [], invoices: [] })
      });
      const loyaltyAdjustment = await fetch("/api/parties/test-party/loyalty-adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points: 1, reason: "test" })
      });
      const aiWrite = await fetch("/api/munimji/execute-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionType: "create_item", payload: {} })
      });
      const munimjiProcess = await fetch("/api/munimji/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "add a test item" })
      });
      const munimjiStatus = await fetch("/api/munimji/status");
      const munimjiKeyTest = await fetch("/api/munimji/test-keys", { method: "POST" });
      const aiSignature = await fetch("/api/ai/engine-signature");
      const aiQuota = await fetch("/api/ai/quota-status");
      const serverInfo = await fetch("/api/server-info");
      const cloudSyncStatus = await fetch("/api/cloud-sync/status");
      const cloudSyncOutbox = await fetch("/api/cloud-sync/outbox");
      const cloudBootstrapPackage = await fetch("/api/cloud-sync/bootstrap-package", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({})
      });
      const cloudSyncNow = await fetch("/api/cloud-sync/sync-now", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({})
      });
      const cloudActivateLicense = await fetch("/api/cloud-sync/activate-license", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({})
      });
      const developerStatus = await fetch("/api/enrollment/status");
      const developerClaim = await fetch("/api/enrollment/claim-admin", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "employee-claim", passcode: "employee-attempt" })
      });
      const developerUnlock = await fetch("/api/enrollment/unlock", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "developer", password: "wrong-password" })
      });
      return {
        db: db.status, reset: reset.status, backup: backup.status, restore: restore.status,
        loyaltyAdjustment: loyaltyAdjustment.status, aiWrite: aiWrite.status,
        munimjiProcess: munimjiProcess.status, munimjiStatus: munimjiStatus.status,
        munimjiKeyTest: munimjiKeyTest.status, aiSignature: aiSignature.status,
        aiQuota: aiQuota.status, serverInfo: serverInfo.status,
        cloudSyncStatus: cloudSyncStatus.status, cloudSyncOutbox: cloudSyncOutbox.status,
        cloudBootstrapPackage: cloudBootstrapPackage.status, cloudSyncNow: cloudSyncNow.status,
        cloudActivateLicense: cloudActivateLicense.status, developerStatus: developerStatus.status,
        developerClaim: developerClaim.status, developerUnlock: developerUnlock.status
      };
    });
    assert.deepEqual(cashierAuthorization, { db: 200, reset: 403, backup: 403, restore: 403, loyaltyAdjustment: 403, aiWrite: 403, munimjiProcess: 403, munimjiStatus: 403, munimjiKeyTest: 403, aiSignature: 403, aiQuota: 403, serverInfo: 403, cloudSyncStatus: 403, cloudSyncOutbox: 403, cloudBootstrapPackage: 403, cloudSyncNow: 403, cloudActivateLicense: 403, developerStatus: 403, developerClaim: 403, developerUnlock: 403 },
      "Employee sessions may access the local app but must not reset, export or restore store data.");

    const limitedBootstrap = await page.evaluate(async () => {
      const login = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "limited", password: "limited123" })
      });
      if (!login.ok) throw new Error("Limited cashier login failed.");
      const response = await fetch("/api/db", { cache: "no-store" });
      if (!response.ok) throw new Error(`Limited bootstrap failed with HTTP ${response.status}`);
      const state = await response.json();
      return {
        usersPresent: Object.prototype.hasOwnProperty.call(state, "users"),
        items: state.items.map((item) => item.id),
        parties: state.parties,
        invoiceTypes: state.invoices.map((invoice) => invoice.type),
        transactions: state.transactions,
        quotations: state.quotations,
        installStatusPresent: !!state.installStatus
      };
    });
    assert.deepEqual(limitedBootstrap, {
      usersPresent: false,
      items: ["migration-item-1"],
      parties: [],
      invoiceTypes: ["sale"],
      transactions: [],
      quotations: [],
      installStatusPresent: true
    }, "Employee bootstrap must include only modules granted by its view capabilities.");

    const ownerRelogin = await page.evaluate(async () => {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "admin123" })
      });
      return response.status;
    });
    assert.equal(ownerRelogin, 200, "Owner can restore the privileged session after employee authorization checks.");

    const backupName = fs.readdirSync(dataDir).find((name) => name.startsWith("db.json.pre-sqlite-") && name.endsWith(".bak"));
    assert.ok(backupName, "A pre-migration JSON backup must be created.");
    const backupPath = path.join(dataDir, backupName);
    assert.equal(fs.readFileSync(legacyJsonPath, "utf8"), legacyFixtureText, "The original JSON source must remain unchanged.");
    assert.equal(fs.readFileSync(backupPath, "utf8"), legacyFixtureText, "The pre-migration backup must match the source byte-for-byte.");

    const restorePayload = {
      business: { name: "SQLite Restored E2E Shop", businessType: "general", state: "Maharashtra" },
      items: [{ id: "restored-item-1", name: "Restored Item", stockQuantity: 41, salePrice: 250 }],
      parties: [],
      invoices: [],
      users: [{ username: "admin", passwordHash: "admin123", name: "Owner", role: "owner" }]
    };
    const restoreResult = await page.evaluate(async (payload) => {
      const response = await fetch("/api/db/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return { status: response.status, body: await response.json() };
    }, restorePayload);
    assert.equal(restoreResult.status, 200, "Existing JSON backup restore API must persist into SQLite.");
    assert.ok(restoreResult.body.safetyBackup?.fileName, "Uploaded restore must return its local pre-restore safety snapshot.");
    const restoredState = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(restoredState.business.name, "SQLite Restored E2E Shop");
    assert.equal(restoredState.items.find((item) => item.id === "restored-item-1")?.stockQuantity, 41);

    // Verify the exact safety snapshot returned by the upload-restore API. Other
    // automatic backups may already exist in this directory, so do not assume
    // that this restore must be the only JSON file present.
    const backupDirectory = path.join(dataDir, "backups");
    const uploadedRestoreSafetyName = restoreResult.body.safetyBackup.fileName;
    assert.equal(path.basename(uploadedRestoreSafetyName), uploadedRestoreSafetyName, "Safety snapshot name must not escape the app-data backup directory.");
    assert.match(uploadedRestoreSafetyName, /\.json$/i, "Safety snapshot must be a JSON backup.");
    const uploadedRestoreSafetyPath = path.join(backupDirectory, uploadedRestoreSafetyName);
    assert.ok(fs.existsSync(uploadedRestoreSafetyPath), "Uploaded restore safety snapshot must exist in the Electron app-data backup directory.");
    const uploadedRestoreSafety = JSON.parse(fs.readFileSync(uploadedRestoreSafetyPath, "utf8"));
    assert.equal(uploadedRestoreSafety.business.name, "SQLite Migration E2E Shop");
    assert.equal(uploadedRestoreSafety.items[0].stockQuantity, 23);

    const fileBackupName = "SQLite_File_Restore_E2E.json";
    const fileBackupPayload = {
      business: { name: "SQLite File Restore E2E Shop", businessType: "general", state: "Maharashtra" },
      items: [{ id: "file-restored-item-1", name: "File Restored Item", stockQuantity: 77, salePrice: 350 }],
      parties: [{ id: "file-restored-party-1", name: "File Restore Party", currentBalance: 15 }],
      invoices: [{ id: "file-restored-invoice-1", totalAmount: 350 }],
      users: [{ username: "admin", passwordHash: "admin123", name: "Owner", role: "owner" }]
    };
    fs.writeFileSync(path.join(backupDirectory, fileBackupName), JSON.stringify(fileBackupPayload, null, 2), { encoding: "utf8", mode: 0o600 });

    const downloadResult = await page.evaluate(async (name) => {
      const response = await fetch(`/api/backups/download/${encodeURIComponent(name)}`);
      return {
        status: response.status,
        cacheControl: response.headers.get("cache-control"),
        disposition: response.headers.get("content-disposition"),
        payload: response.ok ? await response.json() : null
      };
    }, fileBackupName);
    assert.equal(downloadResult.status, 200, "Electron backup download route must return the validated local snapshot.");
    assert.equal(downloadResult.cacheControl, "no-store", "Backup downloads must not be cached.");
    assert.match(downloadResult.disposition || "", /attachment/);
    assert.equal(downloadResult.payload.business.name, "SQLite File Restore E2E Shop");

    const fileRestoreResult = await page.evaluate(async (name) => {
      const response = await fetch(`/api/backups/restore/${encodeURIComponent(name)}`, { method: "POST" });
      return { status: response.status, body: await response.json() };
    }, fileBackupName);
    assert.equal(fileRestoreResult.status, 200, "Electron backup-file restore route must restore into SQLite.");
    assert.ok(fileRestoreResult.body.safetyBackup?.fileName, "Backup-file restore must return the pre-restore safety snapshot name.");
    const fileRestoreSafety = JSON.parse(fs.readFileSync(path.join(backupDirectory, fileRestoreResult.body.safetyBackup.fileName), "utf8"));
    assert.equal(fileRestoreSafety.business.name, "SQLite Restored E2E Shop");
    assert.equal(fileRestoreSafety.items[0].stockQuantity, 41);

    const fileRestoredState = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(fileRestoredState.business.name, "SQLite File Restore E2E Shop");
    assert.equal(fileRestoredState.items.find((item) => item.id === "file-restored-item-1")?.stockQuantity, 77);
    assert.equal(fileRestoredState.parties[0]?.currentBalance, 15);

    const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
    try {
      const integrity = sqlite.prepare("PRAGMA quick_check").all();
      assert.equal(integrity.length, 1, "SQLite quick_check must return exactly one result row.");
      assert.equal(String(integrity[0]?.quick_check), "ok", "SQLite quick_check must pass.");
      const row = sqlite.prepare("SELECT schema_version, payload_json, payload_sha256 FROM boh_local_state WHERE id = 1").get();
      assert.ok(row, "SQLite must contain its durable state row.");
      assert.equal(row.schema_version, 1);
      assert.equal(createHash("sha256").update(row.payload_json, "utf8").digest("hex"), row.payload_sha256);
      const migration = sqlite.prepare("SELECT migration_name FROM boh_local_migrations WHERE version = 1").get();
      assert.equal(migration?.migration_name, "json-state-envelope-to-sqlite");
      const storedPayload = JSON.parse(row.payload_json);
      assert.equal(storedPayload.business.name, "SQLite File Restore E2E Shop");
      assert.equal(storedPayload.items[0].stockQuantity, 77);
    } finally {
      sqlite.close();
    }

    assert.deepEqual(pageErrors, [], "Renderer must not emit uncaught page errors.");
    log("PASS: JSON upload restore, app-data backup download/file restore, pre-restore safety snapshots, SQLite integrity and persistence verified.");

    await electronApp.close();
    electronApp = null;
    log("Closed Electron before restart durability check.");

    electronApp = await electron.launch({
      executablePath: require("electron"),
      args: [process.cwd(), `--user-data-dir=${userDataPath}`],
      timeout: 120000,
      env: {
        ...process.env,
        ELECTRON_IS_AUTOMATED_TEST: "1",
        ELECTRON_DISABLE_SECURITY_WARNINGS: "true"
      }
    });
    page = await electronApp.firstWindow();
    page.setDefaultTimeout(60000);
    await page.waitForLoadState("domcontentloaded");
    await page.locator("#root").waitFor({ state: "attached" });
    await page.waitForFunction(() => {
      const root = document.querySelector("#root");
      return Boolean(root && root.childElementCount > 0);
    }, null, { timeout: 90000 });
    const restartHealth = await page.evaluate(async () => (await fetch("/api/health")).status);
    assert.equal(restartHealth, 200);
    const afterRestart = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(afterRestart.business.name, "SQLite File Restore E2E Shop");
    assert.equal(afterRestart.items.find((item) => item.id === "file-restored-item-1")?.stockQuantity, 77);
    assert.equal(afterRestart.parties[0]?.currentBalance, 15);
    assert.equal(fs.readFileSync(legacyJsonPath, "utf8"), legacyFixtureText, "SQLite writes must not rewrite the legacy JSON source.");
    assert.equal(fs.readFileSync(backupPath, "utf8"), legacyFixtureText, "The migration backup must remain unchanged after restore and restart.");
    assert.ok(fs.existsSync(path.join(dataDir, "backups", fileRestoreResult.body.safetyBackup.fileName)), "The restore safety snapshot must remain available after restart.");
    log("PASS: backup-file restore and its recovery snapshot survived a full Electron shutdown/restart without mutating legacy JSON.");
  } catch (error) {
    failed = true;
    log(`FAIL: ${error && error.stack ? error.stack : String(error)}`);
    throw error;
  } finally {
    await writeDiagnostics(page, failed);
    if (electronApp) {
      try {
        await electronApp.close();
        log("Electron application closed.");
      } catch (closeError) {
        log(`Electron close warning: ${closeError.message}`);
      }
    }
    fs.writeFileSync(logPath, logLines.join("\n") + "\n", "utf8");
    try {
      fs.rmSync(userDataPath, { recursive: true, force: true });
    } catch (cleanupError) {
      log(`Temporary Electron user-data cleanup warning: ${cleanupError.message}`);
    }
  }
})().catch((error) => {
  process.stderr.write(`Electron smoke test failed: ${error.message}\n`);
  process.exitCode = 1;
});
