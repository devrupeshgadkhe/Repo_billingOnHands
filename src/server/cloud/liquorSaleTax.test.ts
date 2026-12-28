import test from "node:test";
import assert from "node:assert/strict";
import { calculateLiquorSaleTax, prorateLiquorTaxBreakdown as prorateLiquorTaxBreakdownImported } from "./liquorSaleTax.ts";
import type { LiquorTaxRule } from "../../types.js";

const rule = (overrides: Partial<LiquorTaxRule> = {}): LiquorTaxRule => ({
  id: "vat-imfl", name: "Configured VAT", kind: "vat", ratePercent: 10,
  productTypes: ["IMFL"], appliesTo: ["counter_sale", "wholesale_sale"],
  effectiveFrom: "2026-04-01", enabled: true, priceInclusive: false, collectFromBuyer: true,
  ...overrides
});

test("counter and wholesale sales collect server-calculated configured tax", () => {
  const counter = calculateLiquorSaleTax(1000, [rule()], {
    transaction: "counter_sale", productType: "IMFL", date: "2026-12-28", buyerUse: "personal_retail"
  });
  const wholesale = calculateLiquorSaleTax(2500, [rule()], {
    transaction: "wholesale_sale", productType: "IMFL", date: "2026-12-28", buyerUse: "business"
  });
  assert.deepEqual([counter.baseAmount, counter.taxToCollect, counter.totalAmount], [1000, 100, 1100]);
  assert.deepEqual([wholesale.baseAmount, wholesale.taxToCollect, wholesale.totalAmount], [2500, 250, 2750]);
});

test("embedded tax is snapshotted but not added to the sale total twice", () => {
  const result = calculateLiquorSaleTax(1000, [
    rule({ priceInclusive: true, collectFromBuyer: false })
  ], { transaction: "counter_sale", productType: "IMFL", date: "2026-12-28", buyerUse: "personal_retail" });
  assert.equal(result.breakdown.embeddedTax, 90.91);
  assert.equal(result.taxToCollect, 0);
  assert.equal(result.totalAmount, 1000);
});

test("no configured, out-of-scope or ineffective rules leave the price unchanged", () => {
  const result = calculateLiquorSaleTax(500, [
    rule({ appliesTo: ["purchase"] }),
    rule({ id: "future", effectiveFrom: "2027-01-01" })
  ], { transaction: "counter_sale", productType: "IMFL", date: "2026-12-28", buyerUse: "personal_retail" });
  assert.equal(result.taxToCollect, 0);
  assert.equal(result.totalAmount, 500);
});

test("partial sale returns prorate the original tax snapshot without recalculating current rates", () => {
  const original = calculateLiquorSaleTax(1000, [rule()], {
    transaction: "wholesale_sale", productType: "IMFL", date: "2026-12-28", buyerUse: "business"
  });
  const { prorateLiquorTaxBreakdown } = requireProrate();
  const half = prorateLiquorTaxBreakdown(original.breakdown, 0.5);
  assert.equal(half.totalTax, 50);
  assert.equal(half.amountToCollect, 50);
  assert.equal(half.lines[0]?.taxableBase, 500);
});

function requireProrate() {
  // Keep the helper import static so the test runner can tree-shake/type-check it.
  return { prorateLiquorTaxBreakdown: prorateLiquorTaxBreakdownImported };
}
