import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const tmpRestRoot = fs.mkdtempSync(path.join(os.tmpdir(), "boh-e2e-rest-"));
const tmpRetailRoot = fs.mkdtempSync(path.join(os.tmpdir(), "boh-e2e-retail-"));

process.env.ELECTRON_ENV = "1";
process.env.NODE_ENV = "development";
process.env.DISABLE_HMR = "true";
process.env.ELECTRON_USER_DATA = tmpRestRoot;
process.env.PORT = "3112";

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
  ];
  return candidates.find((p) => fs.existsSync(p));
}

// Minimal valid 1x1 PNG buffer for Hard Copy Bill Scanner file upload
const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

async function verifyRestaurantSuite(baseUrl: string, browser: any) {
  console.log("--- Starting Restaurant Architecture E2E Suite ---");
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err: Error) => {
    if (!err.message.includes("WebSocket closed without opened")) {
      pageErrors.push(err.message);
    }
  });
  page.on("console", (msg: any) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!text.includes("WebSocket") && !text.includes("24678")) {
        consoleErrors.push(text);
      }
    }
  });

  // Intercept AI Quota & AI Invoice Scan endpoints so we deterministically test the Hard Copy Scan UI
  await page.route("**/api/ai/quota-status", async (route: any) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ available: true, remaining: 50 })
    });
  });

  await page.route("**/api/ai/parse-invoice", async (route: any) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        invoice: {
          supplierName: "Metro Chef Wholesale",
          supplierGstin: "27AABCM1234F1Z5",
          invoiceNumber: "MCW-9042",
          invoiceDate: "2026-12-08",
          subtotal: 1200,
          taxAmount: 0,
          grandTotal: 1200,
          items: [
            {
              name: "Amul Fresh Cream 1L",
              hsn: "0401",
              quantity: 4,
              unit: "LTR",
              rate: 200,
              discount: 0,
              gstRate: 0,
              taxableAmount: 800,
              totalAmount: 800,
              trackStock: true
            },
            {
              name: "Chef Cotton Apron Expense",
              hsn: "6211",
              quantity: 2,
              unit: "PCS",
              rate: 200,
              discount: 0,
              gstRate: 0,
              taxableAmount: 400,
              totalAmount: 400,
              trackStock: true
            }
          ]
        }
      })
    });
  });

  try {
    // 1. Fresh Install in Restaurant & Cafe Mode
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Restaurant/i }).first().click();
    await page.locator('input[placeholder*="Restaurant"]').fill("Royal Spice Bistro");
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    // Login as Admin
    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();
    await page.locator("#sidebar-tables-btn").waitFor({ state: "visible", timeout: 15000 });

    // Seed default tables T-1 to T-6 if not already pre-seeded during install
    await page.locator("#sidebar-tables-btn").click();
    const seedTablesBtn = page.getByRole("button", { name: /Load 6 Sample Tables/i });
    if (await seedTablesBtn.isVisible().catch(() => false)) {
      await seedTablesBtn.click();
    }
    await page.getByText("T-1", { exact: true }).waitFor({ state: "visible", timeout: 10000 });

    // 2. Configure Multi-Kitchen Thermal Printers & Multi-Waiter LAN Access in Settings
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#settings-kitchen-printers-card").waitFor({ state: "visible" });
    await page.locator("#kitchen-printer-input-0").fill("Printer-Indian-80mm");
    await page.locator("#kitchen-printer-input-4").fill("Printer-Bar-58mm");
    const lanToggle = page.locator("#settings-lan-waiter-toggle");
    if (!(await lanToggle.isChecked())) {
      await lanToggle.check();
    }
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/business") && r.request().method() === "POST"),
      page.locator("#save-kitchen-printers-btn").click()
    ]);

    // Check /api/server-info endpoint & persistence across reload
    const serverInfo = await page.evaluate(async () => (await fetch("/api/server-info")).json());
    assert.ok(serverInfo.port, "server-info must expose active port");
    assert.ok(Array.isArray(serverInfo.lanUrls), "server-info must expose lanUrls array");

    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#settings-kitchen-printers-card").waitFor({ state: "visible" });
    assert.equal(await page.locator("#kitchen-printer-input-0").inputValue(), "Printer-Indian-80mm");
    assert.equal(await page.locator("#kitchen-printer-input-4").inputValue(), "Printer-Bar-58mm");
    assert.equal(await page.locator("#settings-lan-waiter-toggle").isChecked(), true);
    console.log("Step 2 passed: Kitchen Printers & LAN Waiter Wi-Fi settings persisted.");

    // 3. Create Menu Dish, Direct-Sell Drink, and Purchase Stock Item in ItemsView
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#rest-tab-menu-dishes").waitFor({ state: "visible" });

    // 3a. Create Menu Dish (NO stock tracking)
    await page.locator("#add-item-btn").click();
    await page.locator("#modal-item-role-menu_dish").click();
    await page.locator("#modal-item-name").fill("Royal Paneer Masala");
    await page.locator("#modal-item-station").fill("Indian Kitchen");
    await page.locator("#modal-item-sale-price").fill("280");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/items") && r.request().method() === "POST"),
      page.locator("#save-item-modal-btn").click()
    ]);
    await page.getByText("Royal Paneer Masala").waitFor({ state: "visible" });

    // 3b. Create Direct-Sell Bottled Drink (trackStock: true, stock 10)
    await page.locator("#add-item-btn").click();
    await page.locator("#modal-item-role-direct_sell").click();
    await page.locator("#modal-item-name").fill("Craft Soda Bottle");
    await page.locator("#modal-item-station").fill("Cafe / Beverage");
    await page.locator("#modal-item-sale-price").fill("60");
    await page.locator("#modal-item-stock-qty").fill("10");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/items") && r.request().method() === "POST"),
      page.locator("#save-item-modal-btn").click()
    ]);
    await page.getByText("Craft Soda Bottle").waitFor({ state: "visible" });

    // 3c. Create Purchase-Only Ingredient (trackStock: true, hidden from Menu)
    await page.locator("#add-item-btn").click();
    await page.locator("#modal-item-role-purchase_item").click();
    await page.locator("#modal-item-name").fill("Raw Paneer Block");
    await page.locator("#modal-item-unit").selectOption("KGS");
    await page.locator("#modal-item-purchase-price").fill("320");
    await page.locator("#modal-item-stock-qty").fill("5");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/items") && r.request().method() === "POST"),
      page.locator("#save-item-modal-btn").click()
    ]);

    // Verify Separation in ItemsView Tabs
    await page.locator("#rest-tab-menu-dishes").click();
    assert.equal(await page.getByText("Raw Paneer Block").count(), 0, "Purchase item must NOT appear in Menu Dishes tab");

    const dbAfterItems = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const dishItem = dbAfterItems.items.find((i: any) => i.name === "Royal Paneer Masala");
    const directItem = dbAfterItems.items.find((i: any) => i.name === "Craft Soda Bottle");
    const purchaseItem = dbAfterItems.items.find((i: any) => i.name === "Raw Paneer Block");
    assert.equal(dishItem.trackStock, false);
    assert.equal(dishItem.itemRole, "menu_dish");
    assert.equal(directItem.trackStock, true);
    assert.equal(directItem.itemRole, "direct_sell");
    assert.equal(purchaseItem.trackStock, true);
    assert.equal(purchaseItem.itemRole, "purchase_item");

    // Verify Menu Dishes row renders NO stock counter for menu_dish and renders Pack Stock for direct_sell
    assert.equal(await page.locator(`#item-row-${dishItem.id}-quantity`).count(), 0, "Menu dish must not render any stock counter");
    const directRowText = await page.locator(`#item-row-${directItem.id}-quantity`).innerText();
    assert.match(directRowText, /Pack Stock:\s*10/i);

    await page.locator("#rest-tab-purchase-stock").click();
    await page.getByText("Raw Paneer Block").waitFor({ state: "visible" });
    console.log("Step 3 passed: Menu dish vs Direct-sell vs Purchase stock separation verified.");

    // 4. Verify Purchase Item is EXCLUDED from Restaurant Sales POS, INCLUDED in Purchases, and Purchase increments stock
    await page.locator("#sidebar-sales-btn").click();
    await page.locator("#pos-terminal-root").waitFor({ state: "visible" });
    assert.equal(await page.getByText("Raw Paneer Block").count(), 0, "Purchase item must NOT appear in Restaurant Sales POS catalog");
    await page.locator("#pos-barcode-scanner-input").fill("Raw Paneer Block");
    await page.locator("#pos-barcode-scanner-input").press("Enter");
    assert.equal(await page.locator("tbody tr").count(), 0, "Scanning purchase_item name in Sales POS must NOT add it to sales cart");

    // Record a Purchase Bill for +5 KGS Raw Paneer Block
    await page.locator("#sidebar-purchases-btn").click();
    await page.locator("#pos-terminal-root").waitFor({ state: "visible" });
    await page.locator("#pos-invoice-number-input").waitFor({ state: "visible" });
    await page.locator("#pos-invoice-number-input").fill("SUP-INV-101");
    await page.getByText("Raw Paneer Block").click();
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    await page.locator("tbody tr").first().locator('input[type="number"]').first().fill("5");
    await page.getByRole("button", { name: /Cash \[F5\]/i }).click();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/invoices") && r.request().method() === "POST"),
      page.locator("#pos-checkout-btn").click()
    ]);

    const dbAfterPurchase = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const paneerAfterPur = dbAfterPurchase.items.find((i: any) => i.id === purchaseItem.id);
    assert.equal(paneerAfterPur.stockQuantity, 10, "Purchase bill must increment Raw Paneer Block stock from 5 to 10");

    const closePurPreview = page.locator('button[title="Close Preview"]');
    if (await closePurPreview.isVisible({ timeout: 2000 }).catch(() => false)) {
      await closePurPreview.click();
    }

    // 5. Kitchen Stock Issue & Reversal in ItemsView
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#rest-tab-stock-issue").click();
    await page.locator("#issue-stock-item-select").selectOption(purchaseItem.id);
    await page.locator("#issue-stock-qty-input").fill("3");
    await page.locator("#issue-stock-station-select").selectOption("Indian Kitchen");
    await page.locator("#issue-stock-notes-input").fill("Dinner prep batch");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/kitchen-consumptions") && r.request().method() === "POST"),
      page.locator("#issue-stock-submit-btn").click()
    ]);

    let dbAfterIssue = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(dbAfterIssue.items.find((i: any) => i.id === purchaseItem.id).stockQuantity, 7, "Kitchen Stock Issue must deduct stock 10 -> 7");
    const issueId = dbAfterIssue.kitchenConsumptions[0].id;

    // Reverse that Kitchen Stock Issue -> restores to 10
    await page.locator(`#reverse-issue-${issueId}-btn`).click();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes(`/api/kitchen-consumptions/${issueId}`) && r.request().method() === "DELETE"),
      page.getByRole("button", { name: /Reverse & Restore/i }).click()
    ]);
    dbAfterIssue = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(dbAfterIssue.items.find((i: any) => i.id === purchaseItem.id).stockQuantity, 10, "Reversing issue must restore stock to 10");

    // Re-issue 2 KGS -> stock becomes 8
    await page.locator("#issue-stock-item-select").selectOption(purchaseItem.id);
    await page.locator("#issue-stock-qty-input").fill("2");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/kitchen-consumptions") && r.request().method() === "POST"),
      page.locator("#issue-stock-submit-btn").click()
    ]);
    dbAfterIssue = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    assert.equal(dbAfterIssue.items.find((i: any) => i.id === purchaseItem.id).stockQuantity, 8);
    console.log("Step 4 & 5 passed: Purchase increment + Kitchen Stock Issue deduction & reversal verified.");

    // 6. Hard-Copy Purchase Bill Scan Stockable Toggle & Role Persistence
    await page.locator("#sidebar-purchases-btn").click();
    await page.getByRole("button", { name: /Scan Bill/i }).waitFor({ state: "visible" });
    await page.getByRole("button", { name: /Scan Bill/i }).click();

    await page.locator('#scan-bill-file-input').setInputFiles({
      name: "supplier-bill.png",
      mimeType: "image/png",
      buffer: Buffer.from(PNG_1X1_BASE64, "base64")
    });
    // Click modal Scan Bill button to extract mocked bill
    await page.getByRole("button", { name: /^Scan Bill$/i }).last().click();

    await page.locator("#scan-all-stockable-btn").waitFor({ state: "visible" });
    // Item 0 stays stockable (purchase_item), Item 1 unchecked -> becomes menu_dish / Non-Stock Expense
    assert.equal(await page.locator("#scan-item-0-stockable").isChecked(), true);
    assert.equal(await page.locator("#scan-item-1-stockable").isChecked(), true);
    await page.locator("#scan-item-1-stockable").uncheck();
    assert.equal(await page.locator("#scan-item-1-stockable").isChecked(), false);
    assert.equal(await page.locator("#scan-item-1-role").inputValue(), "menu_dish");

    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/items") && r.request().method() === "POST"),
      page.getByRole("button", { name: /Confirm Details & Load into Bill/i }).click()
    ]);

    await page.getByRole("button", { name: /Cash/i }).first().click();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/invoices") && r.request().method() === "POST"),
      page.locator("#pos-checkout-btn").click()
    ]);

    const dbAfterScan = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const creamItem = dbAfterScan.items.find((i: any) => i.name === "Amul Fresh Cream 1L");
    const apronItem = dbAfterScan.items.find((i: any) => i.name === "Chef Cotton Apron Expense");
    assert.ok(creamItem, "Scanned stockable item must be saved");
    assert.equal(creamItem.trackStock, true);
    assert.equal(creamItem.itemRole, "purchase_item");
    assert.equal(creamItem.stockQuantity, 4, "Scanned stockable item must add +4 stock on purchase save");

    assert.ok(apronItem, "Scanned non-stockable item must be saved");
    assert.equal(apronItem.trackStock, false, "Unchecked stockable item must save with trackStock: false");
    assert.equal(apronItem.stockQuantity, 0, "Unchecked stockable item must keep stockQuantity 0");
    console.log("Step 6 passed: Hard-copy Purchase Bill Scan Stockable toggle & role persistence verified.");

    const closeScanPreview = page.locator('button[title="Close Preview"]');
    if (await closeScanPreview.isVisible({ timeout: 2000 }).catch(() => false)) {
      await closeScanPreview.click();
    }

    // 7. Share Waiter Menu Modal Check
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#share-waiter-menu-btn").click();
    await page.locator("#share-waiter-menu-modal").waitFor({ state: "visible" });
    const modalText = await page.locator("#share-waiter-menu-modal").innerText();
    const textareaVal = await page.locator("#share-waiter-menu-modal textarea").inputValue();
    const fullText = modalText + " " + textareaVal;
    assert.ok(fullText.includes("Royal Paneer Masala"), "Share Menu must include menu dishes");
    assert.ok(!fullText.includes("Raw Paneer Block"), "Share Menu must exclude purchase_item ingredients");
    await page.locator("#share-waiter-menu-modal").getByRole("button").first().click();

    // 8. Create Waiter Account & Verify RBAC + Waiter Order + Table Retention + Multi-Kitchen Delta KOT
    await page.locator("#sidebar-access_control-btn").click();
    await page.locator("#access-new-name").fill("Rohan Waiter");
    await page.locator("#access-new-user").fill("waiter1");
    await page.locator("#access-new-password").fill("waiter123");
    await page.locator("#access-new-role").selectOption("waiter");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/users") && r.request().method() === "POST"),
      page.locator("#access-submit-user-btn").click()
    ]);
    await page.getByText("@waiter1").waitFor({ state: "visible" });

    // Logout Admin & Login as Waiter
    await page.locator('button[title="Logout"]').click();
    await page.locator("#auth-input-username").waitFor({ state: "visible" });
    await page.locator("#auth-input-username").fill("waiter1");
    await page.locator("#auth-input-password").fill("waiter123");
    await page.locator("#auth-submit-btn").click();

    // Waiter must land directly on Tables view & have restricted sidebar
    await page.getByText("Restaurant Table Management").waitFor({ state: "visible", timeout: 15000 });
    assert.equal(await page.locator("#sidebar-settings-btn").count(), 0, "Waiter must NOT see Settings");
    assert.equal(await page.locator("#sidebar-purchases-btn").count(), 0, "Waiter must NOT see Purchases");
    assert.equal(await page.locator("#sidebar-reports-btn").count(), 0, "Waiter must NOT see Reports");
    assert.equal(await page.locator("#sidebar-access_control-btn").count(), 0, "Waiter must NOT see Access Control");
    assert.equal(await page.locator("#sidebar-parties-btn").count(), 0, "Waiter must NOT see Parties");
    assert.ok((await page.locator("#sidebar-items-btn").innerText()).includes("Menu Card"), "Waiter Items label should show Menu Card");

    // Waiter takes order on T-1
    const t1Card = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await t1Card.getByRole("button", { name: /Take Order/i }).click();
    await page.locator("#pos-terminal-root").waitFor({ state: "visible" });
    await page.locator("#waiter-pos-restriction-banner").waitFor({ state: "visible" });
    assert.equal(await page.locator("#pos-checkout-btn").count(), 0, "Waiter must NOT have Final Bill Settlement button");

    // Waiter adds 2x Royal Paneer Masala (Indian Kitchen) + 1x Craft Soda Bottle (Cafe / Beverage)
    await page.locator("#pos-barcode-scanner-input").fill("Royal Paneer Masala");
    await page.locator("#pos-barcode-scanner-input").press("Enter");
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    await page.locator("tbody tr").first().locator("button").nth(1).click(); // qty 2

    await page.locator("#pos-barcode-scanner-input").fill("Craft Soda Bottle");
    await page.locator("#pos-barcode-scanner-input").press("Enter");
    await page.locator("tbody tr").nth(1).waitFor({ state: "visible" });

    // Save to Table -> confirm retention
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/tables/item") && r.request().method() === "POST"),
      page.locator("#pos-save-table-btn").click()
    ]);
    assert.equal(await page.locator("tbody tr").count(), 2, "Rows stay retained after Save to Table");

    // Mock window.print so Print KOT never blocks
    await page.evaluate(() => {
      window.print = () => {};
    });

    // Dispatch Multi-Kitchen KOT -> expects 2 separate kitchen slips (Indian Kitchen + Cafe / Beverage)
    await page.locator("#pos-print-kot-btn").click();
    await page.locator("#kot-print-modal-root").waitFor({ state: "visible" });
    assert.equal(await page.locator('[data-kot-station="Indian Kitchen"]').count(), 1);
    assert.equal(await page.locator('[data-kot-station="Cafe / Beverage"]').count(), 1);
    const kotModalText = await page.locator("#kot-print-modal-root").innerText();
    assert.ok(kotModalText.includes("Printer-Indian-80mm"), "Indian Kitchen slip must show configured printer");
    assert.ok(kotModalText.includes("Printer-Bar-58mm"), "Cafe/Beverage slip must show configured printer");

    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/tables/item") && r.request().method() === "POST"),
      page.locator("#kot-print-all-btn").click()
    ]);
    await page.getByText(/Dispatched 2 Kitchen KOT slip/i).waitFor({ state: "visible" });
    await page.locator("#kot-close-btn").click();

    // Add 1 more Royal Paneer Masala -> Open Print KOT -> Delta KOT must show ONLY 1x Royal Paneer Masala on Indian Kitchen
    await page.locator("tbody tr").nth(0).locator("button").nth(1).click(); // qty 3
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/tables/item") && r.request().method() === "POST"),
      page.locator("#pos-print-kot-btn").click()
    ]);
    await page.locator("#kot-print-modal-root").waitFor({ state: "visible" });
    await page.locator("#kot-mode-delta-btn").waitFor({ state: "visible" });
    assert.equal(await page.locator('[data-kot-station="Indian Kitchen"]').count(), 1);
    assert.equal(await page.locator('[data-kot-station="Cafe / Beverage"]').count(), 0, "Delta KOT should exclude unchanged Bar station");
    const deltaStationText = await page.locator('[data-kot-station="Indian Kitchen"]').innerText();
    assert.match(deltaStationText, /1\s+ROYAL PANEER MASALA/i, "Delta KOT quantity must be 1 for newly added Paneer Masala");

    // Toggle to Full Order -> both stations appear
    await page.locator("#kot-mode-full-btn").click();
    assert.equal(await page.locator('[data-kot-station="Cafe / Beverage"]').count(), 1);
    await page.locator("#kot-mode-delta-btn").click();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/tables/item") && r.request().method() === "POST"),
      page.locator("#kot-print-all-btn").click()
    ]);
    await page.locator("#kot-close-btn").click();

    // Switch back to Admin / Cashier and settle T-1
    await page.locator('button[title="Logout"]').click();
    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();

    await page.locator("#sidebar-tables-btn").waitFor({ state: "visible" });
    await page.locator("#sidebar-tables-btn").click();
    const t1ForCashier = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await t1ForCashier.getByText(/Waiter: Rohan Waiter/i).waitFor({ state: "visible" });
    await t1ForCashier.getByText(/3 KOT/i).waitFor({ state: "visible" });
    await t1ForCashier.getByRole("button", { name: /View Order \/ Bill/i }).click();

    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("tbody tr").count(), 2, "Cashier must see complete retained Waiter order");

    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/invoices") && r.request().method() === "POST"),
      page.locator("#pos-checkout-btn").click()
    ]);
    await page.waitForTimeout(500);

    const dbAfterSettlement = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const lastSale = dbAfterSettlement.invoices[dbAfterSettlement.invoices.length - 1];
    assert.equal(lastSale.waiterName, "Rohan Waiter", "Settled bill must retain waiter attribution");
    assert.equal(dbAfterSettlement.items.find((i: any) => i.id === directItem.id).stockQuantity, 9, "Direct-sell drink stock must auto-deduct 10 -> 9 on sale");
    assert.equal(dbAfterSettlement.items.find((i: any) => i.id === dishItem.id).stockQuantity, 0, "Menu dish must NEVER deduct stock");
    assert.equal(dbAfterSettlement.items.find((i: any) => i.id === purchaseItem.id).stockQuantity, 8, "Purchase item stock must remain at 8");

    const settledTable = dbAfterSettlement.tables.find((t: any) => t.id === "tbl_1");
    assert.equal(settledTable.status, "cleaning");
    assert.equal((settledTable.sentKotItems || []).length, 0);

    // Mark T-1 Cleaned
    const closePreview = page.locator('button[title="Close Preview"]');
    if (await closePreview.isVisible().catch(() => false)) {
      await closePreview.click();
    }
    await page.locator("#sidebar-tables-btn").click();
    const t1Cleaning = page.locator("div.rounded-2xl").filter({ has: page.getByText("T-1", { exact: true }) }).first();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/tables") && r.request().method() === "POST"),
      t1Cleaning.getByRole("button", { name: /Mark Cleaned/i }).click()
    ]);
    await t1Cleaning.getByText(/available/i).waitFor({ state: "visible" });

    assert.deepEqual(pageErrors, [], `Restaurant suite page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `Restaurant suite console errors: ${consoleErrors.join("; ")}`);
    console.log("Step 7 & 8 passed: Waiter RBAC, Multi-Kitchen Delta KOT, Table Retention & Cashier Settlement verified.");
  } finally {
    await context.close();
  }
}

async function verifyRetailRegression(baseUrl: string, browser: any) {
  console.log("--- Starting Retail/Kirana Regression E2E Suite ---");
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const page = await context.newPage();

  const pageErrors: string[] = [];
  page.on("pageerror", (err: Error) => {
    if (!err.message.includes("WebSocket closed without opened")) {
      pageErrors.push(err.message);
    }
  });

  try {
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Kirana/i }).first().click();
    await page.locator('input[type="text"]').first().fill("Patel Supermart");
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/install/setup") && r.request().method() === "POST"),
      page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click()
    ]);

    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 25000 });
    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();
    await page.locator("#sidebar-items-btn").waitFor({ state: "visible", timeout: 25000 });

    // Create standard retail item
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#add-item-btn").click();
    await page.locator("#modal-item-name").fill("Tata Salt 1kg");
    await page.locator("#modal-item-sale-price").fill("28");
    await page.locator("#modal-item-stock-qty").fill("20");
    await page.locator("#save-item-modal-btn").click();
    await page.getByText("Tata Salt 1kg").waitFor({ state: "visible" });

    // Update sale/purchase price via API or edit modal cleanly — verify Purchase & Sale
    const dbInit = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const salt = dbInit.items.find((i: any) => i.name === "Tata Salt 1kg");
    assert.ok(salt);
    await page.evaluate(async (it: any) => {
      await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...it, purchasePrice: 20, salePrice: 28 })
      });
    }, salt);
    await page.reload({ waitUntil: "networkidle" });

    // Purchase +10 -> 30
    await page.locator("#sidebar-purchases-btn").click();
    await page.locator("#pos-invoice-number-input").waitFor({ state: "visible" });
    await page.locator("#pos-invoice-number-input").fill("PUR-RET-101");
    await page.locator("#pos-barcode-scanner-input").fill("Tata Salt 1kg");
    await page.locator("#pos-barcode-scanner-input").press("Enter");
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    await page.locator("tbody tr").first().locator('input[type="number"]').first().fill("10");
    await page.getByRole("button", { name: /Cash \[F5\]/i }).click();
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/invoices") && r.request().method() === "POST"),
      page.locator("#pos-checkout-btn").click()
    ]);

    const closeRetailPreview = page.locator('button[title="Close Preview"]');
    await closeRetailPreview.waitFor({ state: "visible", timeout: 10000 });
    await closeRetailPreview.click();

    // Sale -4 -> 26
    await page.locator("#sidebar-sales-btn").click();
    await page.locator("#pos-barcode-scanner-input").fill("Tata Salt 1kg");
    await page.locator("#pos-barcode-scanner-input").press("Enter");
    await page.locator("tbody tr").first().waitFor({ state: "visible" });
    await page.locator("tbody tr").first().locator('input[type="number"]').first().fill("4");
    await Promise.all([
      page.waitForResponse((r: any) => r.url().includes("/api/invoices") && r.request().method() === "POST"),
      page.locator("#pos-checkout-btn").click()
    ]);

    const dbFinal = await page.evaluate(async () => (await fetch("/api/db", { cache: "no-store" })).json());
    const finalSalt = dbFinal.items.find((i: any) => i.id === salt.id);
    assert.equal(finalSalt.stockQuantity, 26, "Retail purchase (+10) & sale (-4) must leave 20 + 10 - 4 = 26 stock");
    assert.deepEqual(pageErrors, [], `Retail regression errors: ${pageErrors.join("; ")}`);
    console.log("Retail Regression Suite passed cleanly!");
  } finally {
    await context.close();
  }
}

async function startIsolatedChildServer(port: number, userDataDir: string) {
  const child = spawn(
    "npx",
    ["tsx", "-e", `import('./server.js').then(m => m.startServer(${port}))`],
    {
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
    }
  );
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${url}/api/db`);
      if (r.ok) return child;
    } catch {}
    await new Promise((res) => setTimeout(res, 400));
  }
  try {
    if (child.pid) process.kill(-child.pid, "SIGKILL");
  } catch {}
  throw new Error(`Child server on port ${port} failed to boot in time`);
}

