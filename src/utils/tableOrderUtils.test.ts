import assert from "node:assert/strict";
import test from "node:test";
import {
  computeFallbackRunningTotal,
  restoreRunningLinesFromTable,
  sanitizeRestaurantTable
} from "./tableOrderUtils.js";

test("occupied table normalization retains invoice identity, draft, and running items", () => {
  const table = sanitizeRestaurantTable({
    id: "table-test-1",
    tableNumber: "T-1",
    capacity: 4,
    status: "occupied",
    currentOrderId: "order-test-1",
    currentOrderInvoiceNumber: "INV-2026-701",
    currentOrderDraft: {
      invoiceNumber: "INV-2026-701",
      invoiceDate: "2026-12-18",
      selectedPartyId: "walkin_customer",
      partySearchText: "Test Guest",
      partyName: "Test Guest",
      paymentType: "cash",
      paidAmount: 0,
      billingMode: "gst",
      notes: "No onion"
    },
    runningItems: [{
      itemId: "dish-1",
      itemName: "Paneer Tikka",
      quantity: 2,
      customPrice: 100,
      discount: 0,
      discountType: "percent",
      gstRate: 5
    }],
    runningExtraCharges: [{ title: "Service Charge", amount: 10 }],
    runningNotes: "No onion",
    runningBillingMode: "gst",
    runningPartyId: "walkin_customer",
    runningPartyName: "Test Guest",
    currentOrderTotal: 0
  });

  assert.equal(table.currentOrderInvoiceNumber, "INV-2026-701");
  assert.equal(table.currentOrderDraft?.partyName, "Test Guest");
  assert.equal(table.runningItems?.length, 1);
  assert.equal(table.runningItemsSummary, "2x Paneer Tikka");
  assert.equal(table.currentOrderTotal, 220);
});

test("restoring a saved table returns its original POS line details", () => {
  const table = sanitizeRestaurantTable({
    id: "table-test-2",
    tableNumber: "T-2",
    capacity: 2,
    status: "occupied",
    currentOrderInvoiceNumber: "INV-2026-702",
    runningItems: [{
      itemId: "dish-2",
      itemName: "Veg Biryani",
      quantity: 1.5,
      customPrice: 180,
      discount: 10,
      discountType: "amount",
      gstRate: 5,
      portionLabel: "Half"
    }]
  });

  const restored = restoreRunningLinesFromTable(table, [], rate => Number(rate) || 0);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].itemName, "Veg Biryani");
  assert.equal(restored[0].quantity, 1.5);
  assert.equal(restored[0].customPrice, 180);
  assert.equal(restored[0].discountType, "amount");
  assert.equal(restored[0].portionLabel, "Half");
});

test("available and cleaning tables clear settled order metadata", () => {
  for (const status of ["available", "cleaning"] as const) {
    const table = sanitizeRestaurantTable({
      id: `table-${status}`,
      tableNumber: "T-3",
      capacity: 4,
      status,
      currentOrderId: "old-order",
      currentOrderInvoiceNumber: "INV-OLD",
      currentOrderDraft: { invoiceNumber: "INV-OLD", partyName: "Old Guest" },
      runningItems: [{ itemId: "dish-3", itemName: "Old Item", quantity: 1, customPrice: 50 }],
      runningExtraCharges: [{ title: "Extra", amount: 5 }]
    });

    assert.equal(table.currentOrderInvoiceNumber, undefined);
    assert.equal(table.currentOrderDraft, undefined);
    assert.equal(table.currentOrderId, undefined);
    assert.deepEqual(table.runningItems, []);
    assert.deepEqual(table.runningExtraCharges, []);
    assert.equal(table.currentOrderTotal, 0);
  }
});

test("non-GST running total excludes line tax but retains extra charges", () => {
  const total = computeFallbackRunningTotal(
    [{ itemId: "dish-4", quantity: 2, customPrice: 100, discount: 0, gstRate: 5 }],
    [{ title: "Packing", amount: 15 }],
    "non_gst"
  );
  assert.equal(total, 215);
});


test("legacy occupied table snapshots migrate into canonical running-order fields", () => {
  const table = sanitizeRestaurantTable({
    id: "table-legacy-1",
    tableNumber: "T-9",
    capacity: 4,
    status: "occupied",
    currentOrderInvoiceNumber: "INV-LEGACY-9",
    currentOrderItems: [{
      itemId: "legacy-dish",
      itemName: "Legacy Thali",
      quantity: 2,
      price: 125,
      gstRate: 5
    }],
    currentOrderExtraCharges: [{ title: "Packing", amount: 10 }],
    currentOrderNotes: "Less spicy",
    currentOrderDraft: {
      partyName: "Legacy Guest",
      selectedPartyId: "walkin_customer",
      billingMode: "gst"
    },
    currentOrderTotal: 272.5
  });

  assert.equal(table.runningItems?.length, 1);
  assert.equal(table.runningItems?.[0].itemName, "Legacy Thali");
  assert.equal(table.runningItems?.[0].customPrice, 125);
  assert.deepEqual(table.runningExtraCharges, [{ title: "Packing", amount: 10 }]);
  assert.equal(table.runningNotes, "Less spicy");
  assert.equal(table.runningPartyName, "Legacy Guest");
  assert.equal(table.runningPartyId, "walkin_customer");
  assert.equal(table.currentOrderTotal, 272.5);
});
