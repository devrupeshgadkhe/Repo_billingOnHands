import test from "node:test";
import assert from "node:assert/strict";
import {
  createLocalModulePermissionGate,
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

test("classifies AI parsers by the business capability they serve", () => {
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/ai/parse-invoice"), { module: "purchases", action: "create" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/scanner/parse-bill"), { module: "purchases", action: "create" });
  assert.deepEqual(resolveLocalPermissionRequirement("POST", "/ai/parse-items-list"), { module: "items", action: "create" });
});

test("marks AI diagnostics, Munimji key diagnostics and LAN discovery as owner/admin-only", () => {
  for (const [method, path] of [
    ["GET", "/ai/engine-signature"],
    ["GET", "/ai/quota-status"],
    ["GET", "/scanner/status"],
    ["GET", "/munimji/status"],
    ["POST", "/munimji/test-keys"],
    ["GET", "/server-info"]
  ]) {
    assert.deepEqual(resolveLocalPermissionRequirement(method, path), {
      module: "settings",
      action: method === "GET" ? "view" : "create",
      ownerAdminOnly: true
    });
  }
  const requirement = resolveLocalPermissionRequirement("GET", "/munimji/status")!;
  assert.equal(hasLocalModulePermission({ role: "owner", permissions: {} }, requirement), true);
  assert.equal(hasLocalModulePermission({ role: "admin", permissions: {} }, requirement), true);
  assert.equal(hasLocalModulePermission({ role: "manager", permissions: { settings: { view: true } } }, requirement), false);
  assert.equal(hasLocalModulePermission({ role: "cashier", permissions: { settings: { view: true } } }, requirement), false);
});

test("all cloud-sync endpoints and developer bootstrap credentials are owner/admin-only", () => {
  const protectedRoutes: Array<[string, string]> = [
    ["GET", "/cloud-sync/status"],
    ["POST", "/cloud-sync/validate"],
    ["POST", "/cloud-sync/subscription"],
    ["POST", "/cloud-sync/activate-license"],
    ["POST", "/cloud-sync/refresh-entitlement"],
    ["GET", "/cloud-sync/outbox"],
    ["POST", "/cloud-sync/test-connection"],
    ["POST", "/cloud-sync/sync-now"],
    ["POST", "/cloud-sync/bootstrap-package"],
    ["GET", "/enrollment/status"],
    ["POST", "/enrollment/claim-admin"],
    ["POST", "/enrollment/unlock"],
    ["GET", "/developer/status"],
    ["POST", "/developer/claim-admin"],
    ["POST", "/developer/unlock"]
  ];

  for (const [method, path] of protectedRoutes) {
    const requirement = resolveLocalPermissionRequirement(method, path);
    assert.ok(requirement, `Expected explicit protection for ${method} ${path}`);
    assert.equal(requirement.ownerAdminOnly, true, `${method} ${path} must be owner/admin-only`);
    assert.equal(hasLocalModulePermission({ role: "owner", permissions: {} }, requirement), true);
    assert.equal(hasLocalModulePermission({ role: "admin", permissions: {} }, requirement), true);
    assert.equal(hasLocalModulePermission({ role: "manager", permissions: { settings: { view: true, create: true, update: true } } }, requirement), false);
    assert.equal(hasLocalModulePermission({ role: "cashier", permissions: { settings: { view: true, create: true, update: true } } }, requirement), false);
  }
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

test("middleware returns 403 for a denied capability and does not call next", () => {
  const gate = createLocalModulePermissionGate();
  let nextCalled = false;
  let statusCode = 200;
  let payload: unknown;
  const req = { method: "POST", path: "/items", body: {} };
  const res = {
    locals: { localSessionUser: { role: "cashier", permissions: { items: { create: false } } } },
    setHeader: () => undefined,
    status: (code: number) => { statusCode = code; return res; },
    json: (value: unknown) => { payload = value; return res; }
  };
  gate(req as never, res as never, (() => { nextCalled = true; }) as never);
  assert.equal(statusCode, 403);
  assert.equal(nextCalled, false);
  assert.deepEqual(payload, {
    error: "Your account does not have permission to perform this action.",
    module: "items",
    action: "create"
  });
});

test("middleware allows an explicitly granted action and owner access", () => {
  const gate = createLocalModulePermissionGate();
  for (const actor of [
    { role: "cashier", permissions: { sales: { create: true } } },
    { role: "owner", permissions: {} }
  ]) {
    let nextCalled = false;
    const req = { method: "POST", path: "/invoices", body: { type: "sale" } };
    const res = { locals: { localSessionUser: actor }, setHeader: () => undefined, status: () => res, json: () => res };
    gate(req as never, res as never, (() => { nextCalled = true; }) as never);
    assert.equal(nextCalled, true);
  }
});
