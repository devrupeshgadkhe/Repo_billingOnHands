import test from "node:test";
import assert from "node:assert/strict";
import {
  hasLocalModulePermission,
  resolveLocalPermissionRequirement
} from "./localModulePermissions.js";

test("maps local business routes to their module and HTTP capability", () => {
  assert.deepEqual(resolveLocalPermissionRequirement("GET", "/items"), { module: "items", action: "view" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/items"), { module: "items", action: "create" });
  assert.deepEqual(resolveLocalPermissionRequirement("DELETE", "/items/item-1"), { module: "items", action: "delete" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/offers/offer-1/toggle"), { module: "offers", action: "update" });
  assert.deepEqual(resolveLocalPermissionRequirement("PATCH", "/quotations/q-1/status"), { module: "quotations", action: "update" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/challans/ch-1/cancel"), { module: "challans", action: "update" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/tables/item"), { module: "tables", action: "update" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/transactions"), { module: "transactions", action: "create" });
});

test("invoice capabilities follow sale or purchase type, including delete lookup", () => {
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/invoices", { type: "purchase_return" }), { module: "purchases", action: "create" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/invoices", { type: "sale" }), { module: "sales", action: "create" });
  assert.deepEqual(
    resolveLocalPermissionRequirement("DELETE", "/invoices/inv-1", undefined, (id) => id === "inv-1" ? "purchase" : undefined),
    { module: "purchases", action: "delete" }
  );
});

test("unknown and deliberately public endpoints are not assigned a business capability", () => {
  assert.equal(resolveLocalPermissionRequirement("GET", "/health"), null);
  assert.equal(resolveLocalPermissionRequirement("POST", "/public/table-order"), null);
  assert.equal(resolveLocalPermissionRequirement("GET", "/db"), null);
});

test("owner and admin bypass module flags while staff need an explicit true capability", () => {
  const requirement = { module: "sales" as const, action: "create" as const };
  assert.equal(hasLocalModulePermission({ role: "owner", permissions: {} }, requirement), true);
  assert.equal(hasLocalModulePermission({ role: "ADMIN", permissions: {} }, requirement), true);
  assert.equal(hasLocalModulePermission({ role: "cashier", permissions: { sales: { create: true } } }, requirement), true);
  assert.equal(hasLocalModulePermission({ role: "cashier", permissions: { sales: { create: false } } }, requirement), false);
  assert.equal(hasLocalModulePermission({ role: "cashier", permissions: { sales: { create: 1 } } }, requirement), false);
  assert.equal(hasLocalModulePermission({ role: "cashier" }, requirement), false);
  assert.equal(hasLocalModulePermission(null, requirement), false);
});

test("capabilities are isolated by module and action", () => {
  const actor = { role: "staff", permissions: {
    items: { view: true, create: false, update: false, delete: false },
    sales: { view: true, create: true, update: false, delete: false }
  } };
  assert.equal(hasLocalModulePermission(actor, { module: "items", action: "view" }), true);
  assert.equal(hasLocalModulePermission(actor, { module: "items", action: "create" }), false);
  assert.equal(hasLocalModulePermission(actor, { module: "sales", action: "create" }), true);
  assert.equal(hasLocalModulePermission(actor, { module: "purchases", action: "create" }), false);
});