async function run() {
  const { startServer } = await import("../server.js");
  const serverInfo = await startServer(3112);
  const restUrl = `http://127.0.0.1:${serverInfo.port}`;
  console.log(`Restaurant test server running at ${restUrl}`);

  const executablePath = resolveChromiumExecutable();
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  let retailChild: any = null;

  try {
    await verifyRestaurantSuite(restUrl, browser);

    retailChild = await startIsolatedChildServer(3113, tmpRetailRoot);
    const retailUrl = "http://127.0.0.1:3113";
    console.log(`Retail test server running at ${retailUrl}`);
    await verifyRetailRegression(retailUrl, browser);

    console.log("\nALL RESTAURANT ARCHITECTURE & RETAIL REGRESSION E2E TESTS PASSED!");
  } finally {
    if (retailChild) {
      try {
        if (retailChild.pid) process.kill(-retailChild.pid, "SIGKILL");
      } catch {
        retailChild.kill("SIGKILL");
      }
    }
    await browser.close();
    fs.rmSync(tmpRestRoot, { recursive: true, force: true });
    fs.rmSync(tmpRetailRoot, { recursive: true, force: true });
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("E2E SUITE FAILED:", err);
    fs.rmSync(tmpRestRoot, { recursive: true, force: true });
    fs.rmSync(tmpRetailRoot, { recursive: true, force: true });
    process.exit(1);
  });
