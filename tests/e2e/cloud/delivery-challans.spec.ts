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
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items", route => route.fulfill({ json: { items: [{ id: "66666666-6666-4666-8666-666666666666", name: "Test Product", hsn: "1234", baseUnit: "PCS", salePrice: "100.00", gstRate: "5.000" }] } }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties?type=customer", route => route.fulfill({ json: { items: [{ id: "44444444-4444-4444-8444-444444444444", name: "Test Customer", partyType: "customer" }] } }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/godowns", route => route.fulfill({ json: { items: [{ id: "55555555-5555-4555-8555-555555555555", name: "Main Godown", is_default: true }] } }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/delivery-challans**", async route => {
    const requestUrl = new URL(route.request().url());
    const path = requestUrl.pathname;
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


test("authorized shop user can create a pending delivery challan", async ({ page }) => {
  const itemId = "66666666-6666-4666-8666-666666666666";
  const godownId = "55555555-5555-4555-8555-555555555555";
  const partyId = "44444444-4444-4444-8444-444444444444";
  const createdId = "33333333-3333-4333-8333-333333333333";
  let savedPayload: Record<string, unknown> | null = null;
  let editPayload: Record<string, unknown> | null = null;
  let currentRate = "100.00";
  let currentTotal = "115.00";
  let currentUpdatedAt = "2026-12-21T10:00:00.000000Z";

  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "challan-create-e2e-csrf" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "Challan Create E2E", tenant_slug: "challan-create-e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "Challan Create Shop", shop_code: "DC-CREATE", business_type: "general", operation_mode: "retail", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/**", async route => {
    const requestUrl = new URL(route.request().url());
    const path = requestUrl.pathname;
    const method = route.request().method();
    if (path.endsWith("/items") && method === "GET") {
      return route.fulfill({ json: { items: [{ id: itemId, name: "E2E Product", hsn: "1234", baseUnit: "PCS", salePrice: "100.00", gstRate: "5.000" }] } });
    }
    if (path.endsWith("/parties") && requestUrl.searchParams.get("type") === "customer" && method === "GET") {
      return route.fulfill({ json: { items: [{ id: partyId, name: "E2E Customer", partyType: "customer" }] } });
    }
    if (path.endsWith("/godowns") && method === "GET") {
      return route.fulfill({ json: { items: [{ id: godownId, name: "Main Godown", is_default: true }] } });
    }
    if (path.endsWith("/delivery-challans") && method === "GET") {
      return route.fulfill({ json: { items: savedPayload ? [{
        id: createdId, challan_number: "DC-CREATE-001", challan_date: "2026-12-21", purpose: "dispatch",
        party_name_snapshot: "E2E Customer", status: "pending", total_amount: currentTotal, billing_mode: "gst"
      }] : [] } });
    }
    if (path.endsWith("/delivery-challans") && method === "POST") {
      savedPayload = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 201, json: { challan: { id: createdId, challanNumber: "DC-CREATE-001", totalAmount: "115.00", status: "pending" } } });
    }
    if (path.endsWith("/delivery-challans/" + createdId) && method === "GET") {
      return route.fulfill({ json: {
        challan: { id: createdId, challan_number: "DC-CREATE-001", challan_date: "2026-12-21", purpose: "dispatch", party_id: partyId, party_name_snapshot: "E2E Customer", party_address_snapshot: "", status: "pending", total_amount: currentTotal, billing_mode: "gst", updated_at: currentUpdatedAt, edit_version: currentUpdatedAt, gross_weight: null, net_weight: null, weight_unit: "KG", hamali_amount: "0.00", freight_amount: "0.00" },
        lines: [{ id: "88888888-8888-4888-8888-888888888888", line_number: 1, item_id: itemId, godown_id: godownId, item_name_snapshot: "E2E Product", quantity: "1.000", unit: "PCS", unit_price: currentRate, gst_rate: "5.000", amount_before_tax: currentRate, tax_amount: "5.00", total_amount: "105.00", line_notes: "" }],
        charges: [{ id: "99999999-9999-4999-8999-999999999999", charge_type: "packing", payer: "sender", amount: "10.00", notes: "" }]
      } });
    }
    if (path.endsWith("/delivery-challans/" + createdId) && method === "PUT") {
      editPayload = route.request().postDataJSON() as Record<string, unknown>;
      const editedLines = editPayload.lines as Array<{ unitPrice: string }>;
      currentRate = editedLines[0]!.unitPrice;
      currentTotal = "125.50";
      currentUpdatedAt = "2026-12-21T10:05:00.000000Z";
      return route.fulfill({ json: { challan: { id: createdId, challanNumber: "DC-CREATE-001", totalAmount: currentTotal, updatedAt: currentUpdatedAt } } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected challan create E2E request: " + method + " " + path } });
  });

  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "Challan Create Shop" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Delivery Challans" }).click();
  await page.getByRole("button", { name: "New challan" }).click();
  await page.getByLabel("Challan number").fill("DC-CREATE-001");
  await page.getByLabel("Product").selectOption(itemId);
  await page.getByLabel("Godown / location").selectOption(godownId);
  await page.getByLabel("Amount").fill("10.00");
  await page.getByRole("button", { name: "Add charge" }).click();
  await expect(page.getByText("Estimated total: ₹115.00")).toBeVisible();
  await page.getByRole("button", { name: "Save pending challan" }).click();

  await expect(page.getByText("Delivery Challan DC-CREATE-001 saved as pending")).toBeVisible();
  await expect(page.getByRole("heading", { name: "DC-CREATE-001" })).toBeVisible();
  await expect(page.getByText("packing · sender · ₹10.00")).toBeVisible();
  expect(savedPayload).not.toBeNull();
  expect(savedPayload?.partyId).toBe(partyId);
  expect(savedPayload?.challanNumber).toBe("DC-CREATE-001");
  expect(savedPayload?.charges).toEqual([{ chargeType: "packing", payer: "sender", amount: "10.00", notes: "" }]);
  expect(savedPayload?.lines).toEqual([{
    itemId, godownId, quantity: "1", unitPrice: "100.00", gstRate: "5.000", lineNotes: ""
  }]);

  await page.getByRole("button", { name: "Edit pending challan" }).click();
  await expect(page.getByRole("heading", { name: "Edit pending delivery challan" })).toBeVisible();
  await page.getByLabel("Rate").fill("110.00");
  await expect(page.getByText("Estimated total: ₹125.50")).toBeVisible();
  await page.getByRole("button", { name: "Update pending challan" }).click();
  await expect(page.getByText("Delivery Challan DC-CREATE-001 updated · Total ₹125.50")).toBeVisible();
  expect(editPayload?.expectedUpdatedAt).toBe("2026-12-21T10:00:00.000000Z");
  expect(editPayload?.lines).toEqual([{
    itemId, godownId, quantity: "1.000", unitPrice: "110.00", gstRate: "5.000", lineNotes: ""
  }]);
  await expect(page.getByRole("heading", { name: "DC-CREATE-001" })).toBeVisible();
});
