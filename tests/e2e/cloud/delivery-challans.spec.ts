import { test, expect } from "@playwright/test";

const tenantId = "11111111-1111-4111-8111-111111111111";
const shopId = "22222222-2222-4222-8222-222222222222";
const challanId = "77777777-7777-4777-8777-777777777777";

test("stock operator can inspect and dispatch a cloud delivery challan", async ({ page }) => {
  let status = "pending";
  const row = () => ({
    id: challanId,
    challan_number: "DC-E2E-001",
    challan_date: "2026-12-21",
    purpose: "dispatch",
    party_name_snapshot: "Test Customer",
    status,
    vehicle_number: "MH-30-AB-1234",
    transporter_name: "Test Transport",
    total_amount: "105.00",
    billing_mode: "gst"
  });

  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "challan-e2e-csrf" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "Challan E2E", tenant_slug: "challan-e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "Challan E2E Shop", shop_code: "DC-E2E", business_type: "general", operation_mode: "retail", currency_code: "INR", shop_role: "stock_operator" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/delivery-challans**", async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith("/delivery-challans") && method === "GET") {
      return route.fulfill({ json: { items: [row()] } });
    }
    if (path.endsWith("/delivery-challans/" + challanId) && method === "GET") {
      return route.fulfill({ json: {
        challan: { ...row(), ship_to_snapshot: "Test destination" },
        lines: [{ id: "88888888-8888-4888-8888-888888888888", line_number: 1, item_name_snapshot: "Test Product", hsn_snapshot: "1234", quantity: "1.000", unit: "PCS", unit_price: "100.0000", gst_rate: "5.000", amount_before_tax: "100.00", tax_amount: "5.00", total_amount: "105.00" }],
        charges: []
      } });
    }
    if (path.endsWith("/delivery-challans/" + challanId + "/dispatch") && method === "POST") {
      status = "dispatched";
      return route.fulfill({ json: { challan: { id: challanId, status } } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected challan E2E request: " + method + " " + path } });
  });

  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "Challan E2E Shop" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Delivery Challans" }).click();
  await expect(page.getByRole("heading", { name: "Delivery Challans", level: 2 })).toBeVisible();
  await expect(page.locator(".cw-table").getByText("DC-E2E-001")).toBeVisible();
  await page.getByRole("button", { name: "View", exact: true }).click();
  await expect(page.getByRole("heading", { name: "DC-E2E-001" })).toBeVisible();
  await expect(page.getByText("Test Product")).toBeVisible();
  page.on("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Dispatch & deduct stock" }).click();
  await expect(page.getByText("Delivery Challan dispatched successfully.")).toBeVisible();
  await expect(page.locator(".cw-status").filter({ hasText: /^dispatched$/ })).toBeVisible();
});
