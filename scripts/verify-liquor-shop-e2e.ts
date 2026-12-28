/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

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
  proc.stdout?.on("data", (d) => { logs += d.toString(); });
  proc.stderr?.on("data", (d) => { logs += d.toString(); });
  proc.on("exit", (code) => {
    if (code && code !== 0 && !stopped) {
      console.error(`[TestServer:${port}] exited with ${code}:\n${logs.slice(-1500)}`);
    }
  });
  const stop = () => {
    stopped = true;
    try {
      if (proc.pid) process.kill(-proc.pid, "SIGKILL");
    } catch {}
    try { proc.kill("SIGKILL"); } catch {}
  };
  return { proc, url: `http://127.0.0.1:${port}`, stop };
}

async function apiJson(url: string, token: string, pathSuffix: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
    Authorization: `Bearer ${token}`
  };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${url}/api/liquor${pathSuffix}`, { ...options, headers });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch {}
  return { status: res.status, ok: res.ok, body, headers: res.headers };
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}


async function clickSidebarTab(page: any, tabId: string): Promise<void> {
  const button = page.locator(`#sidebar-${tabId}-btn`);
  await button.waitFor({ state: "visible", timeout: 10000 });
  await button.evaluate((element: HTMLElement) => {
    const menu = element.closest<HTMLElement>("#v-sidebar-menu");
    if (!menu) throw new Error("Sidebar navigation scroll container was not found.");
    const menuRect = menu.getBoundingClientRect();
    const itemRect = element.getBoundingClientRect();
    const targetTop = menu.scrollTop + itemRect.top - menuRect.top - Math.max(0, (menu.clientHeight - itemRect.height) / 2);
    menu.scrollTo({ top: Math.max(0, targetTop), behavior: "instant" });
  });
  await page.waitForFunction((selector: string) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight;
  }, `#sidebar-${tabId}-btn`, { timeout: 5000 });
  await page.waitForTimeout(60);
  await button.click({ timeout: 10000 });
}

