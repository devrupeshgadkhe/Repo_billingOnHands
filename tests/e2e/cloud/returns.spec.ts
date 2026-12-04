import { test, expect } from "@playwright/test";

const tenantId = "11111111-1111-4111-8111-111111111111";
const shopId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";
const invoiceId = "44444444-4444-4444-8444-444444444444";
const invoiceLineId = "55555555-5555-4555-8555-555555555555";

async function mockCloudApi(page: import("@playwright/test").Page) {
  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "e2e-csrf-token" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "E2E Organization", tenant_slug: "e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "E2E Wine Shop", shop_code: "E2E-WINE", business_type: "wine_shop", operation_mode: "both", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/liquor/products/" + productId) && route.request().method() === "PATCH") return route.fulfill({ status: 200, json: { product: { id: productId, name: "Reserve Whisky", brand: "Test Brand", volumeMl: 750, bottlesPerCase: 12, salePrice: "700.00" } } });
    if (path.endsWith("/liquor/products")) {
      return route.fulfill({ json: { items: [{ id: productId, name: "Reserve Whisky", brand: "Test Brand", volume_ml: 750, bottles_per_case: 12, purchase_price: "500.00", sale_price: "660.00", sku: "E2E-750" }] } });
    }
    if (path.endsWith("/liquor/rate-cards")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/godowns")) return route.fulfill({ json: { items: [{ id: "66666666-6666-4666-8666-666666666666", name: "Main Store", is_default: true }] } });
    if (path.endsWith("/parties")) return route.fulfill({ json: { items: [{ id: "77777777-7777-4777-8777-777777777777", name: "E2E Customer", partyType: "customer" }] } });
    if (path.endsWith("/stock")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/liquor/return-sources")) {
      return route.fulfill({ json: { items: [{
        id: invoiceId, document_number: "E2E-INV-001", document_date: "2026-12-04", party_name: "E2E Customer",
        lines: [{ id: invoiceLineId, item_id: productId, item_name: "Reserve Whisky", quantity: "2.000", returned: "0.000", remaining: "2.000" }]
      }] } });
    }
    if (path.endsWith("/liquor/returns") && route.request().method() === "POST") {
      return route.fulfill({ status: 201, json: { returnDocument: { id: "88888888-8888-4888-8888-888888888888", returnNumber: "E2E-SR-001", returnType: "sale_return", totalAmount: "660.00", status: "posted" } } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected E2E API request: " + path } });
  });
}

test("restores a cloud session and posts a formal sale return", async ({ page }) => {
  await mockCloudApi(page);
  await page.goto("/cloud.html");

  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Product Master" }).click();
  await expect(page.getByText("Reserve Whisky")).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Returns" }).click();
  await expect(page.getByRole("heading", { name: "Sale / Purchase Returns" })).toBeVisible();
  await page.getByLabel("Original wholesale invoice").selectOption(invoiceId);
  await page.getByLabel("Return qty").fill("1");
  await page.getByLabel("Reason (minimum 5 characters)").fill("Customer returned sealed bottle");

  await page.getByRole("button", { name: "Post return document" }).click();
  await expect(page.getByText("Formal return document posted; stock and party ledger updated.")).toBeVisible();
});

test("edits a Wine Shop product without changing its bottle conversion", async ({ page }) => {
  await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Product Master" }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Sale price per bottle").fill("700");
  await page.getByRole("button", { name: "Update product" }).click();
  await expect(page.getByText("Product updated successfully.")).toBeVisible();
});
