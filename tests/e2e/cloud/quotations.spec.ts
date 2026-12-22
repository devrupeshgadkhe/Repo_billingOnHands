import { test, expect } from "@playwright/test";

const tenantId = "11111111-1111-4111-8111-111111111111";
const shopId = "22222222-2222-4222-8222-222222222222";
const itemId = "55555555-5555-4555-8555-555555555555";
const partyId = "66666666-6666-4666-8666-666666666666";

test("creates and lists a tenant-scoped cloud quotation", async ({ page }) => {
  // This is a full create → edit → filter → status → convert workflow; allow CI enough total time.
  test.setTimeout(90_000);
  const quotations: any[] = [];
  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "quotation-e2e-csrf" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "Quotation E2E", tenant_slug: "quotation-e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "Quotation E2E Shop", shop_code: "QTN-E2E", business_type: "general", operation_mode: "retail", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith("/profile") && method === "GET") {
      return route.fulfill({ json: { profile: { legalName: "Pradipayan Software Solutions", displayName: "Pradipayan Stores", gstin: "27ABCDE1234F1Z5", address: "Main Road", city: "Pune", state: "Maharashtra", pincode: "411001", phone: "9876543210", email: "billing@example.test", signatureText: "Authorized Signatory" } } });
    }
    if (path.endsWith("/items") && method === "GET") {
      return route.fulfill({ json: { items: [{ id: itemId, name: "Test Product", hsn: "1234", baseUnit: "PCS", salePrice: "100.00", gstRate: "5.000" }] } });
    }
    if (path.endsWith("/parties") && method === "GET") {
      return route.fulfill({ json: { items: [{ id: partyId, name: "Test Customer", partyType: "customer" }], total: 1 } });
    }
    if (path.endsWith("/godowns") && method === "GET") {
      return route.fulfill({ json: { items: [{ id: "88888888-8888-4888-8888-888888888888", name: "Main Store", is_default: true }] } });
    }
    if (path.endsWith("/quotations") && method === "GET") {
      const url = new URL(route.request().url());
      const query = (url.searchParams.get("q") || "").toLowerCase();
      const status = url.searchParams.get("status") || "";
      const filtered = quotations.filter(q => (!query || q.quotation_number.toLowerCase().includes(query) || q.party_name_snapshot.toLowerCase().includes(query)) && (!status || q.status === status));
      return route.fulfill({ json: { items: filtered } });
    }
    if (path.endsWith("/quotations/" + "77777777-7777-4777-8777-777777777777") && method === "GET") {
      return route.fulfill({ json: {
        quotation: { id: "77777777-7777-4777-8777-777777777777", quotation_number: quotations[0].quotation_number, quotation_date: quotations[0].quotation_date, valid_until: quotations[0].valid_until, party_id: partyId, status: "draft", subtotal: "100.00", discount_total: "0.00", tax_total: "5.00", total_amount: "105.00", notes: "", terms: "", updated_at: "2026-12-21T10:00:00.000Z" },
        lines: [{ item_id: itemId, item_name_snapshot: "Test Product", hsn_snapshot: "1234", quantity: "1.000", unit: "PCS", unit_price: "100.0000", discount_amount: "0.00", gst_rate: "5.000" }],
        extraCharges: []
      } });
    }
    if (path.endsWith("/quotations/77777777-7777-4777-8777-777777777777/status") && method === "POST") {
      const body = route.request().postDataJSON();
      quotations[0].status = body.status;
      quotations[0].updated_at = "2026-12-21T11:00:00.000Z";
      return route.fulfill({ json: { quotationId: quotations[0].id, status: body.status, updatedAt: quotations[0].updated_at } });
    }
    if (path.endsWith("/quotations/" + "77777777-7777-4777-8777-777777777777") && method === "PUT") {
      const body = route.request().postDataJSON();
      quotations[0].quotation_number = body.quotationNumber;
      return route.fulfill({ json: { quotation: { quotationNumber: body.quotationNumber, totalAmount: "105.00" } } });
    }
    if (path.endsWith("/quotations") && method === "POST") {
      const body = route.request().postDataJSON();
      const quotation = {
        id: "77777777-7777-4777-8777-777777777777",
        quotation_number: body.quotationNumber,
        quotation_date: body.quotationDate,
        valid_until: body.validUntil,
        party_name_snapshot: "Test Customer",
        status: "draft",
        total_amount: "105.00",
        updated_at: "2026-12-21T10:00:00.000Z"
      };
      quotations.unshift(quotation);
      return route.fulfill({ status: 201, json: { quotation: { id: quotation.id, quotationNumber: quotation.quotation_number, quotationDate: quotation.quotation_date, validUntil: quotation.valid_until, status: quotation.status, subtotal: "100.00", discountTotal: "0.00", taxTotal: "5.00", totalAmount: "105.00" } } });
    }
    if (path.endsWith("/quotations/77777777-7777-4777-8777-777777777777/convert") && method === "POST") {
      const body = route.request().postDataJSON();
      quotations[0].status = "converted";
      return route.fulfill({ status: 201, json: { invoice: { id: "99999999-9999-4999-8999-999999999999", invoiceNumber: body.invoiceNumber, totalAmount: "105.00", status: "posted" } } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected quotation E2E request: " + method + " " + path } });
  });

  await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.quotationPrintInvoked = "true"; }; });
  console.log("[quotation-e2e] phase: open cloud app");
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "Quotation E2E Shop" })).toBeVisible();
  console.log("[quotation-e2e] phase: open quotations");
  await page.getByRole("navigation").getByRole("button", { name: "Quotations" }).click();
  await expect(page.getByRole("heading", { name: "Quotations", level: 2 })).toBeVisible();
  await page.getByLabel("Quotation number").fill("QTN-E2E-001");
  await page.getByLabel("Customer").selectOption(partyId);
  await page.getByLabel("Product").selectOption(itemId);
  console.log("[quotation-e2e] phase: create quotation");
  await page.getByRole("button", { name: "Save quotation" }).click();
  await expect(page.getByText(/Quotation QTN-E2E-001 saved/)).toBeVisible();
  await expect(page.locator(".cw-table").getByText("QTN-E2E-001")).toBeVisible();
  await expect(page.locator(".cw-table").getByText("Test Customer")).toBeVisible();
  console.log("[quotation-e2e] phase: view quotation details");
  await page.getByRole("button", { name: "View QTN-E2E-001" }).click();
  await expect(page.getByRole("region", { name: "Quotation details" })).toContainText("Test Product");
  await expect(page.getByRole("region", { name: "Quotation details" })).toContainText("105.00");
  await expect(page.getByRole("region", { name: "Quotation details" })).toContainText("Pradipayan Stores");
  await expect(page.getByRole("region", { name: "Quotation details" })).toContainText("27ABCDE1234F1Z5");
  await expect(page.getByRole("region", { name: "Quotation details" })).toContainText("Authorized Signatory");
  await page.getByLabel("Quotation paper size").selectOption("a5");
  await page.getByRole("button", { name: "Print or save quotation PDF" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-quotation-print-invoked", "true");
  await page.getByRole("button", { name: "Close details" }).click();
  console.log("[quotation-e2e] phase: edit quotation");
  await page.getByRole("button", { name: "Edit QTN-E2E-001" }).click();
  await expect(page.getByRole("button", { name: "Update quotation" })).toBeVisible();
  await page.getByLabel("Quotation number").fill("QTN-E2E-001-EDIT");
  await page.getByRole("button", { name: "Update quotation" }).click();
  await expect(page.getByText(/Quotation QTN-E2E-001-EDIT updated/)).toBeVisible();
  await expect(page.locator(".cw-table").getByText("QTN-E2E-001-EDIT")).toBeVisible();
  console.log("[quotation-e2e] phase: search and filter");
  await page.getByLabel("Search quotations").fill("QTN-E2E-001-EDIT");
  await page.getByLabel("Quotation status").selectOption("draft");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.locator(".cw-table").getByText("QTN-E2E-001-EDIT")).toBeVisible();
  await expect(page.locator(".cw-table").getByText(/^QTN-E2E-001$/)).toHaveCount(0);
  console.log("[quotation-e2e] phase: mark sent and accept");
  await page.getByRole("button", { name: "Mark sent" }).click();
  await expect(page.locator(".cw-table").getByText("sent")).toBeVisible();
  await page.getByLabel("Quotation status").selectOption("sent");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.locator(".cw-table").getByText("QTN-E2E-001-EDIT")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator(".cw-table").getByText("accepted")).toBeVisible();
  console.log("[quotation-e2e] phase: convert to invoice");
  await page.getByRole("button", { name: "Convert QTN-E2E-001-EDIT to invoice" }).click();
  await expect(page.getByRole("heading", { name: "Convert quotation to sales invoice" })).toBeVisible();
  await page.getByLabel("Invoice number").fill("SALE-QTN-E2E-001");
  await page.getByLabel("Stock location").selectOption("88888888-8888-4888-8888-888888888888");
  await page.getByRole("button", { name: "Confirm conversion" }).click();
  await expect(page.getByText(/Quotation converted to sales invoice SALE-QTN-E2E-001/)).toBeVisible();
  await expect(page.locator(".cw-table").getByText("converted")).toBeVisible();
});
