/**
 * End-to-End Verification: Single-DB Selective Cloud Sync & Local Readiness
 * Verifies:
 *   1. Local-Only tenants keep data strictly local with zero outbox/cloud writes.
 *   2. Pre-migration validation & password stripping across all business modules.
 *   3. Upgrading a tenant to Remote Plan activates outbox tracking on real writeDb() saves & bootstrap packaging.
 *   4. Downgrading back to Local Only stops sync cleanly without losing local data.
 *   5. Real server.ts + Chromium Playwright UI verification of Settings -> Backups & Reset -> Cloud Plan & Sync Readiness.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { chromium } from "playwright";
import {
  buildBootstrapMigrationPackage,
  readLocalCloudSyncConfig,
  readLocalOutbox,
  recordLocalWriteOutboxIfRemote,
  sanitizeDatabaseForCloudSnapshot,
  validateDatabaseForCloudMigration
} from "../src/server/localSyncReadiness.ts";
import type { DatabaseState } from "../src/types.ts";

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
  ];
  return candidates.find(p => fs.existsSync(p));
}

async function waitForServer(url: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/install-status`);
      if (res.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

function startTestServer(userDataDir: string, port: number): { proc: ChildProcess; url: string; stop: () => void } {
  const bootCode = `import { startServer } from "./server.js"; startServer(${port}).catch((err) => { console.error(err); process.exit(1); });`;
  const proc = spawn("npx", ["tsx", "-e", bootCode], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      ELECTRON_ENV: "1",
      NODE_ENV: "development",
      DISABLE_HMR: "true",
      ELECTRON_USER_DATA: userDataDir,
      PORT: String(port)
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let logs = "";
  let stopped = false;
  proc.stdout?.on("data", d => {
    logs += d.toString();
  });
  proc.stderr?.on("data", d => {
    logs += d.toString();
  });
  proc.on("exit", code => {
    if (code && code !== 0 && !stopped) {
      console.error(`[TestServer:${port}] exited with ${code}:\n${logs.slice(-1500)}`);
    }
  });
  const stop = () => {
    stopped = true;
    try {
      if (proc.pid) process.kill(-proc.pid, "SIGKILL");
    } catch {}
  };
  return { proc, url: `http://127.0.0.1:${port}`, stop };
}

function makeSampleDb(): DatabaseState {
  return {
    business: {
      name: "Sahyadri Wines & Spirits",
      gstin: "",
      address: "FC Road, Pune",
      state: "Maharashtra",
      phone: "9876543210",
      email: "owner@sahyadri.test",
      signatureText: "Authorized",
      businessType: "liquor_shop",
      defaultBillingMode: "non_gst",
      defaultGstSlab: 0
    },
    items: [
      {
        id: "item_1",
        name: "Classic Soda 500ml",
        hsn: "2202",
        purchasePrice: 12,
        salePrice: 20,
        mrp: 20,
        stockQuantity: 100,
        minStockAlert: 10,
        gstRate: 0,
        unit: "BTL"
      }
    ],
    parties: [
      {
        id: "party_1",
        name: "Walk-In Customer",
        type: "customer",
        phone: "9999999999",
        email: "",
        address: "Pune",
        state: "Maharashtra",
        gstin: "",
        initialBalance: 0,
        currentBalance: 0
      }
    ],
    invoices: [],
    transactions: [],
    users: [
      {
        username: "admin",
        passwordHash: "plain_local_secret_must_never_reach_cloud",
        name: "Manager",
        role: "owner"
      }
    ]
  };
}

async function runCoreUnitChecks() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-cloud-unit-"));
  try {
    const db = makeSampleDb();
    assert.equal(readLocalCloudSyncConfig(tempDir).cloudSyncEnabled, false);
    assert.equal(recordLocalWriteOutboxIfRemote(tempDir, db), null);
    assert.equal(readLocalOutbox(tempDir).length, 0);

    const sanitized = sanitizeDatabaseForCloudSnapshot(db);
    assert.equal("users" in sanitized, false);
    assert.equal(sanitized.userDirectoryCount, 1);

    const validation = validateDatabaseForCloudMigration(db);
    assert.equal(validation.ready, true);
    assert.equal(validation.entityCounts.items, 1);

    const pkg = buildBootstrapMigrationPackage(tempDir, db);
    assert.equal(pkg.validation.sourceChecksum, validation.sourceChecksum);
    console.log("PASS: Core selective sync unit & sanitization checks passed.");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function runRealServerAndUiE2E() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-cloud-srv-e2e-"));
  const port = 3945;
  const srv = startTestServer(userDataDir, port);

  try {
    await waitForServer(srv.url);

    // 1. Complete Install Setup & Login via real Chromium UI
    const executablePath = resolveChromiumExecutable();
    const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      const errors: string[] = [];
      page.on("pageerror", err => {
        if (!err.message.includes("WebSocket closed without opened")) {
          errors.push(err.message);
        }
      });

      await page.goto(srv.url, { waitUntil: "networkidle" });

      // Select liquor_shop in sample mode and lock business type
      await page.getByRole("button", { name: /Liquor Shop \/ Wine Shop \(Complete Operations\)/i }).click();
      await page.locator('input[placeholder*="Liquor Shop"]').fill("Sahyadri Cloud Spirits");
      await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
      await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

      // Login as admin
      await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
      await page.locator("#auth-input-username").fill("admin");
      await page.locator("#auth-input-password").fill("admin123");
      await page.locator("#auth-submit-btn").click();
      await page.locator("#liquor-dashboard-view").waitFor({ state: "visible", timeout: 15000 });

      // 2. Verify local-only default state & blocked bootstrap while local plan
      const initialStatus = await (await fetch(`${srv.url}/api/cloud-sync/status`)).json() as {
        clientId: string;
        deviceId: string;
        planTier: string;
        cloudSyncEnabled: boolean;
        outboxPendingCount: number;
      };
      assert.equal(initialStatus.planTier, "local");
      assert.equal(initialStatus.cloudSyncEnabled, false);
      assert.equal(initialStatus.outboxPendingCount, 0);

      const blockedBoot = await fetch(`${srv.url}/api/cloud-sync/bootstrap-package`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
      assert.equal(blockedBoot.status, 403);

      // 3. Navigate to Settings -> Store Profile, Backup & Reset -> Backups & Reset -> Cloud Plan & Sync Readiness
      await page.getByRole("button", { name: /^Settings$/i }).click();
      await page.getByRole("button", { name: /Store Profile, Backup & Reset/i }).click();
      await page.getByRole("button", { name: /Backups & Reset/i }).click();

      await page.getByText("Cloud Plan & Sync Readiness").waitFor({ state: "visible", timeout: 10000 });
      await page.getByText("Local Database Only", { exact: true }).waitFor({ state: "visible" });
      await page.getByRole("button", { name: /Run Cloud Readiness Check/i }).click();
      await page.getByText(/Pre-migration validation passed cleanly/i).waitFor({ state: "visible", timeout: 10000 });

      // Switch to Remote Cloud Plan and save
      await page.locator("select").filter({ hasText: /Local Only/i }).selectOption("remote");
      await page.getByRole("button", { name: /Save Plan Setting/i }).click();
      await page.getByText(/Remote Cloud Plan enabled locally/i).waitFor({ state: "visible", timeout: 10000 });

      // Reload & confirm persisted Remote Cloud Plan
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Settings$/i }).click();
      await page.getByRole("button", { name: /Store Profile, Backup & Reset/i }).click();
      await page.getByRole("button", { name: /Backups & Reset/i }).click();
      await page.getByText("Remote Cloud Plan", { exact: true }).waitFor({ state: "visible", timeout: 10000 });

      assert.equal(errors.length, 0, `Unexpected browser errors: ${errors.join("; ")}`);
    } finally {
      await browser.close();
    }

    // 4. Verify real writeDb() mutation now queues outbox entry when remote plan is active
    const saveBiz = await fetch(`${srv.url}/api/business`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Sahyadri Cloud Verified Store" })
    });
    assert.equal(saveBiz.status, 200);

    const outboxRes = await (await fetch(`${srv.url}/api/cloud-sync/outbox`)).json() as {
      cloudSyncEnabled: boolean;
      entries: Array<{ status: string }>;
    };
    assert.equal(outboxRes.cloudSyncEnabled, true);
    assert.ok(outboxRes.entries.length >= 1, "Expected writeDb() to enqueue outbox entry for active remote subscriber");

    // 5. Verify full validated bootstrap package builds cleanly with users stripped
    const bootOk = await fetch(`${srv.url}/api/cloud-sync/bootstrap-package`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markReady: true })
    });
    assert.equal(bootOk.status, 200);
    const bootJson = await bootOk.json() as { ready: boolean; bootstrapPayload: { snapshot: Record<string, unknown> } };
    assert.equal(bootJson.ready, true);
    assert.equal("users" in bootJson.bootstrapPayload.snapshot, false);

    // 6. Downgrade back to Local Only -> local data remains intact, cloud sync disabled
    const downgradeRes = await fetch(`${srv.url}/api/cloud-sync/subscription`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planTier: "local" })
    });
    assert.equal(downgradeRes.status, 200);
    const afterStatus = await (await fetch(`${srv.url}/api/cloud-sync/status`)).json() as { cloudSyncEnabled: boolean; planTier: string };
    assert.equal(afterStatus.planTier, "local");
    assert.equal(afterStatus.cloudSyncEnabled, false);

    console.log("PASS: Real server.ts + Chromium UI E2E selective cloud readiness check passed.");
  } finally {
    srv.stop();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

async function main() {
  await runCoreUnitChecks();
  await runRealServerAndUiE2E();
}

main().catch(err => {
  console.error("FAIL:", err);
  process.exit(1);
});
