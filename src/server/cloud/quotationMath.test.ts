import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuotationTotals } from "./quotationMath.ts";

test("quotation preview matches cloud API line-level rounding and document totals", () => {
  const result = calculateQuotationTotals(
    [{ quantity: "3", unitPrice: "10.005", discountAmount: "0.01", gstRate: "18.5" }],
    [{ amount: "2.50" }],
    "1.00",
  );
  assert.deepEqual(result, {
    subtotal: 30.02,
    lineDiscount: 0.01,
    overallDiscount: 1,
    taxTotal: 5.55,
    extraChargesTotal: 2.5,
    totalAmount: 37.06,
    valid: true,
    validationError: "",
  });
});

test("quotation preview rejects a line discount above its gross amount", () => {
  const result = calculateQuotationTotals(
    [{ quantity: "2", unitPrice: "10.00", discountAmount: "20.01", gstRate: "5" }],
    [],
    "0",
  );
  assert.equal(result.valid, false);
  assert.match(result.validationError, /Line 1/);
});

test("quotation preview rejects an overall discount above net subtotal", () => {
  const result = calculateQuotationTotals(
    [{ quantity: "2", unitPrice: "10.00", discountAmount: "1.00", gstRate: "5" }],
    [],
    "19.01",
  );
  assert.equal(result.valid, false);
  assert.match(result.validationError, /taxable subtotal/);
});

test("quotation preview rejects malformed and non-positive extra charges", () => {
  const result = calculateQuotationTotals(
    [{ quantity: "1", unitPrice: "10", discountAmount: "0", gstRate: "0" }],
    [{ amount: "0" }],
    "0",
  );
  assert.equal(result.valid, false);
  assert.match(result.validationError, /Extra charge 1/);
});

test("quotation preview rounds each line tax before summing", () => {
  const result = calculateQuotationTotals(
    [
      { quantity: "1", unitPrice: "0.05", discountAmount: "0", gstRate: "10" },
      { quantity: "1", unitPrice: "0.05", discountAmount: "0", gstRate: "10" },
    ],
    [],
    "0",
  );
  assert.equal(result.taxTotal, 0.02);
  assert.equal(result.totalAmount, 0.12);
});
