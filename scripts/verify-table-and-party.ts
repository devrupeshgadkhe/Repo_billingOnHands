import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { sanitizeRestaurantTable, restoreRunningLinesFromTable } from "../src/utils/tableOrderUtils.js";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "boh-verify-"));
process.env.ELECTRON_ENV = "1";
process.env.NODE_ENV = "development";
process.env.DISABLE_HMR = "true";
process.env.ELECTRON_USER_DATA = tmpRoot;
process.env.PORT = "3106";

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function run() {
  // Unit checks for table order sanitization & restoration
  const sanitizedOccupied = sanitizeRestaurantTable({
    id: "tbl_unit",
    tableNumber: "T-9",
    status: "occupied",
    runningItems: [
      { itemId: "i1", itemName: "Paneer Tikka", quantity: 2, customPrice: 250, discount: 0, gstRate: 5 }
    ],
    runningExtraCharges: [{ title: "Packing", amount: 20 }],
    runningNotes: "Less oil"
  });
  assert.equal(sanitizedOccupied.runningItems?.length, 1);
  assert.equal(sanitizedOccupied.runningExtraCharges?.length, 1);
  assert.equal(sanitizedOccupied.runningNotes, "Less oil");
  assert.ok((sanitizedOccupied.currentOrderTotal || 0) > 500);

  const sanitizedCleaned = sanitizeRestaurantTable({
    ...sanitizedOccupied,
    status: "available"
  });
  assert.equal(sanitizedCleaned.runningItems?.length, 0);
  assert.equal(sanitizedCleaned.currentOrderTotal, 0);

  const legacyRestored = restoreRunningLinesFromTable(
    {
      id: "tbl_3",
      tableNumber: "T-3",
      capacity: 4,
      status: "occupied",
      currentOrderTotal: 380,
      runningItemsSummary: "2x Paneer Chilli, 1x Veg Biryani"
    },
    []
  );
  assert.equal(legacyRestored.length, 2);
  assert.equal(legacyRestored[0].itemName, "Paneer Chilli");
  assert.equal(legacyRestored[0].quantity, 2);
  console.log("Unit assertions passed.");

  const { startServer } = await import("../server.js");
  const { port } = await startServer(3106);
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Isolated verification server started at ${baseUrl} (data dir: ${tmpRoot})`);

  const executablePath = resolveChromiumExecutable();
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on("pageerror", (err) => {
    if (!err.message.includes("WebSocket closed without opened")) {
      pageErrors.push(err.message);
    }
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!text.includes("WebSocket") && !text.includes("24678")) {
        consoleErrors.push(text);
      }
    }
  });

  try {
    // 1. Fresh install in Restaurant & Cafe mode
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Restaurant/i }).first().click();
    await page.locator('input[placeholder*="Restaurant"]').fill("Spice Garden Bistro");
    await page.locator("label", { hasText: /Load Sample Industry Items/i }).click();
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    // 2. Login
    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();

    await page.locator("#sidebar-tables-btn").waitFor({ state: "visible", timeout: 15000 });

    const apiDb = await page.evaluate(async () => {
      const r = await fetch("/api/db", { cache: "no-store" });
      return r.json();
    });
    assert.equal(apiDb.business.businessType, "restaurant");
    const dish1 = apiDb.items[0];
    const dish2 = apiDb.items[1] || apiDb.items[0];
    assert.ok(dish1, "Demo menu item 1 should exist");

    // 3. Open Tables -> Take Order on T-1
    await page.locator("#sidebar-tables-btn").click();
    await page.getByText("Restaurant Table Management").waitFor({ state: "visible" });
    const t1Card = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await t1Card.getByRole("button", { name: /Take Order/i }).click();

    await page.locator("#pos-terminal-root").waitFor({ state: "visible" });
    assert.equal(await page.locator("#pos-table-select").inputValue(), "tbl_1");

    // Add Dish 1 & Dish 2
    await page.locator("#pos-barcode-scanner-input").fill(dish1.name);
    await page.locator("#pos-barcode-scanner-input").press("Enter");
    await page.locator("tbody tr").first().waitFor({ state: "visible" });

    if (dish2.id !== dish1.id) {
      await page.locator("#pos-barcode-scanner-input").fill(dish2.name);
      await page.locator("#pos-barcode-scanner-input").press("Enter");
      await page.locator("tbody tr").nth(1).waitFor({ state: "visible" });
    } else {
      await page.locator("tbody tr").nth(0).locator("button").nth(1).click();
    }

    // Add Extra Charge + Notes
    await page.getByRole("button", { name: /Additional Charges/i }).click();
    await page.getByRole("button", { name: /Add Extra Charge/i }).click();
    await page.locator('input[placeholder="e.g. Delivery"]').fill("Service Charge");
    await page.locator('input[placeholder="₹"]').fill("40");
    await page.getByRole("button", { name: /\+ Add Bill Remarks/i }).click();
    await page.locator('textarea[placeholder*="Delivery terms"]').fill("Less spicy");

    const expectedRows = await page.locator("tbody tr").count();
    const expectedTotal = (await page.locator("#pos-grand-total-amount").innerText()).trim();
    assert.notEqual(expectedTotal, "₹0.00");

    // 4. Click Save to Table -> confirm cart does NOT clear right after save
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/tables/item") && r.request().method() === "POST"),
      page.getByRole("button", { name: /Save to Table/i }).click()
    ]);
    await page.waitForTimeout(800);
    assert.equal(await page.locator("tbody tr").count(), expectedRows, "Cart rows must stay visible right after Save to Table");
    assert.equal((await page.locator("#pos-grand-total-amount").innerText()).trim(), expectedTotal);
    const dbAfterSaveToTable = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const savedT1 = dbAfterSaveToTable.tables.find((t: any) => t.id === "tbl_1");
    assert.ok(savedT1.currentOrderInvoiceNumber, "Running table must retain its invoice number");
    assert.equal(savedT1.currentOrderDraft?.invoiceNumber, savedT1.currentOrderInvoiceNumber, "Draft and table invoice numbers must match");
    assert.equal(savedT1.currentOrderDraft?.notes, "Less spicy", "Invoice draft notes must persist with the table");

    // 5. Navigate back to Tables -> Click View Order / Bill on T-1 -> Verify full retention
    await page.locator("#sidebar-tables-btn").click();
    const t1Occupied = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await t1Occupied.getByText(/occupied/i).waitFor({ state: "visible" });
    await t1Occupied.getByRole("button", { name: /View Order \/ Bill/i }).click();

    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("tbody tr").count(), expectedRows, "Reopening T-1 must retain all rows");
    assert.equal((await page.locator("#pos-grand-total-amount").innerText()).trim(), expectedTotal, "Reopening T-1 must retain exact total");
    assert.equal(await page.locator('textarea[placeholder*="Delivery terms"]').inputValue(), "Less spicy");

    // 6. Reload browser page completely -> Reopen T-1 from Tables -> Verify still persisted on disk
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#sidebar-tables-btn").click();
    const t1AfterReload = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await t1AfterReload.getByRole("button", { name: /View Order \/ Bill/i }).click();
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("tbody tr").count(), expectedRows, "Reloading browser must still retain T-1 rows");
    assert.equal((await page.locator("#pos-grand-total-amount").innerText()).trim(), expectedTotal, "Reloading browser must retain exact total");

    // 7. Test selecting T-1 via POS table dropdown from a clean POS state & test Print KOT auto-save
    await page.locator("#sidebar-dashboard-btn").click();
    await page.locator("#sidebar-sales-btn").click();
    await page.locator("#pos-table-select").selectOption("tbl_1");
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("tbody tr").count(), expectedRows, "Selecting occupied T-1 via dropdown must load running items");
    assert.equal((await page.locator("#pos-grand-total-amount").innerText()).trim(), expectedTotal);

    // Increment row 0 qty and Print KOT -> should auto-save running items to T-1
    await page.locator("tbody tr").nth(0).locator("button").nth(1).click();
    const bumpedTotal = (await page.locator("#pos-grand-total-amount").innerText()).trim();
    assert.notEqual(bumpedTotal, expectedTotal);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/tables/item") && r.request().method() === "POST"),
      page.getByRole("button", { name: /Print KOT/i }).click()
    ]);
    await page.locator("#kot-close-btn").waitFor({ state: "visible" });
    await page.locator("#kot-close-btn").click();

    // Switch away & back to T-1 to confirm Print KOT persisted updated qty & total
    await page.locator("#sidebar-tables-btn").click();
    const t1AfterKot = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await t1AfterKot.getByRole("button", { name: /View Order \/ Bill/i }).click();
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    assert.equal((await page.locator("#pos-grand-total-amount").innerText()).trim(), bumpedTotal, "Print KOT should retain updated order total");

    // 8. Settle T-1 -> Verify table clears runningItems & moves to Needs Cleaning
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/invoices") && r.request().method() === "POST"),
      page.locator("#pos-checkout-btn").click()
    ]);
    await page.waitForTimeout(600);
    const dbAfterCheckout = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const t1Cleared = dbAfterCheckout.tables.find((t: any) => t.id === "tbl_1");
    assert.equal(t1Cleared.status, "cleaning");
    assert.equal((t1Cleared.runningItems || []).length, 0);
    assert.equal(t1Cleared.currentOrderTotal, 0);
    assert.equal(t1Cleared.currentOrderInvoiceNumber, undefined, "Settled table must clear its invoice number");
    assert.equal(t1Cleared.currentOrderDraft, undefined, "Settled table must clear its saved invoice draft");

    // Close print preview modal if open
    const closePreview = page.locator('button[title="Close Preview"]');
    if (await closePreview.isVisible().catch(() => false)) {
      await closePreview.click();
    }

    // 9. Test Create Party Drawer scrollability & button visibility on a short viewport (1280x560)
    await page.setViewportSize({ width: 1280, height: 560 });
    await page.locator("#sidebar-parties-btn").click();
    await page.locator("#add-party-btn").waitFor({ state: "visible" });
    await page.locator("#add-party-btn").click();

    await page.locator("#party-modal-drawer").waitFor({ state: "visible" });
    const scrollBody = page.locator("#party-modal-scroll-body");
    await scrollBody.waitFor({ state: "visible" });

    const scrollMetrics = await scrollBody.evaluate((el) => {
      const style = window.getComputedStyle(el);
      return {
        overflowY: style.overflowY,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight
      };
    });
    assert.ok(
      scrollMetrics.overflowY === "auto" || scrollMetrics.overflowY === "scroll",
      `Expected scrollable overflowY, got ${scrollMetrics.overflowY}`
    );
    assert.ok(
      scrollMetrics.scrollHeight > scrollMetrics.clientHeight,
      `Expected form body to overflow and scroll at 560px viewport height (scrollHeight=${scrollMetrics.scrollHeight}, clientHeight=${scrollMetrics.clientHeight})`
    );

    // Verify scrolling actually moves scrollTop
    await scrollBody.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const scrolledTop = await scrollBody.evaluate((el) => el.scrollTop);
    assert.ok(scrolledTop > 0, "Scroll body must scroll smoothly to bottom fields");

    // Verify Register Contact button is visible inside the 560px viewport AND has solid emerald styling
    const submitBtn = page.locator("#save-party-modal-btn");
    const submitBox = await submitBtn.boundingBox();
    assert.ok(submitBox, "Submit button bounding box must exist");
    assert.ok(submitBox.y >= 0 && submitBox.y + submitBox.height <= 560, `Submit button must fit inside 560px viewport without minimize/maximize (y=${submitBox.y}, h=${submitBox.height})`);
    const submitBg = await submitBtn.evaluate((el) => window.getComputedStyle(el).backgroundColor);
    assert.notEqual(submitBg, "rgba(0, 0, 0, 0)", "Submit button must have solid visible background color");

    // Submit a new party and confirm creation
    await page.locator("#modal-party-name").fill("Apex Hospitality Group");
    await page.locator("#modal-party-phone").fill("9876543210");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/parties") && r.request().method() === "POST"),
      submitBtn.click()
    ]);
    await page.locator("#party-modal-drawer").waitFor({ state: "hidden" });
    await page.getByText("Apex Hospitality Group").waitFor({ state: "visible" });

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join("; ")}`);
    console.log("ALL TABLE ORDER RETENTION & CREATE PARTY DRAWER SCROLL E2E CHECKS PASSED!");
  } finally {
    await browser.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("VERIFICATION FAILED:", err);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    process.exit(1);
  });
