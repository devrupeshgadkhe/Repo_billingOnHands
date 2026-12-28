import test from "node:test";
import assert from "node:assert/strict";
import { applyLiquorPurchaseDiscount } from "./liquorPurchaseMath.ts";

test("purchase line discount reduces the posted line value", () => {
  assert.deepEqual(applyLiquorPurchaseDiscount(1250, 50), {
    grossAmount: 1250, discountAmount: 50, lineCost: 1200
  });
});

test("purchase line discount accepts zero and rounds currency to paise", () => {
  assert.deepEqual(applyLiquorPurchaseDiscount(100.005, 0), {
    grossAmount: 100.01, discountAmount: 0, lineCost: 100.01
  });
});

test("purchase line discount cannot exceed gross line amount", () => {
  assert.throws(() => applyLiquorPurchaseDiscount(100, 100.01), /cannot exceed/);
});

test("purchase line discount rejects negative or non-finite values", () => {
  assert.throws(() => applyLiquorPurchaseDiscount(100, -1), /discount must be/);
  assert.throws(() => applyLiquorPurchaseDiscount(Number.NaN, 0), /amount must be/);
});
