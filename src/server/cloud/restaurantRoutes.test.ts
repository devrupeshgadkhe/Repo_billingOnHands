import test from "node:test";
import assert from "node:assert/strict";
import { calculateRestaurantDraftTotals, parseRestaurantDraftLines } from "./restaurantRoutes.ts";

const itemId = "11111111-1111-4111-8111-111111111111";
const line = {
  itemId, itemName: "Paneer Tikka", quantity: "2", unit: "plate",
  unitPrice: "180.00", portionLabel: "Full", modifiers: ["less spicy"],
  kitchenStation: "Tandoor", notes: "No onion"
};

test("restaurant draft parser accepts a valid line and normalizes optional values", () => {
  const parsed = parseRestaurantDraftLines([line]);
  assert.equal(parsed?.length, 1);
  assert.equal(parsed?.[0].itemId, itemId);
  assert.equal(parsed?.[0].quantity, "2");
  assert.equal(parsed?.[0].portionLabel, "Full");
});

test("restaurant draft parser rejects invalid identifiers, quantities and prices", () => {
  assert.equal(parseRestaurantDraftLines([{ ...line, itemId: "bad" }]), null);
  assert.equal(parseRestaurantDraftLines([{ ...line, quantity: "0" }]), null);
  assert.equal(parseRestaurantDraftLines([{ ...line, unitPrice: "-10" }]), null);
  assert.equal(parseRestaurantDraftLines([]), null);
});

test("restaurant order totals are calculated with two-decimal rounding", () => {
  const parsed = parseRestaurantDraftLines([line, { ...line, quantity: "1", unitPrice: "99.99" }]);
  assert.ok(parsed);
  assert.deepEqual(calculateRestaurantDraftTotals(parsed), { subtotal: "459.99", total: "459.99" });
});
