import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { inferDietaryType } from "../src/utils/dietaryUtils.js";

const tmpRestRoot = fs.mkdtempSync(path.join(os.tmpdir(), "boh-dietary-e2e-"));

process.env.ELECTRON_ENV = "1";
process.env.NODE_ENV = "development";
process.env.DISABLE_HMR = "true";
process.env.ELECTRON_USER_DATA = tmpRestRoot;
process.env.PORT = "3118";

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function verifyDietaryUnitLogic() {
  console.log("--- 1. Verifying inferDietaryType unit cases ---");
  assert.equal(inferDietaryType("Paneer Tikka Platter"), "veg", "Paneer Tikka Platter must be veg (not match latte)");
  assert.equal(inferDietaryType("Veg Crispy Platter"), "veg", "Veg Crispy Platter must be veg");
  assert.equal(inferDietaryType("Eggless Chocolate Truffle Cake"), "veg", "Eggless cake must be veg");
  assert.equal(inferDietaryType("Butter Chicken Masala"), "non_veg", "Butter Chicken must be non_veg");
  assert.equal(inferDietaryType("झिंगा मसाला"), "non_veg", "Marathi Jhinga Masala must be non_veg");
  assert.equal(inferDietaryType("सुरमई फ्राय"), "non_veg", "Marathi Surmai Fry must be non_veg");
  assert.equal(inferDietaryType("मटण बिर्याणी"), "non_veg", "Marathi Mutton Biryani must be non_veg");
  assert.equal(inferDietaryType("Egg Bhurji"), "egg", "Egg Bhurji must be egg");
  assert.equal(inferDietaryType("अंडा भुर्जी"), "egg", "Marathi Anda Bhurji must be egg");
  assert.equal(inferDietaryType("Paneer Bhurji"), "veg", "Paneer Bhurji must be veg");
  assert.equal(inferDietaryType("Cold Coffee"), "beverage", "Cold Coffee must be beverage");
  assert.equal(inferDietaryType("मसाला ताक"), "beverage", "Marathi Masala Taak must be beverage");
  console.log("✅ All inferDietaryType unit assertions passed");
}

