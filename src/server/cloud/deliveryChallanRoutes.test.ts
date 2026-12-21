import assert from "node:assert/strict";
import test from "node:test";
import { aggregateChallanStockRequirements } from "./deliveryChallanRoutes.ts";

test("challan dispatch aggregates repeated item and godown lines before checking stock", () => {
  const result = aggregateChallanStockRequirements([
    { item_id: "item-b", godown_id: "godown-1", quantity: "2.125", track_stock: true },
    { item_id: "item-a", godown_id: "godown-2", quantity: "3.000", track_stock: true },
    { item_id: "item-b", godown_id: "godown-1", quantity: "1.375", track_stock: true },
    { item_id: "item-b", godown_id: "godown-1", quantity: "99.000", track_stock: false }
  ]);

  assert.deepEqual(result, [
    { itemId: "item-a", godownId: "godown-2", quantity: 3 },
    { itemId: "item-b", godownId: "godown-1", quantity: 3.5 }
  ]);
});

test("challan dispatch stock requirements are deterministic and empty when every item is non-stock", () => {
  assert.deepEqual(aggregateChallanStockRequirements([
    { item_id: "item-z", godown_id: "godown-9", quantity: "1", track_stock: false }
  ]), []);
});
