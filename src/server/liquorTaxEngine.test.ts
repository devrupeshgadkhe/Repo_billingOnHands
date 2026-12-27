import assert from "node:assert/strict";
import test from "node:test";
import { calculateLiquorTaxBreakdown } from "./liquorTaxEngine.ts";
import type { LiquorTaxRule } from "../types.js";

const rule = (overrides: Partial<LiquorTaxRule> = {}): LiquorTaxRule => ({
  id: "vat-imfl", name: "VAT IMFL", kind: "vat", ratePercent: 65,
  productTypes: ["IMFL"], appliesTo: ["counter_sale", "wholesale_sale"],
  effectiveFrom: "2026-04-01", enabled: true, priceInclusive: false, collectFromBuyer: true,
  ...overrides
});

test("applies multiple independent tax components and returns a category summary", () => {
  const result = calculateLiquorTaxBreakdown(1000, [
    rule(),
    rule({ id: "excise", name: "Excise embedded in MRP", kind: "excise", ratePercent: 10, priceInclusive: true, collectFromBuyer: false })
  ], { transaction: "counter_sale", productType: "IMFL", date: "2026-12-27", buyerUse: "personal_retail" });
  assert.equal(result.totalTax, 740.91);
  assert.equal(result.amountToCollect, 650);
  assert.equal(result.embeddedTax, 90.91);
  assert.equal(result.byKind.vat, 650);
  assert.equal(result.byKind.excise, 90.91);
});

test("exempts personal-use retail buyers from TCS but permits business buyer collection", () => {
  const tcs = rule({ id: "tcs", kind: "tcs", ratePercent: 2, appliesTo: ["wholesale_sale"] });
  const personal = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "wholesale_sale", productType: "IMFL", date: "2026-04-01", buyerUse: "personal_retail"
  });
  const business = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "wholesale_sale", productType: "IMFL", date: "2026-04-01", buyerUse: "business"
  });
  assert.equal(personal.amountToCollect, 0);
  const unknown = calculateLiquorTaxBreakdown(10000, [tcs], { transaction: "wholesale_sale", productType: "IMFL", date: "2026-04-01", buyerUse: "unknown" });
  assert.equal(unknown.amountToCollect, 0);
  assert.equal(business.amountToCollect, 200);
});

test("honours transaction, product and effective-date scopes", () => {
  const result = calculateLiquorTaxBreakdown(1000, [rule()], {
    transaction: "purchase", productType: "Wine", date: "2026-03-31", buyerUse: "business"
  });
  assert.equal(result.lines.length, 0);
  assert.equal(result.amountToCollect, 0);
});

test("does not double-charge price-inclusive components", () => {
  const result = calculateLiquorTaxBreakdown(1000, [
    rule({ priceInclusive: true })
  ], { transaction: "counter_sale", productType: "IMFL", date: "2026-05-01" });
  assert.equal(result.totalTax, 393.94);
  assert.equal(result.embeddedTax, 393.94);
  assert.equal(result.amountToCollect, 0);
});

test("rejects invalid bases and dates", () => {
  assert.throws(() => calculateLiquorTaxBreakdown(-1, [], {
    transaction: "counter_sale", productType: "Wine", date: "2026-01-01"
  }), RangeError);
  assert.throws(() => calculateLiquorTaxBreakdown(100, [], {
    transaction: "counter_sale", productType: "Wine", date: "01-01-2026"
  }), TypeError);
});
