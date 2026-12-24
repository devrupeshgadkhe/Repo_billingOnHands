import test from "node:test";
import assert from "node:assert/strict";
import type { DatabaseState } from "../types.js";
import { projectLocalDatabaseStateForActor } from "./localDatabaseProjection.js";

const fixture = (): DatabaseState => ({
  business: { name: "Projection Test", state: "Maharashtra" } as DatabaseState["business"],
  items: [{ id: "item-1", name: "Tea", purchasePrice: 12, salePrice: 20 } as DatabaseState["items"][number]],
  parties: [{ id: "party-1", name: "Customer" } as DatabaseState["parties"][number]],
  invoices: [
    { id: "sale-1", type: "sale", totalAmount: 100 } as DatabaseState["invoices"][number],
    { id: "sale-return-1", type: "sale_return", totalAmount: 10 } as DatabaseState["invoices"][number],
    { id: "purchase-1", type: "purchase", totalAmount: 50 } as DatabaseState["invoices"][number],
    { id: "purchase-return-1", type: "purchase_return", totalAmount: 5 } as DatabaseState["invoices"][number]
  ],
  godowns: [{ id: "godown-1" } as NonNullable<DatabaseState["godowns"]>[number]],
  stockTransfers: [{ id: "transfer-1" } as NonNullable<DatabaseState["stockTransfers"]>[number]],
  offers: [{ id: "offer-1" } as NonNullable<DatabaseState["offers"]>[number]],
  challans: [{ id: "challan-1" } as NonNullable<DatabaseState["challans"]>[number]],
  quotations: [{ id: "quotation-1" } as NonNullable<DatabaseState["quotations"]>[number]],
  users: [{ username: "owner", name: "Owner", role: "owner", passwordHash: "secret" }],
  transactions: [{ id: "expense-1", amount: 75 } as DatabaseState["transactions"][number]],
  tables: [{ id: "table-1" } as NonNullable<DatabaseState["tables"]>[number]],
  kitchenConsumptions: [{ id: "consumption-1" } as NonNullable<DatabaseState["kitchenConsumptions"]>[number]],
  serviceJobs: [{ id: "job-1" } as NonNullable<DatabaseState["serviceJobs"]>[number]],
  liquorShop: {
    settings: { exciseLicenseNo: "EXCISE-SECRET", defaultClosingTime: "22:00" },
    products: [{ id: "liquor-1", purchasePricePerBottle: 40, landedCostPerBottle: 42, counterRatePerBottle: 80 }],
    suppliers: [{ id: "supplier-1" }],
    purchases: [{ id: "liquor-purchase-1" }],
    wholesaleParties: [{ id: "wholesale-party-1" }],
    rateCards: [{ id: "rate-card-1" }],
    rateOverrides: [{ id: "rate-override-1" }],
    wholesaleSales: [{ id: "wholesale-sale-1" }],
    counterSales: [{ id: "counter-sale-1" }],
    stockMovements: [{ id: "stock-movement-1" }],
    returns: [
      { id: "sale-return", returnType: "sale_return" },
      { id: "purchase-return", returnType: "purchase_return" }
    ],
    payments: [
      { id: "customer-payment", direction: "receive_wholesale" },
      { id: "supplier-payment", direction: "pay_supplier" }
    ],
    dailyClosings: [{ id: "closing-1" }],
    auditLogs: [{ id: "audit-1" }]
  } as unknown as NonNullable<DatabaseState["liquorShop"]>
});

const permissions = {
  items: { view: true },
  parties: { view: false },
  sales: { view: true },
  purchases: { view: false },
  godowns: { view: false },
  offers: { view: false },
  challans: { view: false },
  quotations: { view: false },
  transactions: { view: false },
  tables: { view: true },
  liquor_rate_cards: { view: false },
  liquor_daily_closing: { view: false },
  settings: { view: false }
};

test("owner/admin retain full bootstrap data; only user DTO sanitization remains downstream", () => {
  const state = fixture();
  assert.equal(projectLocalDatabaseStateForActor(state, { role: "owner", permissions: {} }), state);
  assert.equal(projectLocalDatabaseStateForActor(state, { role: "admin", permissions: {} }), state);
});

