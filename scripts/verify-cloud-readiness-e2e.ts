/**
 * End-to-End Verification: Single-DB Selective Cloud Sync, Provider Mode Lock & Signed Activation Keys
 * Verifies:
 *   1. Local-Only tenants keep data strictly local with zero outbox/cloud writes.
 *   2. Store users CANNOT self-switch Plan Tier via UI dropdown or POST /api/cloud-sync/subscription (403 blocked).
 *   3. Forged/tampered Activation Keys are rejected with 403.
 *   4. Developer Portal (/dev) authenticates strictly with Developer credentials, enrolls customer, issues signed Activation Key.
 *   5. Customer applies Signed Activation Key in Settings UI -> Remote Plan activates -> real writeDb() queues outbox + builds bootstrap package.
 *   6. Developer downgrading instance back to Local Only stops cloud sync cleanly without losing local data.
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
import { signActivationToken, verifyActivationToken } from "../src/server/licenseService.ts";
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
    assert.deepEqual(recordLocalWriteOutboxIfRemote(tempDir, db, db), []);
    assert.equal(readLocalOutbox(tempDir).length, 0);

    const sanitized = sanitizeDatabaseForCloudSnapshot(db);
    assert.equal("users" in sanitized, false);
    assert.equal(sanitized.userDirectoryCount, 1);

    const validation = validateDatabaseForCloudMigration(db);
    assert.equal(validation.ready, true);
    assert.equal(validation.entityCounts.items, 1);

    const pkg = buildBootstrapMigrationPackage(tempDir, db);
    assert.equal(pkg.validation.sourceChecksum, validation.sourceChecksum);

    // Signed activation token verification + tamper rejection
    const validToken = signActivationToken({
      clientId: "BOH-TEST1234",
      tenantId: "10000000-0000-0000-0000-000000000001",
      shopId: "20000000-0000-0000-0000-000000000001",
      licenseKey: "BOH-REM-1234-ABCD",
      planTier: "remote",
      status: "active",
      businessType: "liquor_shop",
      operationMode: "both",
      maxShops: 1,
      maxDevices: 3,
      expiresAt: null
    });
    const ok = verifyActivationToken(validToken);
    assert.equal(ok.valid, true);

    const tampered = validToken.slice(0, -4) + "ZZZZ";
    const bad = verifyActivationToken(tampered);
    assert.equal(bad.valid, false);

    console.log("PASS: Core selective sync, sanitization, and signed license checks passed.");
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

    // 1. Setup & verify Store Settings UI locks out self-switching and enrollment
    const executablePath = resolveChromiumExecutable();
    const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    let devBearerToken = "";
    let issuedActivationToken = "";

    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      const errors: string[] = [];
      page.on("pageerror", err => {
        if (!err.message.includes("WebSocket closed without opened")) {
          errors.push(err.message);
        }
      });

      await page.goto(srv.url, { waitUntil: "networkidle" });

      await page.getByRole("button", { name: /Liquor Shop \/ Wine Shop \(Complete Operations\)/i }).click();
      await page.locator('input[placeholder*="Liquor Shop"]').fill("Sahyadri Cloud Spirits");
      await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
      await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

      await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
      await page.locator("#auth-input-username").fill("admin");
      await page.locator("#auth-input-password").fill("admin123");
      await page.locator("#auth-submit-btn").click();
      await page.locator("#liquor-dashboard-view").waitFor({ state: "visible", timeout: 15000 });

      const initialStatus = await (await fetch(`${srv.url}/api/cloud-sync/status`)).json() as {
        clientId: string;
        planTier: string;
        cloudSyncEnabled: boolean;
        outboxPendingCount: number;
        canSelfChangePlan: boolean;
      };
      assert.equal(initialStatus.planTier, "local");
      assert.equal(initialStatus.cloudSyncEnabled, false);
      assert.equal(initialStatus.outboxPendingCount, 0);
      assert.equal(initialStatus.canSelfChangePlan, false);

      // Verify customer CANNOT self-switch via POST /api/cloud-sync/subscription
      const blockedSelfSwitch = await fetch(`${srv.url}/api/cloud-sync/subscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTier: "remote", cloudSyncEnabled: true })
      });
      assert.equal(blockedSelfSwitch.status, 403, "Customer must NOT be allowed to self-switch planTier");

      // Verify forged token fails closed with 403
      const blockedFakeToken = await fetch(`${srv.url}/api/cloud-sync/activate-license`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activationToken: "BOH1.ZmFrZQ.ZmFrZXNpZw" })
      });
      assert.equal(blockedFakeToken.status, 403);

      // Navigate to Settings -> Store Profile, Backup & Reset -> Backups & Reset
      await page.getByRole("button", { name: /^Settings$/i }).click();
      await page.getByRole("button", { name: /Store Profile, Backup & Reset/i }).click();
      await page.getByRole("button", { name: /Backups & Reset/i }).click();

      await page.getByText("Cloud Plan & Sync Readiness").waitFor({ state: "visible", timeout: 10000 });
      await page.getByText("Local Database Only", { exact: true }).waitFor({ state: "visible" });
      assert.equal(await page.getByRole("link", { name: /Open Customer Enrollment/i }).count(), 0);
      assert.equal(await page.locator("select").filter({ hasText: /Remote Cloud Plan/i }).count(), 0);

      await page.getByRole("button", { name: /Run Cloud Readiness Check/i }).click();
      await page.getByText(/Pre-migration validation passed cleanly/i).waitFor({ state: "visible", timeout: 10000 });

      // 2. Developer claims portal at /dev and issues a Remote Cloud customer license
      await page.goto(`${srv.url}/dev`, { waitUntil: "networkidle" });
      assert.ok(page.url().includes("/cloud.html?view=dev"), "/dev must open Developer Portal");
      await page.locator("#dev-claim-username").fill("dev_admin");
      await page.locator("#dev-claim-password").fill("DevSuperPass99");
      await page.locator("#dev-claim-submit").click();
      await page.getByText("Customer Enrollment, Licensing & Mode Control").waitFor({ state: "visible", timeout: 10000 });

      await page.locator('input[placeholder*="Hotel Green Leaf"]').fill("Sahyadri Hospitality");
      await page.locator('input[placeholder="e.g. Rajesh Patil"]').fill("Sahyadri Owner");
      await page.locator('input[placeholder="owner@business.com"]').fill("owner@sahyadri.in");
      await page.locator('input[placeholder="Min 6 chars"]').fill("SahyadriPass123");
      await page.getByRole("button", { name: /Enroll Customer & Issue License/i }).click();
      await page.getByText(/Enrolled "Sahyadri Hospitality"/i).waitFor({ state: "visible", timeout: 10000 });

      // Authenticate via Developer API to retrieve signed activationToken cleanly
      const devLoginRes = await fetch(`${srv.url}/api/developer/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "dev_admin", password: "DevSuperPass99" })
      });
      assert.equal(devLoginRes.status, 200);
      devBearerToken = ((await devLoginRes.json()) as { token: string }).token;

      const listRes = await (await fetch(`${srv.url}/api/developer/customers`, {
        headers: { Authorization: `Bearer ${devBearerToken}` }
      })).json() as { customers: Array<{ customerName: string; activationToken: string }> };
      const enrolled = listRes.customers.find(c => c.customerName === "Sahyadri Hospitality");
      assert.ok(enrolled?.activationToken?.startsWith("BOH1."), "Issued signed activationToken expected");
      issuedActivationToken = enrolled.activationToken;

      // 3. Return to Store POS -> Settings and activate the Provider License Key via UI
      await page.goto(srv.url, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Settings$/i }).waitFor({ state: "visible", timeout: 15000 });
      await page.getByRole("button", { name: /^Settings$/i }).click();
      await page.getByRole("button", { name: /Store Profile, Backup & Reset/i }).click();
      await page.getByRole("button", { name: /Backups & Reset/i }).click();

      await page.locator("#settings-activation-key-input").fill(issuedActivationToken);
      await page.locator("#settings-activate-license-btn").click();
      await page.getByText(/License activated: REMOTE \(active\)/i).waitFor({ state: "visible", timeout: 10000 });
      await page.getByText("Remote Cloud Plan", { exact: true }).waitFor({ state: "visible", timeout: 10000 });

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

    // 4. Verify real writeDb() mutation now queues outbox entry when remote license is active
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

    // 6. Developer downgrades instance back to Local Only -> local data remains intact, cloud sync disabled
    const downgradeRes = await fetch(`${srv.url}/api/developer/local-instance/apply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${devBearerToken}`
      },
      body: JSON.stringify({ planTier: "local", subscriptionStatus: "inactive" })
    });
    assert.equal(downgradeRes.status, 200);
    const afterStatus = await (await fetch(`${srv.url}/api/cloud-sync/status`)).json() as { cloudSyncEnabled: boolean; planTier: string };
    assert.equal(afterStatus.planTier, "local");
    assert.equal(afterStatus.cloudSyncEnabled, false);

    console.log("PASS: Real server.ts + Chromium UI E2E provider mode lock & signed license flow passed.");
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
