import { test, expect } from "@playwright/test";

const tenantId = "11111111-1111-4111-8111-111111111111";
const shopId = "22222222-2222-4222-8222-222222222222";
const tableId = "33333333-3333-4333-8333-333333333333";
const orderId = "44444444-4444-4444-8444-444444444444";
const itemId = "55555555-5555-4555-8555-555555555555";

test("saves, reopens, sends KOT and checks out a restaurant table order", async ({ page }) => {
  let tableExists = true;
  let order: any = null;
  let lines: any[] = [];
  let kotSent = false;
  let checkedOut = false;

  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "restaurant-e2e-csrf" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "Restaurant E2E", tenant_slug: "restaurant-e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "Restaurant E2E Shop", shop_code: "REST-E2E", business_type: "restaurant", operation_mode: "retail", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith("/items") && method === "GET") {
      return route.fulfill({ json: { items: [{ id: itemId, name: "Paneer Tikka", baseUnit: "plate", salePrice: "180.00", gstRate: "5.000" }] } });
    }
    if (path.endsWith("/restaurant/tables") && method === "GET") {
      return route.fulfill({ json: { items: tableExists ? [{
        id: tableId, table_number: "T1", section: "Indoor", capacity: 4,
        status: order ? "occupied" : "available", version: 1, active_order_id: order?.id ?? null,
        order_number: order?.order_number ?? null, customer_name_snapshot: order?.customer_name_snapshot ?? null,
        total_amount: order?.total_amount ?? null, order_version: order?.version ?? null
      }] : [] } });
    }
    if (path.endsWith("/restaurant/tables") && method === "POST") {
      tableExists = true;
      return route.fulfill({ status: 201, json: { table: { id: tableId, table_number: "T1", status: "available" } } });
    }
    if (path.endsWith("/restaurant/orders/" + orderId) && method === "GET") {
      return route.fulfill({ json: { order, lines } });
    }
    if (path.endsWith("/restaurant/tables/" + tableId + "/order") && method === "PUT") {
      const body = route.request().postDataJSON();
      order = { id: orderId, table_id: tableId, order_number: body.orderNumber, order_type: "dine_in", status: "open", customer_party_id: null, customer_name_snapshot: body.customerName, notes: body.notes, notes_snapshot: body.notes, version: 1, invoice_id: null };
      lines = body.lines.map((line: any, index: number) => ({ ...line, id: "line-" + index, line_number: index + 1, item_id: line.itemId, item_name_snapshot: line.itemName, unit_price: line.unitPrice, portion_label: line.portionLabel, kitchen_station: line.kitchenStation, line_status: "pending" }));
      order.total_amount = lines.reduce((sum: number, line: any) => sum + Number(line.quantity) * Number(line.unit_price), 0).toFixed(2);
      return route.fulfill({ json: { orderId, orderNumber: body.orderNumber, version: 1, subtotal: order.total_amount, total: order.total_amount } });
    }
    if (path.endsWith("/restaurant/orders/" + orderId + "/kot") && method === "POST") {
      kotSent = true;
      lines = lines.map(line => ({ ...line, line_status: "sent_to_kitchen" }));
      return route.fulfill({ json: { sent: lines.length, lines } });
    }
    if (path.endsWith("/restaurant/orders/" + orderId + "/lines/line-0/kitchen-status") && method === "PATCH") {
      const status = route.request().postDataJSON().status;
      lines = lines.map(line => line.id === "line-0" ? { ...line, line_status: status } : line);
      return route.fulfill({ json: { line: { id: "line-0", line_status: status }, orderVersion: (order?.version || 1) + 1 } });
    }
    if (path.endsWith("/restaurant/orders/" + orderId + "/checkout") && method === "POST") {
      checkedOut = true;
      return route.fulfill({ status: 201, json: { invoiceId: "66666666-6666-4666-8666-666666666666", invoiceNumber: route.request().postDataJSON().invoiceNumber, subtotal: "360.00", taxTotal: "18.00", total: "378.00" } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected restaurant E2E request: " + method + " " + path } });
  });

  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "Restaurant E2E Shop" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Restaurant Tables" }).click();
  await expect(page.getByRole("heading", { name: "Restaurant Tables", level: 2 })).toBeVisible();
  await page.getByRole("button", { name: /Table T1/ }).click();
  await page.getByLabel("Customer name").fill("Walk-in Guest");
  await page.locator(".cr-add select").selectOption(itemId);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".cr-lines").getByText("Paneer Tikka")).toBeVisible();
  await page.getByRole("button", { name: "Save / Update" }).click();
  await expect(page.getByText(/Order saved/)).toBeVisible();
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.locator(".cr-lines").getByText("Paneer Tikka")).toBeVisible();
  await page.getByRole("button", { name: "Send KOT" }).click();
  await expect(page.getByText(/KOT sent/)).toBeVisible();
  expect(kotSent).toBeTruthy();
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page.getByText(/Checkout complete/)).toBeVisible();
  expect(checkedOut).toBeTruthy();
});