async function runDietaryChargesAndMicE2E(baseUrl: string) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChromiumExecutable()
  });

  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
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

  // Inject continuous SpeechRecognition + MediaRecorder mocks as plain JS string (avoids tsx __name helper)
  await page.addInitScript(`
    window.__munimjiProcessCalls = [];
    const __origFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      if (url.includes("/api/munimji/process") && init && init.body) {
        try {
          window.__munimjiProcessCalls.push(JSON.parse(String(init.body)));
        } catch {}
      }
      return __origFetch(input, init);
    };

    const __mockGetUserMedia = async () => ({
      id: "mock-stream-1",
      getTracks: () => [{ stop: () => {} }]
    });
    try {
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: { getUserMedia: __mockGetUserMedia }
      });
    } catch {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = __mockGetUserMedia;
      }
    }

    class MockMediaRecorder {
      constructor(stream) {
        this.state = "inactive";
        this.mimeType = "audio/webm";
        this.stream = stream;
        this.ondataavailable = null;
        this.onstop = null;
      }
      start() {
        this.state = "recording";
      }
      requestData() {
        if (this.ondataavailable) {
          this.ondataavailable({ data: new Blob(["mock-audio"], { type: "audio/webm" }) });
        }
      }
      stop() {
        this.state = "inactive";
        if (this.ondataavailable) {
          this.ondataavailable({ data: new Blob(["mock-audio"], { type: "audio/webm" }) });
        }
        setTimeout(() => {
          if (this.onstop) this.onstop();
        }, 20);
      }
    }
    MockMediaRecorder.isTypeSupported = () => true;
    window.MediaRecorder = MockMediaRecorder;

    window.__activeRecInstances = [];
    class MockSpeechRecognition {
      constructor() {
        this.continuous = false;
        this.interimResults = false;
        this.lang = "mr-IN";
        this.onresult = null;
        this.onerror = null;
        this.onend = null;
        this.started = false;
        this.resultsList = [];
      }
      start() {
        this.started = true;
        this.resultsList = [];
        window.__activeRecInstances.push(this);
      }
      stop() {
        this.started = false;
      }
    }
    window.SpeechRecognition = MockSpeechRecognition;
    window.webkitSpeechRecognition = MockSpeechRecognition;

    window.__emitSpeechResult = (transcript, isFinal) => {
      const list = window.__activeRecInstances;
      const active = list[list.length - 1];
      if (!active || !active.onresult) return;
      active.resultsList.push(Object.assign([{ transcript }], { isFinal }));
      active.onresult({
        resultIndex: active.resultsList.length - 1,
        results: active.resultsList
      });
    };

    window.__simulateSpeechPauseEnd = () => {
      const list = window.__activeRecInstances;
      const active = list[list.length - 1];
      if (active && active.onend) {
        active.onend();
      }
    };
  `);

  try {
    console.log("--- 2. Fresh Install in Restaurant Mode ---");
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Restaurant/i }).first().click();
    await page.locator('input[placeholder*="Restaurant"]').fill("Cafe Meazure");
    await page.locator("label", { hasText: /I understand & confirm/i }).locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Confirm & Lock Business Mode/i }).click();

    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#auth-input-username").fill("admin");
    await page.locator("#auth-input-password").fill("admin123");
    await page.locator("#auth-submit-btn").click();
    await page.locator("#sidebar-settings-btn").waitFor({ state: "visible", timeout: 15000 });

    // =========================================================================
    // 3. SETTINGS: Restaurant Service Charge (%), Packaging (₹), Delivery (₹)
    // =========================================================================
    console.log("--- 3. Testing Settings Restaurant Charges Persistence ---");
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#settings-charges-card").waitFor({ state: "visible", timeout: 10000 });
    await page.locator("#setting-service-charge-percent").fill("10");
    await page.locator("#setting-packaging-charge").fill("25");
    await page.locator("#setting-delivery-charge").fill("50");
    await page.locator("#save-kitchen-printers-btn").click();

    // Wait briefly then reload and confirm persistence
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#auth-input-username").waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    if (await page.locator("#auth-input-username").isVisible().catch(() => false)) {
      await page.locator("#auth-input-username").fill("admin");
      await page.locator("#auth-input-password").fill("admin123");
      await page.locator("#auth-submit-btn").click();
    }
    await page.locator("#sidebar-settings-btn").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#sidebar-settings-btn").click();
    await page.locator("#setting-service-charge-percent").waitFor({ state: "visible" });
    assert.equal(await page.locator("#setting-service-charge-percent").inputValue(), "10");
    assert.equal(await page.locator("#setting-packaging-charge").inputValue(), "25");
    assert.equal(await page.locator("#setting-delivery-charge").inputValue(), "50");
    console.log("✅ Restaurant charges persisted across page reload");

    // =========================================================================
    // 4. ITEMS VIEW: Live Dietary Inference, Filter Tabs & Batch Bifurcation
    // =========================================================================
    console.log("--- 4. Testing ItemsView Dietary Bifurcation & Auto-Inference ---");
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#add-item-btn").waitFor({ state: "visible" });

    const createDishAndAssertAutoDiet = async (dishName: string, expectedDietId: string, price: string) => {
      await page.locator("#add-item-btn").click();
      await page.locator("#modal-item-name").waitFor({ state: "visible" });
      await page.locator("#modal-item-name").fill(dishName);
      const dietClass = await page.locator(`#modal-dietary-opt-${expectedDietId}`).getAttribute("class");
      assert.ok(dietClass?.includes("bg-slate-900"), `Expected dietary '${expectedDietId}' auto-selected for '${dishName}'`);
      await page.locator("#modal-item-sale-price").fill(price);
      await page.locator("#save-item-modal-btn").click();
      await page.locator("#modal-item-name").waitFor({ state: "hidden" });
    };

    await createDishAndAssertAutoDiet("Paneer Tikka Platter", "veg", "280");
    await createDishAndAssertAutoDiet("Butter Chicken", "non_veg", "340");
    await createDishAndAssertAutoDiet("Egg Bhurji", "egg", "120");
    await createDishAndAssertAutoDiet("Cold Coffee", "beverage", "140");

    // Verify 4 dietary sub-tabs
    await page.locator("#rest-tab-veg").click();
    assert.ok(await page.getByText("Paneer Tikka Platter").isVisible());
    assert.equal(await page.getByText("Butter Chicken").isVisible().catch(() => false), false);

    await page.locator("#rest-tab-nonveg").click();
    assert.ok(await page.getByText("Butter Chicken").isVisible());

    await page.locator("#rest-tab-egg").click();
    assert.ok(await page.getByText("Egg Bhurji").isVisible());

    await page.locator("#rest-tab-beverage").click();
    assert.ok(await page.getByText("Cold Coffee").isVisible());

    await page.locator("#rest-tab-all-dishes").click();

    // Seed mis-tagged Marathi & English dishes via API and run UI #auto-bifurcate-menu-btn
    await page.evaluate(async () => {
      await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            id: "dish_jhinga_test",
            name: "झिंगा मसाला",
            hsn: "2106",
            purchasePrice: 0,
            salePrice: 420,
            stockQuantity: 0,
            minStockAlert: 0,
            gstRate: 5,
            unit: "PLATE",
            dietaryType: "veg",
            itemRole: "menu_dish",
            trackStock: false,
            isAvailable: true
          },
          {
            id: "dish_omelette_test",
            name: "Masala Omelette",
            hsn: "2106",
            purchasePrice: 0,
            salePrice: 110,
            stockQuantity: 0,
            minStockAlert: 0,
            gstRate: 5,
            unit: "PLATE",
            dietaryType: "veg",
            itemRole: "menu_dish",
            trackStock: false,
            isAvailable: true
          }
        ])
      });
    });

    await page.reload({ waitUntil: "networkidle" });
    if (await page.locator("#auth-input-username").isVisible().catch(() => false)) {
      await page.locator("#auth-input-username").fill("admin");
      await page.locator("#auth-input-password").fill("admin123");
      await page.locator("#auth-submit-btn").click();
    }
    await page.locator("#sidebar-items-btn").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#sidebar-items-btn").click();
    await page.locator("#auto-bifurcate-menu-btn").waitFor({ state: "visible" });
    await page.locator("#auto-bifurcate-menu-btn").click();

    // Dismiss custom Alert modal
    const okBtn = page.getByRole("button", { name: /^OK$/i });
    await okBtn.waitFor({ state: "visible", timeout: 10000 });
    await okBtn.click();

    await page.locator("#rest-tab-nonveg").click();
    assert.ok(await page.getByText("झिंगा मसाला").isVisible(), "झिंगा मसाला must appear under Non-Veg after Auto-Bifurcate");
    await page.locator("#rest-tab-egg").click();
    assert.ok(await page.getByText("Masala Omelette").isVisible(), "Masala Omelette must appear under Egg after Auto-Bifurcate");
    console.log("✅ ItemsView live dietary inference, filter tabs & batch bifurcation verified");

    // =========================================================================
    // 5. POS TERMINAL: Dietary Catalog Chips & Order-Type Dynamic Charges
    // =========================================================================
    console.log("--- 5. Testing Invoicing POS Dietary Chips & Order-Type Charges ---");
    // Ensure at least 1 customer party exists for POS prerequisite check
    await page.evaluate(async () => {
      const dbRes = await fetch("/api/db");
      const db = await dbRes.json();
      if (!(db.parties || []).some((p: any) => p.type === "customer")) {
        await fetch("/api/parties", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: "cust_walkin_e2e",
            name: "Walk-in Customer",
            type: "customer",
            phone: "9999999999",
            state: "Maharashtra",
            initialBalance: 0,
            currentBalance: 0
          })
        });
      }
    });
    await page.reload({ waitUntil: "networkidle" });
    if (await page.locator("#auth-input-username").isVisible().catch(() => false)) {
      await page.locator("#auth-input-username").fill("admin");
      await page.locator("#auth-input-password").fill("admin123");
      await page.locator("#auth-submit-btn").click();
    }
    await page.locator("#sidebar-sales-btn").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#sidebar-sales-btn").click();
    await page.locator("#pos-cat-veg-btn").waitFor({ state: "visible", timeout: 10000 });

    await page.locator("#pos-cat-veg-btn").click();
    assert.ok(await page.locator("p", { hasText: "Paneer Tikka Platter" }).first().isVisible());
    assert.equal(await page.locator("p", { hasText: "Butter Chicken" }).isVisible().catch(() => false), false);

    await page.locator("#pos-cat-nonveg-btn").click();
    assert.ok(await page.locator("p", { hasText: "Butter Chicken" }).first().isVisible());

    await page.locator("#pos-cat-egg-btn").click();
    assert.ok(await page.locator("p", { hasText: "Egg Bhurji" }).first().isVisible());

    await page.locator("#pos-cat-beverage-btn").click();
    assert.ok(await page.locator("p", { hasText: "Cold Coffee" }).first().isVisible());

    await page.locator("#pos-cat-all-btn").click();

    // Add Butter Chicken (₹340) -> Dine-In should apply 10% Service Charge = ₹34
    await page.locator("p", { hasText: "Butter Chicken" }).first().click();
    await page.locator("#extra-charge-title-0").waitFor({ state: "visible", timeout: 5000 });
    assert.equal(await page.locator("#extra-charge-title-0").inputValue(), "Service Charge (10%)");
    assert.equal(await page.locator("#extra-charge-amount-0").inputValue(), "34");

    // Switch to Takeaway -> Packaging / Parcel Charge = ₹25
    await page.locator("#pos-order-type-takeaway").click();
    assert.equal(await page.locator("#extra-charge-title-0").inputValue(), "Packaging / Parcel Charge");
    assert.equal(await page.locator("#extra-charge-amount-0").inputValue(), "25");

    // Switch to Home Delivery -> Home Delivery Charge = ₹50
    await page.locator("#pos-order-type-delivery").click();
    assert.equal(await page.locator("#extra-charge-title-0").inputValue(), "Home Delivery Charge");
    assert.equal(await page.locator("#extra-charge-amount-0").inputValue(), "50");

    // Switch back to Dine-In & add Cold Coffee (₹140) => subtotal ₹480 => 10% = ₹48
    await page.locator("#pos-order-type-dine_in").click();
    await page.locator("p", { hasText: "Cold Coffee" }).first().click();
    await page.waitForFunction(() => {
      const el = document.querySelector("#extra-charge-amount-0") as HTMLInputElement | null;
      return el && el.value === "48";
    }, null, { timeout: 5000 });

    // Submit checkout & verify persisted invoice
    await page.locator("#pos-checkout-btn").click();
    const closePreviewBtn = page.locator('button[title="Close Preview"]');
    await closePreviewBtn.waitFor({ state: "visible", timeout: 10000 });
    await closePreviewBtn.click();

    const invoices = await page.evaluate(async () => {
      const r = await fetch("/api/db");
      const db = await r.json();
      return db.invoices || [];
    });
    assert.ok(invoices.length >= 1, "Invoice should be persisted");
    const lastInv = invoices[invoices.length - 1];
    assert.equal(lastInv.orderType, "dine_in");
    assert.ok(
      lastInv.extraCharges.some((c: any) => c.title === "Service Charge (10%)" && c.amount === 48),
      `Expected Service Charge (10%) = 48 in saved invoice, got ${JSON.stringify(lastInv.extraCharges)}`
    );
    console.log("✅ POS dietary filter chips & dynamic Dine-In / Parcel / Delivery charges verified");

    // =========================================================================
    // 6. MUNIMJI AI MENU_BIFURCATE API & PERSISTENCE VERIFICATION
    // =========================================================================
    console.log("--- 6. Testing Munimji AI MENU_BIFURCATE Command & Persistence ---");
    // Reset झिंगा मसाला back to 'veg' first to prove Munimji AI mutates & writes to DB
    await page.evaluate(async () => {
      const res = await fetch("/api/db");
      const db = await res.json();
      const target = (db.items || []).find((i: any) => i.id === "dish_jhinga_test");
      if (target) {
        await fetch("/api/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...target, dietaryType: "veg" })
        });
      }
    });

    const munimjiResult = await page.evaluate(async () => {
      const res = await fetch("/api/munimji/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "मेनू आयटम्स व्हेज आणि नॉन व्हेज मध्ये बायफरकेट करा",
          language: "mr"
        })
      });
      const data = await res.json();
      const dbRes = await fetch("/api/db");
      const db = await dbRes.json();
      const jhinga = (db.items || []).find((i: any) => i.id === "dish_jhinga_test");
      return { data, jhingaDiet: jhinga?.dietaryType };
    });

    assert.equal(munimjiResult.data.intent, "MENU_BIFURCATE");
    assert.equal(munimjiResult.data.actionPayload?.executed, true);
    assert.equal(munimjiResult.jhingaDiet, "non_veg", "Munimji MENU_BIFURCATE must persist dietaryType changes to disk");
    console.log("✅ Munimji MENU_BIFURCATE persistence verified");

    // =========================================================================
    // 7. MUNIMJI CONTINUOUS MIC SENTENCE ACCUMULATION VERIFICATION
    // =========================================================================
    console.log("--- 7. Testing Munimji Continuous Mic Recording Across Pauses ---");
    await page.evaluate(() => {
      (window as any).__munimjiProcessCalls = [];
    });

    await page.locator("#munimji-floating-btn").click();
    await page.locator("#munimji-mic-btn").waitFor({ state: "visible", timeout: 5000 });

    // Start mic
    await page.locator("#munimji-mic-btn").click();
    await page.locator("#munimji-live-transcript").waitFor({ state: "visible", timeout: 5000 });

    // First spoken phrase + natural browser pause (onend fires WITHOUT clicking stop)
    await page.evaluate(() => {
      (window as any).__emitSpeechResult("मेनू आयटम्स", true);
      (window as any).__simulateSpeechPauseEnd();
    });
    await page.waitForTimeout(150);

    let liveText = await page.locator("#munimji-live-transcript").innerText();
    assert.ok(liveText.includes("मेनू आयटम्स"), `Live transcript should retain first phrase, got: ${liveText}`);
    let callCount = await page.evaluate(() => (window as any).__munimjiProcessCalls.length);
    assert.equal(callCount, 0, "MUST NOT send request when SpeechRecognition pauses before clicking mic stop button!");

    // Second spoken phrase after pause + another pause (interim then final)
    await page.evaluate(() => {
      (window as any).__emitSpeechResult("व्हेज आणि नॉन व्हेज मध्ये", false);
    });
    await page.waitForTimeout(80);
    await page.evaluate(() => {
      (window as any).__emitSpeechResult("व्हेज आणि नॉन व्हेज मध्ये बायफरकेट करा", true);
      (window as any).__simulateSpeechPauseEnd();
    });
    await page.waitForTimeout(150);

    liveText = await page.locator("#munimji-live-transcript").innerText();
    assert.ok(liveText.includes("मेनू आयटम्स"), `Full sentence must preserve beginning after pause 2, got: ${liveText}`);
    assert.ok(liveText.includes("बायफरकेट करा"), `Full sentence must include ending, got: ${liveText}`);
    callCount = await page.evaluate(() => (window as any).__munimjiProcessCalls.length);
    assert.equal(callCount, 0, "Still MUST NOT auto-send until user explicitly clicks the Mic button again!");

    // User clicks mic button again -> NOW send full combined sentence
    await page.locator("#munimji-mic-btn").click();
    await page.waitForFunction(() => (window as any).__munimjiProcessCalls.length === 1, null, { timeout: 10000 });
    const sentPayload = await page.evaluate(() => (window as any).__munimjiProcessCalls[0]);
    assert.ok(
      sentPayload.text?.includes("मेनू आयटम्स") && sentPayload.text?.includes("बायफरकेट करा"),
      `Expected complete sentence sent on explicit stop, got: ${JSON.stringify(sentPayload)}`
    );
    console.log("✅ Munimji continuous mic sentence accumulation across pauses verified:", sentPayload.text);

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join("; ")}`);
    assert.equal(consoleErrors.length, 0, `Unexpected console errors: ${consoleErrors.join("; ")}`);
    console.log("\n🎉 ALL DIETARY, CHARGES & MUNIMJI CONTINUOUS VOICE E2E TESTS PASSED!");
  } finally {
    await context.close();
    await browser.close();
  }
}

async function main() {
  verifyDietaryUnitLogic();
  const { startServer } = await import("../server.js");
  const serverInfo = await startServer(3118);
  const baseUrl = `http://127.0.0.1:${serverInfo.port}`;
  console.log(`Test server running at ${baseUrl}`);
  try {
    await runDietaryChargesAndMicE2E(baseUrl);
  } finally {
    try { fs.rmSync(tmpRestRoot, { recursive: true, force: true }); } catch {}
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ E2E Test Failed:", err);
    try { fs.rmSync(tmpRestRoot, { recursive: true, force: true }); } catch {}
    process.exit(1);
  });