test("employee projection applies view permissions independently and never includes user directory", () => {
  const state = fixture();
  const projected = projectLocalDatabaseStateForActor(state, { role: "cashier", permissions });
  assert.deepEqual(projected.items.map(item => item.id), ["item-1"]);
  assert.deepEqual(projected.parties, []);
  assert.deepEqual(projected.invoices.map(invoice => invoice.id), ["sale-1", "sale-return-1"]);
  assert.deepEqual(projected.transactions, []);
  assert.deepEqual(projected.godowns, []);
  assert.deepEqual(projected.stockTransfers, []);
  assert.deepEqual(projected.offers, []);
  assert.deepEqual(projected.challans, []);
  assert.deepEqual(projected.quotations, []);
  assert.equal(projected.users, undefined);
  assert.deepEqual(projected.tables?.map(table => table.id), ["table-1"]);
  assert.deepEqual(projected.kitchenConsumptions?.map(entry => entry.id), ["consumption-1"]);
  assert.deepEqual(projected.serviceJobs?.map(job => job.id), ["job-1"]);
});

test("liquor bootstrap hides purchase costs, supplier data, audit details and ungranted ledgers", () => {
  const projected = projectLocalDatabaseStateForActor(fixture(), { role: "cashier", permissions });
  const liquor = projected.liquorShop!;
  assert.equal(liquor.products.length, 1);
  assert.equal(liquor.products[0].purchasePricePerBottle, 0);
  assert.equal(liquor.products[0].landedCostPerBottle, 0);
  assert.deepEqual(liquor.suppliers, []);
  assert.deepEqual(liquor.purchases, []);
  assert.deepEqual(liquor.wholesaleParties, []);
  assert.deepEqual(liquor.rateCards, []);
  assert.deepEqual(liquor.rateOverrides, []);
  assert.deepEqual(liquor.wholesaleSales.map(entry => entry.id), ["wholesale-sale-1"]);
  assert.deepEqual(liquor.counterSales.map(entry => entry.id), ["counter-sale-1"]);
  assert.deepEqual(liquor.stockMovements, []);
  assert.deepEqual(liquor.returns.map(entry => entry.id), ["sale-return"]);
  assert.deepEqual(liquor.payments.map(entry => entry.id), ["customer-payment"]);
  assert.deepEqual(liquor.dailyClosings, []);
  assert.deepEqual(liquor.auditLogs, []);
  assert.equal(liquor.settings.exciseLicenseNo, "");
});

test("employees with no explicit capability receive empty protected collections", () => {
  const projected = projectLocalDatabaseStateForActor(fixture(), { role: "waiter", permissions: {} });
  assert.deepEqual(projected.items, []);
  assert.deepEqual(projected.parties, []);
  assert.deepEqual(projected.invoices, []);
  assert.deepEqual(projected.transactions, []);
  assert.equal(projected.users, undefined);
  assert.deepEqual(projected.liquorShop?.products, []);
});

test("projection never mutates persisted source data", () => {
  const state = fixture();
  const before = structuredClone(state);
  projectLocalDatabaseStateForActor(state, { role: "cashier", permissions });
  assert.deepEqual(state, before);
});

test("custom employees can receive the exact granted purchase and financial modules", () => {
  const state = fixture();
  const projected = projectLocalDatabaseStateForActor(state, {
    role: "manager",
    permissions: {
      purchases: { view: true },
      transactions: { view: true },
      items: { view: true },
      parties: { view: true }
    }
  });
  assert.deepEqual(projected.invoices.map(invoice => invoice.id), ["purchase-1", "purchase-return-1"]);
  assert.deepEqual(projected.transactions.map(entry => entry.id), ["expense-1"]);
  assert.deepEqual(projected.liquorShop?.purchases.map(entry => entry.id), ["liquor-purchase-1"]);
  assert.deepEqual(projected.liquorShop?.payments.map(entry => entry.id), ["supplier-payment"]);
  assert.equal(projected.liquorShop?.products[0].purchasePricePerBottle, 40);
});
