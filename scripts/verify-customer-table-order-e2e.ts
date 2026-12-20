import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fork } from "node:child_process";
import { chromium } from "playwright";

async function runE2ETests() {
  console.log("=== Starting Table QR & Customer Order Isolation E2E Verification ===");

  // Keep the test hermetic: never read or overwrite the developer's data/db.json.
  const testUserData = fs.mkdtempSync(path.join(os.tmpdir(), "boh-customer-order-e2e-"));
  process.env.ELECTRON_ENV = "1";
  process.env.NODE_ENV = "development";
  process.env.DISABLE_HMR = "true";
  process.env.ELECTRON_USER_DATA = testUserData;

  const dbPath = path.join(testUserData, "data", "db.json");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db: any = {
    business: { name: "QR Test Restaurant", businessType: "restaurant", defaultBillingMode: "gst" },
    tables: [
      { id: "tbl_1", tableNumber: "T-1", section: "AC Dining", capacity: 4, status: "available", currentOrderTotal: 0, runningItems: [], kotHistory: [] },
      { id: "tbl_2", tableNumber: "T-2", section: "Main Hall", capacity: 4, status: "available", currentOrderTotal: 0, runningItems: [], kotHistory: [] }
    ],
    items: [
      {
        id: "dish_paneer",
        name: "Paneer Butter Masala",
        category: "Main Course",
        salePrice: 260,
        dietaryType: "veg",
        unit: "plate",
        stockQuantity: 100,
        minStockAlert: 5,
        hsn: "2106",
        purchasePrice: 150,
        gstRate: 5,
        isAvailable: true
      },
      {
        id: "dish_naan",
        name: "Butter Garlic Naan",
        category: "Breads",
        salePrice: 50,
        dietaryType: "veg",
        unit: "pcs",
        stockQuantity: 200,
        minStockAlert: 10,
        hsn: "2106",
        purchasePrice: 20,
        gstRate: 5,
        isAvailable: true
      }
    ],
    parties: [],
    invoices: []
  };
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), "utf8");

  const testPort = 3005;
  process.env.PORT = String(testPort);
  const child = fork(
    "-e",
    [`import("./server.ts").then(m => m.startServer(${testPort})).catch(err => { console.error(err); process.exit(1); })`],
    {
      cwd: process.cwd(),
      execArgv: ["--import", "tsx"],
      stdio: "inherit"
    }
  );

  const baseUrl = `http://localhost:${testPort}`;
  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const ping = await fetch(`${baseUrl}/api/public/table-menu?tableId=tbl_1`);
        if (ping.ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(ready, "Test server did not start within 10 seconds.");

    // Test 1: Public table menu API returns clean restaurant dishes without requiring auth
    console.log("1. Testing GET /api/public/table-menu?tableId=tbl_1...");
    const menuRes = await fetch(`${baseUrl}/api/public/table-menu?tableId=tbl_1`);
    assert.equal(menuRes.status, 200, `Expected 200, got ${menuRes.status}`);
    const menuData = await menuRes.json();
    assert.equal(menuData.success, true);
    assert.equal(menuData.table.tableNumber, "T-1");
    assert.ok(menuData.dishes.length >= 2, "Expected at least 2 dishes");
    console.log(`   ✓ Found ${menuData.dishes.length} dishes for Table ${menuData.table.tableNumber}`);

    // Test 2: Public table order API places order, generates KOT, and updates table status
    console.log("2. Testing POST /api/public/table-order...");
    const orderPayload = {
      tableId: "tbl_1",
      customerName: "Rupesh",
      notes: "Make it mild spicy",
      lines: [
        { itemId: "dish_paneer", itemName: "Paneer Butter Masala", price: 260, quantity: 2 },
        { itemId: "dish_naan", itemName: "Butter Garlic Naan", price: 50, quantity: 3 }
      ]
    };
    const orderRes = await fetch(`${baseUrl}/api/public/table-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderPayload)
    });
    assert.equal(orderRes.status, 200, `Expected 200, got ${orderRes.status}`);
    const orderData = await orderRes.json();
    assert.equal(orderData.success, true);
    assert.ok(orderData.kotNumber.startsWith("KOT-"), `Expected KOT- prefix, got ${orderData.kotNumber}`);
    assert.equal(orderData.currentOrderTotal, 260 * 2 + 50 * 3); // 520 + 150 = 670
    console.log(`   ✓ Order placed: ${orderData.kotNumber}, Table Total: ₹${orderData.currentOrderTotal}`);

    // Test 3: Verify the table in database is occupied with running order and KOT history
    console.log("3. Verifying updated table state in database...");
    const updatedDb = JSON.parse(fs.readFileSync(dbPath, "utf8"));
    const tbl1 = updatedDb.tables.find((t: any) => t.id === "tbl_1");
    assert.equal(tbl1.status, "occupied");
    assert.equal(tbl1.currentOrderTotal, 670);
    assert.ok(tbl1.kotHistory.length >= 1);
    assert.equal(tbl1.kotHistory[0].kotNumber, orderData.kotNumber);
    console.log(`   ✓ Table T-1 status: ${tbl1.status}, KOT: ${tbl1.kotHistory[0].kotNumber}`);

    // Test 4: Browser isolation verification
    console.log("4. Testing Browser Isolation: ?table=tbl_1 must render ONLY CustomerTableOrderView...");
    const possiblePaths = [
      "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell",
      "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
      process.env.CHROMIUM_PATH,
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/google-chrome"
    ].filter(Boolean) as string[];
    const chromiumExecutable = possiblePaths.find((p) => fs.existsSync(p));

    const browser = await chromium.launch({
      headless: true,
      executablePath: chromiumExecutable || undefined
    });
    const page = await browser.newPage();

    // Navigate to table QR link
    await page.goto(`${baseUrl}/?table=tbl_1`, { waitUntil: "networkidle" });

    // Must see Table Menu
    const pageText = await page.textContent("body");
    assert.ok(pageText?.includes("Table T-1"), "Page should show Table T-1");
    assert.ok(pageText?.includes("Paneer Butter Masala"), "Page should show menu dishes");

    // Must NOT see any ERP or Admin sidebar elements
    const hasSidebar = await page.$("#v-app-grid");
    assert.equal(hasSidebar, null, "ERP app grid must NOT be rendered on table order page!");
    const hasSettings = pageText?.includes("Database Factory Reset") || pageText?.includes("System Settings");
    assert.equal(hasSettings, false, "Admin settings must NOT be visible on table order page!");
    console.log("   ✓ Browser isolation verified: Zero ERP/Admin leakage on guest table menu.");

    // Test 5: Verify unauthenticated guest without ?table= is blocked by LoginView
    console.log("5. Testing Security: Unauthenticated guest accessing / is redirected to LoginView...");
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    await guestPage.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    const guestText = await guestPage.textContent("body");
    assert.ok(guestText?.includes("Sign In") || guestText?.includes("Login") || guestText?.includes("Username"), "Unauthenticated visitor must see LoginView");
    assert.equal(await guestPage.$("#v-app-grid"), null, "ERP grid must never be shown to unauthenticated guest");
    console.log("   ✓ Security verified: Guest cannot access ERP by altering URL.");
    await guestContext.close();

    await browser.close();
    console.log("=== All Table QR & Customer Order Isolation Tests PASSED! ===");
  } finally {
    child.kill("SIGTERM");
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise<void>(resolve => child.once("exit", () => resolve()));
    }
    fs.rmSync(testUserData, { recursive: true, force: true });
  }
}

runE2ETests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
