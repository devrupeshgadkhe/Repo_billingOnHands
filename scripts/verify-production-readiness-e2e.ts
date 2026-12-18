/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * End-to-End Production Readiness Verification:
 *  1. Browser Refresh (F5) Persistence & No Setup Reset (Local + Custom Data)
 *  2. Strict Cross-Mode UI & Clean-Start Isolation Across All 11 Business Verticals
 *  3. Real Vercel Serverless Bundle (api/bundle.mjs) + Supabase Multi-Container Cold-Start Simulation
 *     - Verifies /health/ready == 200 over real Supabase TLS
 *     - Completes setup + login + item/settings creation in Container A
 *     - Terminates Container A and wipes its local /tmp disk state
 *     - Routes browser F5 reload (same origin) to fresh Container B with empty /tmp
 *     - Asserts business mode lock, store profile, custom items & session persist seamlessly
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { chromium } from "playwright";
import { Pool } from "pg";

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function waitForHttp(url: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Endpoint ${url} did not become ready within ${timeoutMs}ms`);
}

function startLocalServer(userDataDir: string, port: number): { url: string; stop: () => void } {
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
  proc.stdout?.on("data", (d) => { logs += d.toString(); });
  proc.stderr?.on("data", (d) => { logs += d.toString(); });
  proc.on("exit", (code) => {
    if (code && code !== 0 && !stopped) {
      console.error(`[LocalTestServer:${port}] exited with ${code}:\n${logs.slice(-1500)}`);
    }
  });
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () => {
      stopped = true;
      try { if (proc.pid) process.kill(-proc.pid, "SIGKILL"); } catch {}
      try { proc.kill("SIGKILL"); } catch {}
    }
  };
}

function startVercelContainerProcess(
  userDataDir: string,
  port: number,
  pgUrl: string,
  originUrl: string
): { proc: ChildProcess; stop: () => void } {
  const runnerCode = `
    import http from "node:http";
    import fs from "node:fs";
    import path from "node:path";
    import handler from "./api/bundle.mjs";

    const distDir = path.resolve(process.cwd(), "dist");
    const mime = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".png": "image/png",
      ".ico": "image/x-icon",
      ".svg": "image/svg+xml"
    };

    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      if (urlPath.startsWith("/api/") || urlPath === "/api" || urlPath === "/health" || urlPath === "/health/ready") {
        void handler(req, res);
        return;
      }
      const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\\/+/, "");
      const candidate = path.join(distDir, rel);
      const target = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
        ? candidate
        : path.join(distDir, "index.html");
      const ext = path.extname(target);
      res.statusCode = 200;
      res.setHeader("Content-Type", mime[ext] || "application/octet-stream");
      fs.createReadStream(target).pipe(res);
    });
    server.listen(${port}, "127.0.0.1", () => {
      console.log("VERCEL_SIM_READY:" + ${port});
    });
  `;
  const proc = spawn("node", ["--input-type=module", "-e", runnerCode], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      VERCEL: "1",
      BOH_SERVERLESS: "1",
      VERCEL_URL: "repo-billing-on-hands-e2e.vercel.app",
      CLOUD_DATABASE_URL: pgUrl,
      POSTGRES_URL: pgUrl,
      CLOUD_ALLOWED_ORIGINS: originUrl.replace(/^http:/, "https:"),
      CLOUD_TRUST_PROXY_HOPS: "1",
      ELECTRON_USER_DATA: userDataDir
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let logs = "";
  let stopped = false;
  proc.stdout?.on("data", (d) => { logs += d.toString(); });
  proc.stderr?.on("data", (d) => { logs += d.toString(); });
  proc.on("exit", (code) => {
    if (code && code !== 0 && !stopped) {
      console.error(`[VercelSim:${port}] exited with ${code}:\n${logs.slice(-1500)}`);
    }
  });
  return {
    proc,
    stop: () => {
      stopped = true;
      try { if (proc.pid) process.kill(-proc.pid, "SIGKILL"); } catch {}
      try { proc.kill("SIGKILL"); } catch {}
    }
  };
}

async function loginAsAdmin(page: any) {
  await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
  await page.locator("#auth-input-username").fill("admin");
  await page.locator("#auth-input-password").fill("admin123");
  await page.locator("#auth-submit-btn").click();
  await page.locator("#sidebar-settings-btn").waitFor({ state: "visible", timeout: 15000 });
}

async function verifyCleanIsolationAll11Modes(basePort: number) {
  console.log("--- 1. Clean Start Isolation Audit Across All 11 Business Verticals ---");
  const ALL_MODES = [
    "kirana",
    "krishi_seva",
    "medical",
    "wine_shop",
    "liquor_shop",
    "restaurant",
    "garment",
    "electronics",
    "mall",
    "service_center",
    "general"
  ] as const;

  for (let i = 0; i < ALL_MODES.length; i++) {
    const mode = ALL_MODES[i];
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `boh-clean-${mode}-`));
    const { url, stop } = startLocalServer(tmpDir, basePort + i);
    try {
      await waitForHttp(`${url}/api/install-status`);
      const res = await fetch(`${url}/api/install/setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessType: mode,
          storeName: `Clean ${mode} Store`,
          setupMode: "clean"
        })
      });
      assert.equal(res.status, 200, `Clean setup failed for ${mode}`);
      const db: any = await fetch(`${url}/api/db`, { cache: "no-store" }).then((r) => r.json());
      assert.equal(db.installStatus?.businessModeLocked, true);
      assert.equal(db.installStatus?.businessType, mode);
      assert.equal(db.business.businessType, mode);
      assert.equal(db.business.name, `Clean ${mode} Store`);
      assert.equal(db.business.gstin, "", `${mode} clean start must have empty GSTIN (no Apex leak)`);
      assert.equal(db.items.length, 0, `${mode} clean start must have 0 items`);
      assert.equal(db.parties.length, 0, `${mode} clean start must have 0 parties`);
      assert.equal(db.invoices.length, 0, `${mode} clean start must have 0 invoices`);
      assert.equal(db.serviceJobs.length, 0, `${mode} clean start must have 0 service jobs`);
      if (mode === "restaurant") {
        assert.equal(db.tables.length, 4, "Restaurant clean start initializes 4 starter tables");
      } else {
        assert.equal(db.tables.length, 0, `${mode} clean start must have 0 restaurant tables`);
      }
      if (mode === "liquor_shop") {
        assert.ok(db.liquorShop && Array.isArray(db.liquorShop.products), "Liquor shop clean state required");
        assert.equal(db.liquorShop.products.length, 0, "Liquor shop clean start must have 0 products");
      } else {
        assert.equal(db.liquorShop, undefined, `${mode} must NOT initialize liquorShop state`);
      }
    } finally {
      stop();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
  console.log("✅ All 11 business verticals passed clean-start isolation audit");
}

