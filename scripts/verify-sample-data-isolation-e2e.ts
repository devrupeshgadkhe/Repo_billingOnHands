import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, ChildProcess } from "node:child_process";
import { chromium } from "playwright";

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function waitForServer(url: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/install-status`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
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
  proc.stdout?.on("data", (d) => {
    logs += d.toString();
  });
  proc.stderr?.on("data", (d) => {
    logs += d.toString();
  });
  proc.on("exit", (code) => {
    if (code && code !== 0 && !stopped) {
      console.error(`[TestServer:${port}] exited with ${code}:\n${logs.slice(-1500)}`);
    }
  });
  const stop = () => {
    stopped = true;
    try {
      if (proc.pid) {
        process.kill(-proc.pid, "SIGKILL");
      }
    } catch {}
    try {
      proc.kill("SIGKILL");
    } catch {}
  };
  return { proc, url: `http://127.0.0.1:${port}`, stop };
}

async function loginAsAdmin(page: any) {
  await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
  await page.locator("#auth-input-username").fill("admin");
  await page.locator("#auth-input-password").fill("admin123");
  await page.locator("#auth-submit-btn").click();
  await page.locator("#sidebar-settings-btn").waitFor({ state: "visible", timeout: 15000 });
}

async function runRestaurantDemoE2E(browser: any, port: number) {
  console.log("--- 1. E2E: Fresh Start -> Restaurant & Hotel Sample Data ---");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-sample-rest-"));
  const { stop, url } = startTestServer(tmpDir, port);

  try {
    await waitForServer(url);
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();

    const pageErrors: string[] = [];
    page.on("pageerror", (err: Error) => {
      if (!err.message.includes("WebSocket closed without opened")) {
        pageErrors.push(err.message);
      }
    });

    // Verify fresh install has no pre-populated Apex Electronics data
    const preStatus = await fetch(`${url}/api/install-status`).then((r) => r.json());
    assert.equal(preStatus.businessModeLocked, false);
    assert.equal(preStatus.hasExistingData, false, "Fresh install must report hasExistingData = false");

    await page.goto(url, { waitUntil: "networkidle" });

    // Confirm Keep Existing is NOT shown on a brand-new install
    assert.equal(await page.locator("#setup-mode-keep").count(), 0, "Keep Existing must not appear on clean install");

    // Select Restaurant, fill store name, choose Load Sample Data
    await page.getByRole("button", { name: /Restaurant/i }).first().click();
    await page.locator('input[placeholder*="Restaurant"]').fill("Hotel Green Leaf");
    await page.locator("#setup-mode-demo").check();
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    await loginAsAdmin(page);

    const db: any = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(db.business.businessType, "restaurant");
    assert.equal(db.business.name, "Hotel Green Leaf");
    assert.ok(db.items.some((i: any) => i.dietaryType === "veg" && i.itemRole === "menu_dish"), "Restaurant sample must include Veg menu dishes");
    assert.ok(db.items.some((i: any) => i.dietaryType === "non_veg" && i.itemRole === "menu_dish"), "Restaurant sample must include Non-Veg menu dishes");
    assert.ok(db.items.some((i: any) => i.dietaryType === "egg" && i.itemRole === "menu_dish"), "Restaurant sample must include Egg menu dishes");
    assert.ok(db.items.some((i: any) => i.dietaryType === "beverage" && i.itemRole === "menu_dish"), "Restaurant sample must include Beverage menu dishes");
    assert.ok(db.items.some((i: any) => i.itemRole === "direct_sell" && i.trackStock === true), "Restaurant sample must include direct-sell packed items");
    assert.ok(db.items.some((i: any) => i.itemRole === "purchase_item" && i.trackStock === true), "Restaurant sample must include purchase stock items");
    assert.ok(!db.items.some((i: any) => /LED Floodlight|Dolo 650|Basmati Rice Premium/i.test(i.name)), "Restaurant sample must have zero items from other verticals");
    assert.ok(db.parties.some((p: any) => p.type === "customer"), "Restaurant sample must include customers");
    assert.ok(db.parties.some((p: any) => p.type === "supplier"), "Restaurant sample must include suppliers");
    assert.ok(db.tables.length >= 6, "Restaurant sample must include dining tables T-1..T-6");

    // Verify ItemsView dietary tabs display sample dishes properly
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#rest-tab-veg").click();
    await page.getByText("Paneer Butter Masala").waitFor({ state: "visible" });
    await page.locator("#rest-tab-nonveg").click();
    await page.getByText("Butter Chicken Masala").waitFor({ state: "visible" });
    await page.locator("#rest-tab-egg").click();
    await page.getByText("Masala Omelette").waitFor({ state: "visible" });

    // Verify TablesView shows T-1..T-6
    await page.locator("#sidebar-tables-btn").click();
    await page.getByText("T-1", { exact: true }).waitFor({ state: "visible" });
    await page.getByText("T-6", { exact: true }).waitFor({ state: "visible" });

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join("; ")}`);
    await context.close();
    console.log("✅ Restaurant/Hotel Sample Data E2E passed");
  } finally {
    stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runMedicalDemoAndSettingsResetE2E(browser: any, port: number) {
  console.log("--- 2. E2E: Fresh Start -> Medical Sample Data + Settings Wipe & Reload Sample ---");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-sample-med-"));
  const { stop, url } = startTestServer(tmpDir, port);

  try {
    await waitForServer(url);
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();

    await page.goto(url, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Medical Store/i }).first().click();
    await page.locator('input[placeholder*="Medical Store"]').fill("CarePlus Pharmacy");
    await page.locator("#setup-mode-demo").check();
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    await loginAsAdmin(page);

    const dbMed: any = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(dbMed.business.businessType, "medical");
    assert.equal(dbMed.business.name, "CarePlus Pharmacy");
    assert.ok(dbMed.items.length >= 5, "Medical sample must have medicines");
    assert.ok(dbMed.items.every((i: any) => i.batchNumber && i.expiryDate && i.hsn.startsWith("30")), "Medical sample items must have batch, expiry, and pharma HSN");
    assert.ok(!dbMed.items.some((i: any) => /Paneer|LED Floodlight|Shirt/i.test(i.name)), "Medical sample must not contain other vertical items");
    assert.ok(dbMed.parties.some((p: any) => p.type === "customer" && /Patient|Clinic/i.test(p.name)));
    assert.ok(dbMed.parties.some((p: any) => p.type === "supplier" && /Pharma/i.test(p.name)));

    // Verify ItemsView shows Medical items
    await page.locator("#sidebar-items-btn").click();
    await page.getByText("Dolo 650mg Paracetamol Tablets (15s)").waitFor({ state: "visible" });

    // Test Settings -> Wipe All Data -> then Load Sample Data (For This Business)
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#settings-hard-reset-btn").waitFor({ state: "visible" });
    await page.locator("#settings-hard-reset-btn").click();
    await page.getByRole("button", { name: /Yes, Wipe All Data/i }).click();
    // Dismiss success alert and wait for reload
    await page.locator("#in-app-dialog-confirm-btn").waitFor({ state: "visible", timeout: 10000 });
    await page.locator("#in-app-dialog-confirm-btn").click();
    await page.locator("#in-app-dialog-backdrop").waitFor({ state: "hidden", timeout: 10000 });
    await page.waitForTimeout(1400);

    // Re-login if needed after reload
    if (await page.locator("#auth-input-username").isVisible().catch(() => false)) {
      await loginAsAdmin(page);
    } else {
      await page.locator("#sidebar-settings-btn").waitFor({ state: "visible", timeout: 15000 });
    }

    const dbWiped: any = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(dbWiped.items.length, 0, "After hard reset, items must be empty");
    assert.equal(dbWiped.parties.length, 0, "After hard reset, parties must be empty");
    assert.equal(dbWiped.business.businessType, "medical", "Hard reset must preserve locked business mode");

    // Click Load Sample Data in Settings (must strictly load Medical data and preserve CarePlus Pharmacy name)
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#settings-load-sample-btn").waitFor({ state: "visible" });
    await page.locator("#settings-load-sample-btn").click();
    await page.getByRole("button", { name: /Yes, Load Sample Data/i }).click();
    await page.locator("#in-app-dialog-confirm-btn").waitFor({ state: "visible", timeout: 10000 });
    await page.locator("#in-app-dialog-confirm-btn").click();
    await page.locator("#in-app-dialog-backdrop").waitFor({ state: "hidden", timeout: 10000 });
    await page.waitForTimeout(1200);

    if (await page.locator("#auth-input-username").isVisible().catch(() => false)) {
      await loginAsAdmin(page);
    } else {
      await page.locator("#sidebar-settings-btn").waitFor({ state: "visible", timeout: 15000 });
    }

    const dbReloaded: any = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(dbReloaded.business.businessType, "medical");
    assert.equal(dbReloaded.business.name, "CarePlus Pharmacy", "Settings sample load must preserve store name");
    assert.ok(dbReloaded.items.some((i: any) => i.name.includes("Dolo 650mg")), "Medical sample items must reload cleanly");

    // Security check: calling /api/db/reset with a different businessType while locked must still enforce 'medical'
    const resetRes = await fetch(`${url}/api/db/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessType: "restaurant", preserveProfile: true })
    }).then((r) => r.json());
    assert.equal(resetRes.db.business.businessType, "medical", "Locked install must never switch vertical on reset");
    assert.ok(resetRes.db.items.every((i: any) => i.hsn.startsWith("30")), "Reset must only load locked medical items");

    await context.close();
    console.log("✅ Medical Sample Data + Settings Wipe & Reload Sample E2E passed");
  } finally {
    stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runAllVerticalsIsolationAudit(basePort: number) {
  console.log("--- 3. API Audit: All 10 Business Verticals Strict Sample Isolation ---");
  const expectedKeywords: Record<string, RegExp> = {
    kirana: /Basmati Rice|Toor Dal/i,
    krishi_seva: /Fertilizer|Urea|Herbicide/i,
    medical: /Dolo 650mg|Azithromycin/i,
    wine_shop: /Sula Shiraz|Kingfisher/i,
    restaurant: /Paneer Butter Masala|Butter Chicken/i,
    garment: /Casual Shirt|Banarasi Saree/i,
    electronics: /LED Floodlight|Copper Cable/i,
    mall: /Cadbury|Surf Excel/i,
    service_center: /Laptop Screen Replacement|Laptop RAM/i,
    general: /Milton Thermosteel|Copier Paper/i
  };

  for (let idx = 0; idx < Object.keys(expectedKeywords).length; idx++) {
    const vertical = Object.keys(expectedKeywords)[idx];
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `boh-v-${vertical}-`));
    // Pre-seed untouched Apex Electro-Tech placeholder db.json (like repo default) to verify zero cross-business leakage
    const dataSubdir = path.join(tmpDir, "data");
    fs.mkdirSync(dataSubdir, { recursive: true });
    fs.writeFileSync(
      path.join(dataSubdir, "db.json"),
      JSON.stringify({
        business: { name: "Apex Electro-Tech Systems", gstin: "27AAAAA1111A1Z1", state: "Maharashtra" },
        items: [{ id: "item_1", name: "Industrial LED Floodlight 100W", hsn: "9405", purchasePrice: 1800, salePrice: 2450, stockQuantity: 45, minStockAlert: 10, gstRate: 18, unit: "PCS" }],
        parties: [{ id: "party_1", name: "Karan Johar Electronics", type: "customer", state: "Maharashtra", initialBalance: 0, currentBalance: 12800 }],
        invoices: []
      }),
      "utf8"
    );

    const port = basePort + idx;
    const { stop, url } = startTestServer(tmpDir, port);

    try {
      await waitForServer(url);

      const preStatus: any = await fetch(`${url}/api/install-status`).then((r) => r.json());
      assert.equal(preStatus.hasExistingData, false, `Untouched placeholder DB must report hasExistingData=false for ${vertical}`);

      const resSetup = await fetch(`${url}/api/install/setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessType: vertical,
          setupMode: "demo"
        })
      });
      assert.equal(resSetup.status, 200, `Install setup failed for ${vertical}`);

      const db: any = await fetch(`${url}/api/db`).then((r) => r.json());
      assert.equal(db.business.businessType, vertical);
      assert.ok(db.items.length >= 3, `${vertical} must have >= 3 sample items`);
      assert.ok(db.parties.some((p: any) => p.type === "customer"), `${vertical} must have at least 1 customer`);
      assert.ok(db.parties.some((p: any) => p.type === "supplier"), `${vertical} must have at least 1 supplier`);
      assert.ok(
        db.items.some((i: any) => expectedKeywords[vertical].test(i.name)),
        `${vertical} items did not match expected industry pattern`
      );
      if (vertical !== "electronics") {
        assert.ok(
          !db.items.some((i: any) => /LED Floodlight|Copper Cable/i.test(i.name)),
          `${vertical} mode must NOT leak Electronics sample items`
        );
      }
      if (vertical === "service_center") {
        assert.ok(Array.isArray(db.serviceJobs) && db.serviceJobs.length >= 1, "Service center must have sample job card");
      }
    } finally {
      stop();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
  console.log("✅ All 10 business verticals verified with strict isolated sample data");
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChromiumExecutable()
  });

  try {
    await runRestaurantDemoE2E(browser, 3121);
    await runMedicalDemoAndSettingsResetE2E(browser, 3122);
    await runAllVerticalsIsolationAudit(3130);
    console.log("🎉 ALL SAMPLE DATA & FRESH START E2E TESTS PASSED!");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("❌ E2E test failed:", err);
  process.exit(1);
});
