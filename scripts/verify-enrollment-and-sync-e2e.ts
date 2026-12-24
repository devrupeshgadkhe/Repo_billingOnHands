/**
 * End-to-End Verification:
 *   - Custom Owner Login Setup & Password Masking
 *   - Strictly Developer-Only Super-Admin Portal (/dev and /enroll)
 *   - Store Owner Blocked From Unlocking Developer Portal
 *   - Customer Enrollment + Mode Switch + Signed Activation Key
 *   - Live Cloud Sync Push & Authoritative Entitlement Downgrade Pull
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import express from "express";
import { chromium } from "playwright";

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
      const res = await fetch(`${url}/api/health`);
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
  const stop = () => {
    try {
      if (proc.pid) process.kill(-proc.pid, "SIGKILL");
    } catch {}
  };
  return { proc, url: `http://127.0.0.1:${port}`, stop };
}

function startMockCloudApiServer(port: number): Promise<{
  url: string;
  entitlement: { planTier: "local" | "remote" | "remote_enterprise"; subscriptionStatus: "active" | "cancelled" | "suspended"; eligibleForCloudSync: boolean };
  received: { bootstrapCount: number; pushMutations: number; pullRequests: number; csrfRequests: number };
  close: () => Promise<void>;
}> {
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  const received = { bootstrapCount: 0, pushMutations: 0, pullRequests: 0, csrfRequests: 0 };
  const entitlement = {
    planTier: "remote" as "local" | "remote" | "remote_enterprise",
    subscriptionStatus: "active" as "active" | "cancelled" | "suspended",
    eligibleForCloudSync: true
  };

  app.get("/health/ready", (_req, res) => {
    res.json({ status: "ready", database: "connected" });
  });
  app.get("/api/auth/csrf", (_req, res) => {
    received.csrfRequests++;
    res.setHeader("Set-Cookie", "__Host-boh_csrf=mock_csrf_token_1234567890123456789012345678901; Path=/");
    res.json({ csrfToken: "mock_csrf_token_1234567890123456789012345678901" });
  });
  app.post("/api/auth/login", (_req, res) => {
    res.setHeader("Set-Cookie", "__Host-boh_session=mock_sess_token_123456789012345678901234567890; Path=/");
    res.json({ authenticated: true, csrfToken: "mock_csrf_token_1234567890123456789012345678901" });
  });
  app.get("/api/v2/tenants/:tenantId/shops/:shopId/sync/status", (req, res) => {
    res.json({
      tenantId: req.params.tenantId,
      shopId: req.params.shopId,
      planTier: entitlement.planTier,
      cloudSyncEnabled: entitlement.eligibleForCloudSync,
      subscriptionStatus: entitlement.subscriptionStatus,
      eligibleForCloudSync: entitlement.eligibleForCloudSync,
      expiresAt: null
    });
  });
  app.post("/api/v2/tenants/:tenantId/shops/:shopId/sync/devices/register", (_req, res) => {
    res.status(200).json({ registered: true });
  });
  app.post("/api/v2/tenants/:tenantId/shops/:shopId/sync/bootstrap", (_req, res) => {
    received.bootstrapCount++;
    res.status(200).json({ status: "completed", syncSeq: 1 });
  });
  app.post("/api/v2/tenants/:tenantId/shops/:shopId/sync/push", (req, res) => {
    const mutations = Array.isArray(req.body?.mutations) ? req.body.mutations : [];
    received.pushMutations += mutations.length;
    res.status(200).json({
      results: mutations.map((m: { mutationId: string }, idx: number) => ({
        mutationId: m.mutationId,
        status: "applied",
        syncSeq: 2 + idx,
        errorCode: null,
        version: 1
      }))
    });
  });

  app.get("/api/v2/tenants/:tenantId/shops/:shopId/sync/pull", (req, res) => {
    received.pullRequests++;
    const afterSeq = Number(req.query.afterSeq || 0);
    const change = {
      syncSeq: 3,
      mutationId: "remote-device-mutation-0003",
      deviceId: "DEV-REMOTE-2",
      entityType: "item",
      entityId: "remote-item-3",
      operation: "upsert",
      version: 1,
      payload: { id: "remote-item-3", name: "Remote staged item" },
      occurredAt: "2026-12-24T10:00:00.000Z"
    };
    const changes = afterSeq < 3 ? [change] : [];
    res.json({
      tenantId: req.params.tenantId,
      shopId: req.params.shopId,
      afterSeq,
      latestSeq: changes.length ? 3 : afterSeq,
      hasMore: false,
      changes
    });
  });

  return new Promise((resolve) => {
    const server: http.Server = app.listen(port, "127.0.0.1", () => {
      resolve({
        url: `http://127.0.0.1:${port}`,
        entitlement,
        received,
        close: () => new Promise<void>(done => server.close(() => done()))
      });
    });
  });
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-enroll-sync-e2e-"));
  const srv = startTestServer(userDataDir, 3955);
  const mockCloud = await startMockCloudApiServer(3956);

  try {
    await waitForServer(srv.url);

    // 1. Verify /api/enrollment/customers & /api/developer/local-instance reject unauthenticated callers
    const unauthEnroll = await fetch(`${srv.url}/api/enrollment/customers`);
    assert.equal(unauthEnroll.status, 401, "Enrollment customers endpoint must fail closed with 401");
    const unauthInstance = await fetch(`${srv.url}/api/developer/local-instance`);
    assert.equal(unauthInstance.status, 401, "Developer instance control must fail closed with 401");

    const executablePath = resolveChromiumExecutable();
    const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    let enrolledTenantId = "";
    let enrolledShopId = "";
    let activationToken = "";
    let ownerSessionHeaders: Record<string, string> = {};

    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      const errors: string[] = [];
      page.on("pageerror", err => {
        if (!err.message.includes("WebSocket closed without opened")) {
          errors.push(err.message);
        }
      });

      // 2. Custom Owner Credentials during First-Time Install Setup (defaults to Local Only)
      await page.goto(srv.url, { waitUntil: "networkidle" });
      await page.locator("#setup-activation-token").waitFor({ state: "visible", timeout: 10000 });
      await page.getByRole("button", { name: /Restaurant/i }).first().click();
      await page.locator('input[placeholder*="Restaurant"]').fill("Spice Route Kitchen");
      await page.locator("#setup-owner-name").fill("Rupesh Gadkhe");
      await page.locator("#setup-owner-username").fill("rupesh_owner");
      await page.locator("#setup-owner-password").fill("StrongPass99");
      await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
      await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

      await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
      await page.locator("#auth-input-username").fill("admin");
      await page.locator("#auth-input-password").fill("admin123");
      await page.locator("#auth-submit-btn").click();
      await page.locator("#auth-error-alert").waitFor({ state: "visible", timeout: 5000 });

      await page.locator("#auth-input-username").fill("rupesh_owner");
      await page.locator("#auth-input-password").fill("StrongPass99");
      await page.locator("#auth-submit-btn").click();
      await page.getByRole("button", { name: /^Settings$/i }).waitFor({ state: "visible", timeout: 15000 });

      // Store owner token must NEVER unlock Developer Portal
      const storeSession = await page.evaluate(() => localStorage.getItem("billingonhand_session"));
      const parsedSession = JSON.parse(storeSession || "{}") as { token?: string };
      ownerSessionHeaders = { Authorization: `Bearer ${parsedSession.token || ""}` };
      if (!parsedSession.token) throw new Error("The local owner session token was not persisted after login.");
      await page.context().addCookies([{
        name: "boh_local_session",
        value: parsedSession.token,
        url: srv.url,
        httpOnly: true,
        sameSite: "Strict"
      }]);
      const ownerBypassTry = await fetch(`${srv.url}/api/developer/customers`, {
        headers: { Authorization: `Bearer ${parsedSession.token || ""}` }
      });
      assert.equal(ownerBypassTry.status, 401, "Store Owner session token must be rejected by Developer API");

      // Public Cloud Login page must NOT show Customer Enrollment link
      await page.goto(`${srv.url}/cloud.html`, { waitUntil: "networkidle" });
      assert.equal(await page.getByRole("button", { name: /Open Customer Enrollment/i }).count(), 0);

      // 3. Developer Portal at /dev (strictly Developer login, no Store Owner Login tab)
      await page.goto(`${srv.url}/dev`, { waitUntil: "domcontentloaded" });
      assert.ok(page.url().includes("/cloud.html?view=dev"), "/dev should redirect to /cloud.html?view=dev");
      try {
        await page.getByText("Developer Portal & Mode Control").waitFor({ state: "visible", timeout: 10000 });
      } catch {
        const pageText = (await page.locator("body").innerText()).slice(-1600);
        throw new Error(`Developer Portal did not render. url=${page.url()}; page=${pageText}; browserErrors=${errors.join("; ")}`);
      }
      assert.equal(await page.getByRole("button", { name: /Store Owner Login/i }).count(), 0);

      // Claim first-run Developer Super-Admin credentials
      await page.locator("#dev-claim-username").fill("super_dev");
      await page.locator("#dev-claim-password").fill("EnrollSecret77");
      await page.locator("#dev-claim-submit").click();
      const claimedPortalHeading = page.getByText("Customer Enrollment, Licensing & Mode Control");
      try {
        await claimedPortalHeading.waitFor({ state: "visible", timeout: 10000 });
      } catch {
        const pageText = (await page.locator("body").innerText()).slice(-1600);
        const enrollmentStatus = await (await fetch(`${srv.url}/api/enrollment/status`)).json().catch(() => ({}));
        throw new Error(`Developer claim did not unlock the portal. status=${JSON.stringify(enrollmentStatus)}; page=${pageText}`);
      }

      // Verify store owner password fails against Developer /unlock
      const ownerLoginToDev = await fetch(`${srv.url}/api/developer/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
        body: JSON.stringify({ username: "rupesh_owner", password: "StrongPass99" })
      });
      assert.equal(ownerLoginToDev.status, 401, "Store Owner credentials must NOT unlock Developer Portal");

      // Enroll a new business customer via Developer UI
      await page.locator('input[placeholder*="Hotel Green Leaf"]').fill("Deccan Spice Hospitality");
      await page.locator('input[placeholder="e.g. Rajesh Patil"]').fill("Rajesh Patil");
      await page.locator('input[placeholder="e.g. rajesh.patil"]').fill("rajesh.patil");
      await page.locator('input[placeholder="Minimum 12 characters"]').fill("DeccanPass123");
      await page.getByRole("button", { name: /Enroll Customer & Issue License/i }).click();

      await page.getByText(/Enrolled "Deccan Spice Hospitality"/i).waitFor({ state: "visible", timeout: 10000 });
      const tenantLine = await page.locator("div", { hasText: /^Tenant ID:/ }).first().innerText();
      const shopLine = await page.locator("div", { hasText: /^Shop ID:/ }).first().innerText();
      enrolledTenantId = tenantLine.replace("Tenant ID:", "").trim();
      enrolledShopId = shopLine.replace("Shop ID:", "").trim();
      assert.match(enrolledTenantId, /^[0-9a-f-]{36}$/i);
      assert.match(enrolledShopId, /^[0-9a-f-]{36}$/i);

      // Verify This Instance Control tab renders and can switch current instance mode cleanly
      await page.getByRole("button", { name: /This Instance Control/i }).click();
      await page.getByRole("button", { name: /Apply Mode & Entitlement to This Instance/i }).waitFor({ state: "visible", timeout: 10000 });
      await page.getByRole("button", { name: /Unlock Business Vertical Lock/i }).waitFor({ state: "visible", timeout: 10000 });
      await page.getByRole("button", { name: /Apply Mode & Entitlement to This Instance/i }).click();
      await page.getByText(/Instance updated:/i).waitFor({ state: "visible", timeout: 10000 });

      // Developer fetches signed activation token & verifies customer license
      const unlockRes = await page.evaluate(async () => {
        const response = await fetch("/api/developer/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "super_dev", password: "EnrollSecret77" })
        });
        return { status: response.status, body: await response.json() as { token?: string } };
      });
      assert.equal(unlockRes.status, 200, "Developer credentials must unlock with the owner session cookie.");
      const devToken = unlockRes.body.token || "";
      assert.ok(devToken, "Developer unlock response must include a session token.");

      const customersRes = await page.evaluate(async token => {
        const response = await fetch("/api/developer/customers", {
          headers: { Authorization: `Bearer ${token}` }
        });
        return { status: response.status, body: await response.json() as { customers: Array<{ clientId: string; activationToken: string }> } };
      }, devToken);
      assert.equal(customersRes.status, 200, "Developer token plus owner session cookie must authorize customer listing.");
      assert.ok(customersRes.body.customers[0]?.activationToken?.startsWith("BOH1."));
      activationToken = customersRes.body.customers[0].activationToken;

      assert.equal(errors.length, 0, `Unexpected browser errors: ${errors.join("; ")}`);
    } finally {
      await browser.close();
    }

    // 4. Customer activates license cleanly using signed activationToken (no developer session needed)
    const activateRes = await fetch(`${srv.url}/api/cloud-sync/activate-license`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
      body: JSON.stringify({
        activationToken,
        cloudApiBaseUrl: mockCloud.url
      })
    });
    assert.equal(activateRes.status, 200);

    const testConn = await (await fetch(`${srv.url}/api/cloud-sync/test-connection`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
      body: "{}"
    })).json() as { connected: boolean; databaseReady: boolean };
    assert.equal(testConn.connected, true);
    assert.equal(testConn.databaseReady, true);

    // Trigger writeDb to enqueue an outbox mutation
    const saveBiz = await fetch(`${srv.url}/api/business`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
      body: JSON.stringify({ name: "Spice Route Cloud Synced" })
    });
    assert.equal(saveBiz.status, 200);

    // Push bootstrap + outbox batch live via /api/cloud-sync/sync-now
    const syncNowPromise = fetch(`${srv.url}/api/cloud-sync/sync-now`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
      body: JSON.stringify({
        email: "rajesh@deccanspice.in",
        password: "DeccanPass123"
      })
    });
    for (let attempt = 0; attempt < 50 && mockCloud.received.csrfRequests === 0; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(mockCloud.received.csrfRequests, 1, "The first sync must acquire the local lock before the overlap check.");
    const overlappingSync = await fetch(`${srv.url}/api/cloud-sync/sync-now`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
      body: JSON.stringify({
        email: "rajesh@deccanspice.in",
        password: "DeccanPass123"
      })
    });
    assert.equal(overlappingSync.status, 409, "A second sync must not race the active local sync transaction.");
    const syncNowRes = await syncNowPromise;
    assert.equal(syncNowRes.status, 200, "Live sync-now should succeed against Cloud API");
    const syncNowJson = await syncNowRes.json() as {
      success: boolean;
      bootstrapped: boolean;
      syncedCount: number;
      pendingRemaining: number;
      pulledCount: number;
      inboxPendingCount: number;
      pullHasMore: boolean;
    };
    assert.equal(syncNowJson.success, true);
    assert.equal(syncNowJson.bootstrapped, true);
    assert.ok(syncNowJson.syncedCount >= 1);
    assert.equal(syncNowJson.pendingRemaining, 0);
    assert.equal(syncNowJson.pulledCount, 1);
    assert.equal(syncNowJson.inboxPendingCount, 1);
    assert.equal(syncNowJson.pullHasMore, false);
    assert.equal(mockCloud.received.bootstrapCount, 1);
    assert.ok(mockCloud.received.pushMutations >= 1);
    assert.equal(mockCloud.received.pullRequests, 1);
    const syncStatus = await (await fetch(`${srv.url}/api/cloud-sync/status`, {
      headers: ownerSessionHeaders
    })).json() as {
      inboxPendingCount: number;
      lastSyncedSeq: number;
    };
    assert.equal(syncStatus.inboxPendingCount, 1);
    assert.equal(syncStatus.lastSyncedSeq, 3);

    // 5. Simulate provider downgrading customer in Cloud PostgreSQL -> authoritative refresh disables sync locally
    mockCloud.entitlement.planTier = "local";
    mockCloud.entitlement.subscriptionStatus = "cancelled";
    mockCloud.entitlement.eligibleForCloudSync = false;

    const refreshRes = await fetch(`${srv.url}/api/cloud-sync/refresh-entitlement`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ownerSessionHeaders },
      body: JSON.stringify({
        email: "rajesh@deccanspice.in",
        password: "DeccanPass123"
      })
    });
    assert.equal(refreshRes.status, 200);
    const refreshedStatus = await (await fetch(`${srv.url}/api/cloud-sync/status`, {
      headers: ownerSessionHeaders
    })).json() as {
      planTier: string;
      cloudSyncEnabled: boolean;
      subscriptionStatus: string;
    };
    assert.equal(refreshedStatus.planTier, "local");
    assert.equal(refreshedStatus.cloudSyncEnabled, false);
    assert.equal(refreshedStatus.subscriptionStatus, "cancelled");

    console.log("PASS: Developer Portal auth separation, customer enrollment, signed key activation, cloud sync push & authoritative downgrade verified.");
  } finally {
    srv.stop();
    await mockCloud.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error("FAIL:", err);
  process.exit(1);
});