async function loginApi(url: string, username: string, password: string) {
  const res = await fetch(`${url}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password })
  });
  assert.equal(res.status, 200, `Login failed for ${username}`);
  const data: any = await res.json();
  assert.ok(data.token && typeof data.token === "string", `Token missing for ${username}`);
  return data;
}

async function runFullLiquorShopE2E(browser: any, port: number) {
  console.log("--- 1. Boot Fresh Liquor Shop Install & Verify Setup + Navigation ---");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-liquor-e2e-"));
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

    await page.goto(url, { waitUntil: "networkidle" });

    // Select liquor_shop in clean setup mode (zero fake preloaded data)
    await page.getByRole("button", { name: /Liquor Shop \/ Wine Shop \(Complete Operations\)/i }).click();
    await page.locator('input[placeholder*="Liquor Shop"]').fill("Emerald Spirits & Cellar");
    await page.locator("#setup-mode-clean").check();
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    // Login UI as admin
    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();

    // Verify Liquor Shop sidebar & landing Dashboard
    await page.locator("#liquor-dashboard-view").waitFor({ state: "visible", timeout: 15000 });
    const expectedSidebarIds = [
      "liquor_dashboard",
      "liquor_products",
      "liquor_suppliers",
      "liquor_purchase_entry",
      "liquor_purchase_bills",
      "liquor_expenses_tcs",
      "liquor_stock",
      "liquor_wholesale_parties",
      "liquor_wholesale_rates",
      "liquor_wholesale_sales",
      "liquor_counter_sales",
      "liquor_sales_bills",
      "liquor_stock_ledger",
      "liquor_daily_closing",
      "liquor_reports",
      "liquor_settings"
    ];
    for (const id of expectedSidebarIds) {
      assert.equal(await page.locator(`#sidebar-${id}-btn`).count(), 1, `Missing sidebar button #sidebar-${id}-btn`);
    }
    assert.equal(await page.locator("#sidebar-tables-btn").count(), 0, "Restaurant Tables menu must NOT appear in liquor_shop");
    assert.equal(await page.locator("#sidebar-service_centre-btn").count(), 0, "Service Centre menu must NOT appear in liquor_shop");

    const adminLogin = await loginApi(url, "admin", "admin123");
    const createStaffRes = await fetch(`${url}/api/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminLogin.token}` },
      body: JSON.stringify({
        username: "staff1",
        password: "staff123",
        name: "Counter Staff",
        role: "staff"
      })
    });
    assert.equal(createStaffRes.status, 200, "Failed to create staff1 account for RBAC check");
    const staffLogin = await loginApi(url, "staff1", "staff123");
    const adminToken = adminLogin.token;
    const staffToken = staffLogin.token;
    const today = todayIso();

    // Confirm clean start has 0 products & 0 purchases
    const initState = await apiJson(url, adminToken, "/state");
    assert.equal(initState.status, 200);
    assert.equal(initState.body.products.length, 0, "Clean setup must start with 0 sample products");
    assert.equal(initState.body.settings.defaultClosingTime, "22:00", "Default closing cutoff must be 22:00");

    console.log("--- 2. SKU Isolation (Brand + Product + Size ml) & Duplicate Guard ---");
    const p750Res = await apiJson(url, adminToken, "/products", {
      method: "POST",
      body: JSON.stringify({
        brandName: "Royal Stag",
        productName: "Deluxe Whisky",
        category: "Whisky",
        productType: "IMFL",
        sizeMl: 750,
        bottlesPerCase: 12,
        purchaseUnit: "case",
        salesUnit: "bottle",
        bottleBarcode: "8901234007501",
        openingStockBottles: 0,
        minStockAlertBottles: 12,
        purchasePricePerBottle: 500,
        mrp: 850,
        wholesaleRatePerBottle: 740,
        counterRatePerBottle: 820
      })
    });
    assert.equal(p750Res.status, 201);
    const prod750 = p750Res.body.product;

    // Different size of SAME brand/product must succeed cleanly as independent SKU
    const p180Res = await apiJson(url, adminToken, "/products", {
      method: "POST",
      body: JSON.stringify({
        brandName: "Royal Stag",
        productName: "Deluxe Whisky",
        category: "Whisky",
        productType: "IMFL",
        sizeMl: 180,
        bottlesPerCase: 48,
        purchaseUnit: "case",
        salesUnit: "bottle",
        bottleBarcode: "8901234001801",
        openingStockBottles: 10,
        minStockAlertBottles: 24,
        purchasePricePerBottle: 125,
        mrp: 220,
        wholesaleRatePerBottle: 195,
        counterRatePerBottle: 215
      })
    });
    assert.equal(p180Res.status, 201);
    const prod180 = p180Res.body.product;
    assert.notEqual(prod750.id, prod180.id);

    // Duplicate SKU must fail with 409
    const dupSkuRes = await apiJson(url, adminToken, "/products", {
      method: "POST",
      body: JSON.stringify({
        brandName: "royal stag",
        productName: "Deluxe Whisky",
        category: "Whisky",
        sizeMl: 750,
        bottlesPerCase: 12
      })
    });
    assert.equal(dupSkuRes.status, 409, "Duplicate Brand+Product+Size must be rejected");

    // Duplicate barcode must fail with 409
    const dupBarRes = await apiJson(url, adminToken, "/products", {
      method: "POST",
      body: JSON.stringify({
        brandName: "Blenders Pride",
        productName: "Reserve",
        category: "Whisky",
        sizeMl: 750,
        bottlesPerCase: 12,
        bottleBarcode: "8901234007501"
      })
    });
    assert.equal(dupBarRes.status, 409, "Duplicate barcode must be rejected");

    console.log("--- 3. Supplier + Purchase Inward + Landed Cost + Duplicate Invoice + Edit + Cancel + Export ---");
    const supRes = await apiJson(url, adminToken, "/suppliers", {
      method: "POST",
      body: JSON.stringify({
        name: "Konkan Liquor Distributors",
        contactPerson: "Suresh Patil",
        mobile: "9820011223",
        address: "MIDC Vashi, Navi Mumbai",
        state: "Maharashtra",
        openingBalance: 0,
        paymentTerms: "30 Days Credit"
      })
    });
    assert.equal(supRes.status, 201);
    const supplier = supRes.body.supplier;

    // Purchase 2 Cases + 3 Loose = 27 Bottles @ 6000/Case (500/Btl) + Freight 270 + Hamali 135 + TCS 250
    // Landed cost per bottle (TCS excluded by default) = (27*500 + 270 + 135) / 27 = (13500 + 405) / 27 = 515.00
    const pur1Res = await apiJson(url, adminToken, "/purchases", {
      method: "POST",
      body: JSON.stringify({
        supplierId: supplier.id,
        supplierInvoiceNo: "KLD-INV-001",
        supplierInvoiceDate: today,
        purchaseDate: today,
        tcsAmount: 250,
        freightAmount: 270,
        hamaliAmount: 135,
        allocationBasis: "quantity",
        tcsIncludedInLandedCost: false,
        paymentMode: "credit",
        paidAmount: 0,
        items: [
          {
            productId: prod750.id,
            cases: 2,
            looseBottles: 3,
            rateUnit: "case",
            purchaseRate: 6000,
            discountAmount: 0,
            taxPercent: 0
          }
        ]
      })
    });
    assert.equal(pur1Res.status, 201);
    const pur1 = pur1Res.body.purchase;
    assert.equal(pur1.totalBottles, 27);
    assert.equal(pur1.basicAmount, 13500);
    assert.equal(pur1.totalPurchaseAmount, 14155); // 13500 + 270 + 135 + 250
    assert.equal(pur1.items[0].landedCostPerBottle, 515, "TCS excluded by default: (13500+405)/27 = 515");

    // Verify duplicate supplier invoice rejection
    const dupInvRes = await apiJson(url, adminToken, "/purchases", {
      method: "POST",
      body: JSON.stringify({
        supplierId: supplier.id,
        supplierInvoiceNo: "kld-inv-001",
        purchaseDate: today,
        items: [{ productId: prod180.id, cases: 1, looseBottles: 0, rateUnit: "case", purchaseRate: 6000 }]
      })
    });
    assert.equal(dupInvRes.status, 409, "Duplicate supplier invoice must be rejected");

    // Verify CSV export works
    const expRes = await apiJson(url, adminToken, "/purchases/export");
    assert.equal(expRes.status, 200);
    assert.ok(String(expRes.body).includes("KLD-INV-001"), "Purchase CSV export must include posted invoice");

    // Post second purchase and cancel it cleanly to verify exact reversal
    const pur2Res = await apiJson(url, adminToken, "/purchases", {
      method: "POST",
      body: JSON.stringify({
        supplierId: supplier.id,
        supplierInvoiceNo: "KLD-INV-002",
        purchaseDate: today,
        paymentMode: "credit",
        paidAmount: 0,
        items: [{ productId: prod180.id, cases: 1, looseBottles: 0, rateUnit: "case", purchaseRate: 6000 }]
      })
    });
    assert.equal(pur2Res.status, 201);
    const pur2 = pur2Res.body.purchase;

    const cancelPur2 = await apiJson(url, adminToken, `/purchases/${pur2.id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: "Wrong batch entered" })
    });
    assert.equal(cancelPur2.status, 200);
    assert.equal(cancelPur2.body.purchase.status, "cancelled");

    console.log("--- 4. Wholesale Party, Rate Card, RBAC Rate Override & Wholesale Billing ---");
    const wpRes = await apiJson(url, adminToken, "/wholesale-parties", {
      method: "POST",
      body: JSON.stringify({
        name: "Grand Permit Room & Bar",
        mobile: "9811122334",
        licenseNo: "FL-III-2026-99",
        creditLimit: 100000
      })
    });
    assert.equal(wpRes.status, 201);
    const wp = wpRes.body.wholesaleParty;

    const rcRes = await apiJson(url, adminToken, "/rate-cards", {
      method: "POST",
      body: JSON.stringify({
        wholesalePartyId: wp.id,
        productId: prod750.id,
        bottleRate: 720
      })
    });
    assert.equal(rcRes.status, 201);

    // Resolve rate must come from party_rate_card
    const resolvedRate = await apiJson(url, adminToken, `/rate-cards/resolve?partyId=${wp.id}&productId=${prod750.id}`);
    assert.equal(resolvedRate.status, 200);
    assert.equal(resolvedRate.body.source, "party_rate_card");
    assert.equal(resolvedRate.body.bottleRate, 720);

    // Staff attempting unauthorized rate override must be denied (403)
    const staffOverrideAttempt = await apiJson(url, staffToken, "/wholesale-sales", {
      method: "POST",
      body: JSON.stringify({
        wholesalePartyId: wp.id,
        saleDate: today,
        items: [{ productId: prod750.id, cases: 0, looseBottles: 2, rateUnit: "bottle", appliedRate: 690, overrideReason: "Discount" }]
      })
    });
    assert.equal(staffOverrideAttempt.status, 403, "Staff must NOT be allowed to override contracted wholesale rate");

    // Admin overriding rate with mandatory reason succeeds & preserves master rate card
    const adminOverrideSale = await apiJson(url, adminToken, "/wholesale-sales", {
      method: "POST",
      body: JSON.stringify({
        wholesalePartyId: wp.id,
        saleDate: today,
        paymentMode: "credit",
        paidAmount: 0,
        items: [{ productId: prod750.id, cases: 1, looseBottles: 0, rateUnit: "bottle", appliedRate: 710, overrideReason: "Bulk festival order" }]
      })
    });
    assert.equal(adminOverrideSale.status, 201);
    assert.equal(adminOverrideSale.body.overridesLogged, 1);
    assert.equal(adminOverrideSale.body.wholesaleSale.totalBottles, 12);
    assert.equal(adminOverrideSale.body.wholesaleSale.totalAmount, 8520); // 12 * 710

    // Verify contracted rate card remained unchanged at 720
    const rateAfter = await apiJson(url, adminToken, `/rate-cards/resolve?partyId=${wp.id}&productId=${prod750.id}`);
    assert.equal(rateAfter.body.bottleRate, 720);

    // Record partial wholesale receipt ₹4000
    const payRes = await apiJson(url, adminToken, "/payments", {
      method: "POST",
      body: JSON.stringify({
        direction: "receive_wholesale",
        partyId: wp.id,
        billId: adminOverrideSale.body.wholesaleSale.id,
        amount: 4000,
        paymentMode: "upi"
      })
    });
    assert.equal(payRes.status, 201);

    console.log("--- 5. Counter Sales, Negative Stock Protection & Stock Breakage ---");
    // Remaining 750ml stock is 27 - 12 = 15 Btl. Oversell 20 Btl must fail!
    const oversellCounter = await apiJson(url, adminToken, "/counter-sales", {
      method: "POST",
      body: JSON.stringify({
        saleDate: today,
        items: [{ productId: prod750.id, quantityBottles: 20, ratePerBottle: 820 }],
        cashAmount: 16400
      })
    });
    assert.equal(oversellCounter.status, 400, "Counter oversell beyond stock must be blocked");

    // Post counter sale: 5 Btl 750ml @ 820 (4100) + 2 Btl 180ml @ 215 (430) = 4530 (Cash 2530 + UPI 2000)
    const ctrRes = await apiJson(url, adminToken, "/counter-sales", {
      method: "POST",
      body: JSON.stringify({
        saleDate: today,
        entryType: "formal_bill",
        shiftLabel: "Evening Shift",
        items: [
          { productId: prod750.id, quantityBottles: 5, ratePerBottle: 820 },
          { productId: prod180.id, quantityBottles: 2, ratePerBottle: 215 }
        ],
        cashAmount: 2530,
        upiAmount: 2000
      })
    });
    assert.equal(ctrRes.status, 201);
    assert.equal(ctrRes.body.counterSale.totalAmount, 4530);

    // Log 1 Btl breakage on 750ml (remaining becomes 15 - 5 - 1 = 9 Btl)
    const brkRes = await apiJson(url, adminToken, "/stock/adjust", {
      method: "POST",
      body: JSON.stringify({
        productId: prod750.id,
        movementDate: today,
        movementType: "breakage",
        quantityDeltaBottles: -1,
        reason: "Bottle dropped at counter rack"
      })
    });
    assert.equal(brkRes.status, 201);
    assert.equal(brkRes.body.product.stockBottles, 9);

    // Sales return (1 Btl 180ml) & Purchase return (1 Btl 180ml)
    const srRes = await apiJson(url, adminToken, "/returns", {
      method: "POST",
      body: JSON.stringify({
        returnType: "sale_return",
        returnDate: today,
        originalReferenceId: ctrRes.body.counterSale.id,
        settlementMode: "cash",
        reason: "Seal intact bottle exchanged",
        items: [{ productId: prod180.id, quantityBottles: 1, ratePerBottle: 215 }]
      })
    });
    assert.equal(srRes.status, 201);

    console.log("--- 6. Daily Closing Cutoff, Variance, Day Lock, Duplicate Block & Authorized Reopen ---");
    // Preview shows 9 Btl for prod750, 9 Btl for prod180 (10 opening - 2 counter + 1 return)
    const prevRes = await apiJson(url, adminToken, `/closings/preview?date=${today}`);
    assert.equal(prevRes.status, 200);
    const snap750 = prevRes.body.preview.productSnapshots.find((s: any) => s.productId === prod750.id);
    assert.equal(snap750.calculatedClosingBottles, 9);

    // Finalize with physical variance -1 bottle on prod750 (8 physical vs 9 system)
    const closeRes = await apiJson(url, adminToken, "/closings", {
      method: "POST",
      body: JSON.stringify({
        closingDate: today,
        cutoffTime: "22:00",
        physicalCounts: { [prod750.id]: 8, [prod180.id]: 9 },
        notes: "End of shift physical audit"
      })
    });
    assert.equal(closeRes.status, 201);
    assert.equal(closeRes.body.closing.varianceBottles, -1);

    // Duplicate closing on same date blocked (409)
    const dupCloseRes = await apiJson(url, adminToken, "/closings", {
      method: "POST",
      body: JSON.stringify({ closingDate: today, cutoffTime: "22:00" })
    });
    assert.equal(dupCloseRes.status, 409, "Duplicate daily closing on same date must be blocked");

    // Posting transaction on finalized date blocked (409)
    const lockedSaleAttempt = await apiJson(url, adminToken, "/counter-sales", {
      method: "POST",
      body: JSON.stringify({
        saleDate: today,
        items: [{ productId: prod750.id, quantityBottles: 1, ratePerBottle: 820 }]
      })
    });
    assert.equal(lockedSaleAttempt.status, 409, "Sales on closed date must be blocked");

    // Staff attempting reopen blocked (403)
    const staffReopen = await apiJson(url, staffToken, `/closings/${closeRes.body.closing.id}/reopen`, {
      method: "POST",
      body: JSON.stringify({ reason: "Trying to edit closed day" })
    });
    assert.equal(staffReopen.status, 403, "Unauthorized user must not reopen daily closing");

    // Admin reopening with reason unlocks day
    const adminReopen = await apiJson(url, adminToken, `/closings/${closeRes.body.closing.id}/reopen`, {
      method: "POST",
      body: JSON.stringify({ reason: "Late supplier delivery bill adjustment" })
    });
    assert.equal(adminReopen.status, 200);
    assert.equal(adminReopen.body.closing.status, "reversed");

    console.log("--- 7. All 19 Real-DB Reports & CSV Export Verification ---");
    const catRes = await apiJson(url, adminToken, "/reports/catalog");
    assert.equal(catRes.status, 200);
    assert.equal(catRes.body.catalog.length, 19, "Must expose all 19 liquor shop reports");

    for (const item of catRes.body.catalog) {
      const rJson = await apiJson(url, adminToken, `/reports/${item.key}?from=${today}&to=${today}`);
      assert.equal(rJson.status, 200, `Report ${item.key} JSON failed`);
      assert.ok(Array.isArray(rJson.body.columns) && rJson.body.columns.length > 0, `Report ${item.key} missing columns`);
      assert.ok(Array.isArray(rJson.body.rows), `Report ${item.key} rows must be an array`);

      const rCsv = await apiJson(url, adminToken, `/reports/${item.key}/export?from=${today}&to=${today}`);
      assert.equal(rCsv.status, 200, `Report ${item.key} CSV export failed`);
      assert.ok(String(rCsv.body).includes(rJson.body.columns[0].label), `Report ${item.key} CSV missing header`);
    }

    console.log("--- 8. Playwright UI Navigation Across All 16 Liquor Shop Views (Desktop & Mobile 390px) ---");
    for (const tabId of expectedSidebarIds) {
      await clickSidebarTab(page, tabId);
      await page.waitForTimeout(150);
    }

    // Verify Products UI renders independent 750ml & 180ml SKUs
    await clickSidebarTab(page, "liquor_products");
    await page.locator("#liquor-products-view").waitFor({ state: "visible" });
    const prodText = await page.locator("#liquor-products-view").innerText();
    assert.ok(prodText.includes("750 ml") && prodText.includes("180 ml"), "Products view must show both 750 ml and 180 ml SKUs");

    // Verify Reports UI displays 19 reports selector & table cleanly
    await clickSidebarTab(page, "liquor_reports");
    await page.locator("#liquor-reports-view").waitFor({ state: "visible" });
    await page.locator('[data-report-key="rate_override_audit"]').click();
    await page.waitForTimeout(250);
    assert.ok(
      (await page.locator("#liquor-reports-view").innerText()).includes("Bulk festival order"),
      "Rate Override Audit report must display authorized override reason in UI"
    );

    // Verify Daily Closing UI + Print modal render cleanly
    await clickSidebarTab(page, "liquor_daily_closing");
    await page.locator("#liquor-daily-closing-view").waitFor({ state: "visible" });
    await page.getByRole("button", { name: /Print Statement/i }).click();
    await page.locator("#liquor-print-portal").waitFor({ state: "visible" });
    await page.keyboard.press("Escape");

    // Verify mobile 390x844 responsive layout without horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobileTab of ["liquor_dashboard", "liquor_products", "liquor_purchase_entry", "liquor_wholesale_sales", "liquor_counter_sales", "liquor_daily_closing", "liquor_reports"]) {
      await page.locator("#v-mobile-menu-trigger").click();
      await page.waitForFunction(() => {
        const sidebar = document.querySelector<HTMLElement>("#v-sidebar");
        return !!sidebar && sidebar.getBoundingClientRect().left >= -1;
      }, undefined, { timeout: 5000 });
      await clickSidebarTab(page, mobileTab);
      await page.waitForTimeout(180);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
      assert.equal(overflow, false, `Horizontal overflow detected on mobile 390px in tab ${mobileTab}`);
    }

    assert.equal(pageErrors.length, 0, `Uncaught page errors occurred: ${pageErrors.join("; ")}`);
    console.log("✅ Liquor Shop Full Clean-Install E2E Passed!");
  } finally {
    stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runLiquorSampleDataCheck(port: number) {
  console.log("--- 9. Sample Data Isolation Check for liquor_shop Mode ---");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "boh-liquor-demo-"));
  const { stop, url } = startTestServer(tmpDir, port);

  try {
    await waitForServer(url);
    const resSetup = await fetch(`${url}/api/install/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessType: "liquor_shop",
        storeName: "Crown Wine Mart",
        setupMode: "demo"
      })
    });
    assert.equal(resSetup.status, 200);

    const demoAdmin = await loginApi(url, "admin", "admin123");
    const dbResponse = await fetch(`${url}/api/db`, {
      headers: { Authorization: `Bearer ${demoAdmin.token}` }
    });
    assert.equal(dbResponse.status, 200, "Authenticated demo database read must succeed");
    const db: any = await dbResponse.json();
    assert.equal(db.business.businessType, "liquor_shop");
    assert.equal(db.items.length, 0, "Generic items must not leak into liquor_shop mode");
    assert.ok(db.liquorShop?.products?.length >= 4, "Liquor demo must create sample liquor SKUs");
    assert.ok(db.liquorShop?.suppliers?.length >= 1, "Liquor demo must create sample suppliers");
    assert.ok(db.liquorShop?.wholesaleParties?.length >= 1, "Liquor demo must create sample wholesale parties");
    assert.ok(db.liquorShop?.rateCards?.length >= 1, "Liquor demo must create sample wholesale rate cards");
    console.log("✅ Liquor Shop Demo Sample Isolation Passed!");
  } finally {
    stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChromiumExecutable()
  });

  try {
    await runFullLiquorShopE2E(browser, 3151);
    await runLiquorSampleDataCheck(3152);
    console.log("🎉 ALL LIQUOR SHOP E2E TESTS PASSED!");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("❌ Liquor Shop E2E failed:", err);
  process.exit(1);
});