async function verifyBrowserRefreshPersistenceAndUiIsolation(browser: any, port: number) {
  console.log("--- 2. Browser Refresh (F5) Persistence & Cross-Mode UI Isolation ---");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-refresh-e2e-"));
  const { url, stop } = startLocalServer(tmpDir, port);

  try {
    await waitForHttp(`${url}/api/install-status`);
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();

    await page.goto(url, { waitUntil: "networkidle" });
    await page.getByText("Select Your Business Mode").waitFor({ state: "visible" });

    // Select Kirana mode + Start Fresh
    await page.getByRole("button", { name: /Kirana & Grocery/i }).first().click();
    await page.locator('input[placeholder*="Kirana"]').fill("Siddhivinayak Kirana Mart");
    await page.locator("#setup-mode-clean").check();
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    await loginAsAdmin(page);

    // Verify Kirana sidebar does NOT leak Restaurant Tables, Service Centre, or Liquor tabs
    assert.equal(await page.locator("#sidebar-tables-btn").count(), 0, "Kirana must not show Restaurant Tables tab");
    assert.equal(await page.locator("#sidebar-service_centre-btn").count(), 0, "Kirana must not show Service Centre tab");
    assert.equal(await page.locator("#sidebar-liquor_dashboard-btn").count(), 0, "Kirana must not show Liquor Dashboard tab");

    // Verify Sales POS in Kirana does NOT show Restaurant Dining Service bar
    await page.locator("#sidebar-sales-btn").click();
    await page.getByText("Restaurant Dining Service:").waitFor({ state: "hidden", timeout: 2000 }).catch(() => {});
    assert.equal(await page.getByText("Restaurant Dining Service:").count(), 0, "Kirana POS must not show Restaurant Dining bar");

    // Add a real Item + real Party via UI/API and save Settings
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#settings-business-gstin").waitFor({ state: "visible" });
    await page.locator("#settings-business-gstin").fill("27KIRAN1234A1Z9");
    await page.getByRole("button", { name: /Save Profile/i }).first().click();
    await page.locator("#in-app-dialog-confirm-btn").waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    if (await page.locator("#in-app-dialog-confirm-btn").isVisible().catch(() => false)) {
      await page.locator("#in-app-dialog-confirm-btn").click();
    }

    const createItemRes = await page.evaluate(async () => {
      const r = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Indrayani Rice 10kg Bag",
          hsn: "1006",
          purchasePrice: 540,
          salePrice: 650,
          stockQuantity: 40,
          minStockAlert: 5,
          gstRate: 5,
          unit: "BAG"
        })
      });
      return r.status;
    });
    assert.equal(createItemRes, 200);

    // Navigate back to Dashboard and perform full browser reload (F5)
    await page.locator("#sidebar-dashboard-btn").click();
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: "networkidle" });

    // Crucial assertions after refresh:
    assert.equal(
      await page.getByText("Select Your Business Mode").count(),
      0,
      "Refresh after setup MUST NEVER return to Select Your Business Mode screen"
    );
    await page.locator("#sidebar-dashboard-btn").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#sidebar-items-btn").click();
    await page.getByText("Indrayani Rice 10kg Bag").waitFor({ state: "visible", timeout: 10000 });

    const persistedDb: any = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(persistedDb.installStatus?.businessModeLocked, true);
    assert.equal(persistedDb.business.businessType, "kirana");
    assert.equal(persistedDb.business.name, "Siddhivinayak Kirana Mart");
    assert.equal(persistedDb.business.gstin, "27KIRAN1234A1Z9");
    assert.ok(persistedDb.items.some((i: any) => i.name === "Indrayani Rice 10kg Bag"));

    await context.close();
    console.log("✅ Browser Refresh (F5) Persistence & Cross-Mode UI Isolation passed");
  } finally {
    stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function verifyVercelMultiContainerSupabasePersistence(browser: any) {
  const pgUrl = (process.env.SUPABASE_TEST_URL || process.env.CLOUD_DATABASE_URL || process.env.POSTGRES_URL || "").trim();
  if (!pgUrl) {
    console.log("⏭️  Skipping live Supabase multi-container simulation (set SUPABASE_TEST_URL to run)");
    return;
  }

  console.log("--- 3. Live Vercel Serverless Bundle + Supabase Multi-Container Cold-Start Simulation ---");
  const parsedPg = new URL(pgUrl);
  for (const k of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) {
    parsedPg.searchParams.delete(k);
  }
  const pgAdminPool = new Pool({
    connectionString: parsedPg.toString(),
    ssl: { rejectUnauthorized: false },
    max: 2
  });

  // Back up any pre-existing _boh_serverless_state rows so DB is restored identically on cleanup
  let backupRows: Array<{ state_key: string; payload: unknown }> = [];
  let tableExisted = false;
  try {
    const chk = await pgAdminPool.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='_boh_serverless_state') AS exists"
    );
    tableExisted = Boolean(chk.rows[0]?.exists);
    if (tableExisted) {
      const existing = await pgAdminPool.query<{ state_key: string; payload: unknown }>(
        "SELECT state_key, payload FROM public._boh_serverless_state"
      );
      backupRows = existing.rows;
      await pgAdminPool.query("DELETE FROM public._boh_serverless_state");
    }

    const tmpDirA = fs.mkdtempSync(path.join(os.tmpdir(), "boh-vercel-A-"));
    const tmpDirB = fs.mkdtempSync(path.join(os.tmpdir(), "boh-vercel-B-"));
    let activeTargetPort = 3211;

    // Reverse-proxy server on a fixed origin so browser F5 switches cleanly from Container A -> Container B
    const proxyServer = http.createServer((req, res) => {
      const proxyReq = http.request(
        {
          hostname: "127.0.0.1",
          port: activeTargetPort,
          path: req.url,
          method: req.method,
          headers: req.headers
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
          proxyRes.pipe(res);
        }
      );
      proxyReq.on("error", (err) => {
        res.statusCode = 502;
        res.end(String(err));
      });
      req.pipe(proxyReq);
    });

    await new Promise<void>((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
    const addr = proxyServer.address();
    assert.ok(addr && typeof addr !== "string");
    const proxyUrl = `http://127.0.0.1:${addr.port}`;

    const containerA = startVercelContainerProcess(tmpDirA, 3211, pgUrl, proxyUrl);
    let containerB: { proc: ChildProcess; stop: () => void } | null = null;

    try {
      await waitForHttp(`${proxyUrl}/health`);
      const readyRes = await fetch(`${proxyUrl}/health/ready`);
      assert.equal(readyRes.status, 200, "Vercel /health/ready must return 200 over real Supabase TLS");
      const readyJson = (await readyRes.json()) as { status: string; database: string };
      assert.equal(readyJson.status, "ready");
      assert.equal(readyJson.database, "connected");

      const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
      const page = await context.newPage();

      // Container A: Complete Setup + Login + Add Item
      await page.goto(proxyUrl, { waitUntil: "networkidle" });
      await page.getByText("Select Your Business Mode").waitFor({ state: "visible" });
      await page.getByRole("button", { name: /Medical Store/i }).first().click();
      await page.locator('input[placeholder*="Medical Store"]').fill("Sahyadri Live Medico");
      await page.locator("#setup-mode-clean").check();
      await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
      await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

      await loginAsAdmin(page);

      const addItemStatus = await page.evaluate(async () => {
        const res = await fetch("/api/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Crocin Advance 500mg Strip",
            hsn: "3004",
            purchasePrice: 18,
            salePrice: 25,
            stockQuantity: 100,
            minStockAlert: 15,
            gstRate: 12,
            unit: "STRIP",
            batchNumber: "CR-2026-A1",
            expiryDate: "2028-06-30"
          })
        });
        return res.status;
      });
      assert.equal(addItemStatus, 200);

      // Simulate Lambda eviction: stop Container A and completely delete tmpDirA
      containerA.stop();
      fs.rmSync(tmpDirA, { recursive: true, force: true });

      // Boot brand-new Container B with empty tmpDirB
      containerB = startVercelContainerProcess(tmpDirB, 3212, pgUrl, proxyUrl);
      activeTargetPort = 3212;
      await waitForHttp(`${proxyUrl}/health`);

      // Full browser refresh (F5) hitting cold Container B
      await page.reload({ waitUntil: "networkidle" });

      assert.equal(
        await page.getByText("Select Your Business Mode").count(),
        0,
        "Vercel cold-start Container B must NEVER reset back to Select Your Business Mode"
      );
      await page.locator("#sidebar-items-btn").waitFor({ state: "visible", timeout: 15000 });
      await page.locator("#sidebar-items-btn").click();
      await page.getByText("Crocin Advance 500mg Strip").waitFor({ state: "visible", timeout: 10000 });

      const dbB: any = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
      assert.equal(dbB.installStatus?.businessModeLocked, true);
      assert.equal(dbB.business.businessType, "medical");
      assert.equal(dbB.business.name, "Sahyadri Live Medico");
      assert.ok(dbB.items.some((i: any) => i.name === "Crocin Advance 500mg Strip"));

      await context.close();
      console.log("✅ Vercel Multi-Container Cold-Start + Supabase Persistence & Browser F5 E2E passed");
    } finally {
      containerA.stop();
      if (containerB) containerB.stop();
      await new Promise<void>((resolve) => proxyServer.close(() => resolve()));
      fs.rmSync(tmpDirA, { recursive: true, force: true });
      fs.rmSync(tmpDirB, { recursive: true, force: true });
    }
  } finally {
    try {
      await pgAdminPool.query("DELETE FROM public._boh_serverless_state");
      for (const row of backupRows) {
        await pgAdminPool.query(
          "INSERT INTO public._boh_serverless_state (state_key, payload) VALUES ($1, $2::jsonb)",
          [row.state_key, JSON.stringify(row.payload)]
        );
      }
    } catch {}
    await pgAdminPool.end();
  }
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChromiumExecutable()
  });
  try {
    await verifyCleanIsolationAll11Modes(3160);
    await verifyBrowserRefreshPersistenceAndUiIsolation(browser, 3180);
    await verifyVercelMultiContainerSupabasePersistence(browser);
    console.log("🎉 ALL PRODUCTION READINESS E2E TESTS PASSED!");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("❌ Production Readiness E2E Failed:", err);
  process.exit(1);
});
