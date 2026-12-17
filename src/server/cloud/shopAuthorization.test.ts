import assert from "node:assert/strict";
import test from "node:test";
import { hasShopCapability } from "./shopAuthorization.ts";

test("shop owner receives all declared capabilities by default", () => {
  assert.equal(hasShopCapability("shop_owner", {}, "sales.cancel_posted"), true);
  assert.equal(hasShopCapability("shop_owner", {}, "liquor.day_close.finalize"), true);
});

test("cashier defaults are narrow and exclude financial/security actions", () => {
  assert.equal(hasShopCapability("cashier", {}, "sales.create"), true);
  assert.equal(hasShopCapability("cashier", {}, "restaurant.order.manage"), true);
  assert.equal(hasShopCapability("cashier", {}, "sales.cancel_posted"), false);
  assert.equal(hasShopCapability("cashier", {}, "liquor.rate_card.manage"), false);
  assert.equal(hasShopCapability("cashier", {}, "reports.financial.read"), false);
});

test("stock adjustment is limited to operational roles while approval-only actions fail closed", () => {
  assert.equal(hasShopCapability("manager", {}, "stock.adjust"), true);
  assert.equal(hasShopCapability("stock_operator", {}, "stock.adjust"), true);
  assert.equal(hasShopCapability("cashier", {}, "stock.adjust"), false);
  assert.equal(hasShopCapability("manager", {}, "liquor.day_close.finalize"), false);
  assert.equal(hasShopCapability("stock_operator", {}, "liquor.day_close.finalize"), false);
  assert.equal(hasShopCapability("accountant", {}, "sales.cancel_posted"), false);
});

test("explicit boolean permission overrides are honored only for known capabilities", () => {
  assert.equal(
    hasShopCapability("cashier", { "sales.edit_draft": true }, "sales.edit_draft"),
    true
  );
  assert.equal(
    hasShopCapability("manager", { "offers.manage": false }, "offers.manage"),
    false
  );
});

test("unknown roles and malformed permission overrides fail closed", () => {
  assert.equal(hasShopCapability("tenant_owner", {}, "sales.create"), false);
  assert.equal(hasShopCapability("cashier", ["sales.create"], "sales.create"), false);
  assert.equal(hasShopCapability("cashier", { "sales.create": "yes" }, "sales.create"), false);
  assert.equal(hasShopCapability("cashier", { "unknown.capability": true }, "sales.create"), false);
});

test("finance, quotation and challan permissions follow operational roles", () => {
  assert.equal(hasShopCapability("shop_owner", {}, "finance.transaction.manage"), true);
  assert.equal(hasShopCapability("manager", {}, "finance.transaction.manage"), true);
  assert.equal(hasShopCapability("accountant", {}, "finance.transaction.manage"), true);
  assert.equal(hasShopCapability("cashier", {}, "finance.transaction.manage"), false);
  assert.equal(hasShopCapability("manager", {}, "quotation.manage"), true);
  assert.equal(hasShopCapability("cashier", {}, "quotation.manage"), true);
  assert.equal(hasShopCapability("stock_operator", {}, "challan.manage"), true);
  assert.equal(hasShopCapability("cashier", {}, "challan.manage"), false);
});
