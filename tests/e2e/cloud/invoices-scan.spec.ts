import { test, expect } from "@playwright/test";

const tenantId = "11111111-1111-4111-8111-111111111111";
const shopId = "22222222-2222-4222-8222-222222222222";
const partyId = "33333333-3333-4333-8333-333333333333";
const itemId = "44444444-4444-4444-8444-444444444444";
const godownId = "55555555-5555-4555-8555-555555555555";

test("Cloud Smart Scan reuses Offline review and populates invoice draft without auto-posting", async ({ page }) => {
  let scanRequests = 0;
  let partyCreates = 0;
  let itemCreates = 0;
  let invoicePosts = 0;
  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "smart-scan-e2e-csrf" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "E2E Organization", tenant_slug: "e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "E2E General Store", shop_code: "E2E-GEN", business_type: "general", operation_mode: "both", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path.endsWith("/sync/status")) return route.fulfill({ json: {
      clientId: "e2e-client", tenantId, shopId, planTier: "pro", cloudSyncEnabled: true,
      subscriptionStatus: "active", eligibleForCloudSync: true, migrationStatus: "ready",
      expiresAt: null, initialMigratedAt: null, latestSeq: 1, lastBootstrapAt: null
    } });
    if (path.endsWith("/items") && method === "GET") return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/parties") && method === "GET") return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/parties") && method === "POST") {
      partyCreates++;
      const body = route.request().postDataJSON();
      expect(body.partyType).toBe("supplier");
      expect(body.name).toBe("E2E Supplier");
      expect(body.gstin).toBe("27ABCDE1234F1Z5");
      return route.fulfill({ status: 201, json: { party: {
        id: partyId, name: body.name, partyType: body.partyType, gstin: body.gstin
      } } });
    }
    if (path.endsWith("/items") && method === "POST") {
      itemCreates++;
      const body = route.request().postDataJSON();
      expect(body.name).toBe("Sample Item");
      expect(body.hsn).toBe("1234");
      expect(body.purchasePrice).toBe("100");
      expect(body.trackStock).toBe(true);
      return route.fulfill({ status: 201, json: { item: {
        id: itemId, name: body.name, hsn: body.hsn, baseUnit: body.baseUnit,
        purchasePrice: body.purchasePrice, salePrice: body.salePrice,
        gstRate: body.gstRate, trackStock: body.trackStock
      } } });
    }
    if (path.endsWith("/godowns")) return route.fulfill({ json: { items: [{ id: godownId, name: "Main Store", is_default: true }] } });
    if (path.endsWith("/invoices/scan-status")) return route.fulfill({ json: { available: true } });
    if (path.endsWith("/invoices/scan") && method === "POST") {
      scanRequests++;
      expect(route.request().headers()["x-csrf-token"]).toBe("smart-scan-e2e-csrf");
      return route.fulfill({ json: { invoice: {
        supplierName: "E2E Supplier", supplierGstin: "27ABCDE1234F1Z5",
        invoiceNumber: "E2E-SCAN-001", invoiceDate: "2026-12-20",
        items: [{ name: "Sample Item", hsn: "1234", quantity: 2, unit: "pcs", rate: 100, discount: 0, gstRate: 5, taxableAmount: 200, totalAmount: 210 }],
        subtotal: 200, taxAmount: 10, grandTotal: 210
      } } });
    }
    if (path.endsWith("/invoices") && method === "GET") return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/invoices") && method === "POST") {
      invoicePosts++;
      return route.fulfill({ status: 201, json: { invoice: { invoiceNumber: "E2E-SCAN-001", totalAmount: "210.00", remainingAmount: "210.00" } } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected Smart Scan E2E API request: " + path } });
  });

  await page.goto("/cloud.html");
  await expect(page.locator("h1").filter({ hasText: "Dashboard" })).toBeVisible();
  await page.getByRole("button", { name: "Purchases" }).click();
  await expect(page.getByRole("heading", { name: "Purchase Invoices", exact: true })).toBeVisible();
  await expect(page.getByLabel("Document type")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Smart Scan" })).toBeVisible();
  await page.getByRole("button", { name: "Smart Scan" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "supplier-invoice.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 E2E sample")
  });
  await page.getByRole("button", { name: "Scan Bill" }).click();
  await expect(page.getByRole("heading", { name: "Review Supplier Bill Details" })).toBeVisible();
  await page.getByRole("button", { name: "Scan Again" }).click();
  await expect(page.getByRole("heading", { name: "Scan Supplier Invoice" })).toBeVisible();
  await page.getByRole("button", { name: "Scan Bill" }).click();
  await expect(page.getByRole("heading", { name: "Review Supplier Bill Details" })).toBeVisible();
  await expect.poll(() => page.locator("input").evaluateAll(inputs =>
    inputs.some(input => (input as HTMLInputElement).value === "E2E-SCAN-001")
  )).toBe(true);
  await page.getByRole("button", { name: "Confirm Details & Load into Bill" }).click();
  await expect(page.getByLabel("Invoice number")).toHaveValue("E2E-SCAN-001");
  await expect(page.getByLabel("Invoice date")).toHaveValue("2026-12-20");
  await expect(page.getByLabel("Party")).toHaveValue(partyId);
  await expect(page.locator(".co-line select").first()).toHaveValue(itemId);
  await expect(page.locator(".co-line input").nth(0)).toHaveValue("2");
  expect(scanRequests).toBe(2);
  expect(partyCreates).toBe(1);
  expect(itemCreates).toBe(1);
  expect(invoicePosts).toBe(0);
});
