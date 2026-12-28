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

test("applies 2% TCS to retail and business liquor buyers from 1 April 2026", () => {
  const tcs = rule({ id: "tcs", kind: "tcs", ratePercent: 2, appliesTo: ["counter_sale", "wholesale_sale"] });
  const personalRetail = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "counter_sale", productType: "IMFL", date: "2026-04-01", buyerUse: "personal_retail"
  });
  const business = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "wholesale_sale", productType: "IMFL", date: "2026-04-01", buyerUse: "business"
  });
  const unknown = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "counter_sale", productType: "IMFL", date: "2026-04-01", buyerUse: "unknown"
  });
  const declaredExemption = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "wholesale_sale", productType: "IMFL", date: "2026-04-01",
    buyerUse: "business", tcsExemptionDeclared: true
  });
  assert.equal(personalRetail.amountToCollect, 200);
  assert.equal(business.amountToCollect, 200);
  assert.equal(unknown.amountToCollect, 200);
  assert.equal(declaredExemption.amountToCollect, 0);
});

test("preserves the pre-1-April-2026 personal retail TCS exemption for historical bills", () => {
  const tcs = rule({ id: "tcs-old", kind: "tcs", ratePercent: 1, appliesTo: ["counter_sale"], effectiveFrom: "2025-04-01" });
  const result = calculateLiquorTaxBreakdown(10000, [tcs], {
    transaction: "counter_sale", productType: "IMFL", date: "2025-12-31", buyerUse: "personal_retail"
  });
  assert.equal(result.amountToCollect, 0);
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


test("liquor tax engine rejects impossible calendar dates", () => {
  const baseRule: LiquorTaxRule = {
    id: "date-check", name: "Date check", kind: "vat", ratePercent: 5,
    productTypes: [], appliesTo: ["counter_sale"], effectiveFrom: "2026-01-01",
    enabled: true, priceInclusive: false, collectFromBuyer: true
  };
  for (const date of ["2026-02-30", "2026-13-01", "2026-00-10", "not-a-date"]) {
    assert.throws(() => calculateLiquorTaxBreakdown(100, [baseRule], {
      transaction: "counter_sale", productType: "IMFL", date
    }), /real calendar date/);
  }
});

test("liquor tax engine accepts a valid leap-day date", () => {
  const baseRule: LiquorTaxRule = {
    id: "leap-day", name: "Leap day", kind: "vat", ratePercent: 5,
    productTypes: [], appliesTo: ["counter_sale"], effectiveFrom: "2024-01-01",
    enabled: true, priceInclusive: false, collectFromBuyer: true
  };
  const result = calculateLiquorTaxBreakdown(100, [baseRule], {
    transaction: "counter_sale", productType: "IMFL", date: "2024-02-29"
  });
  assert.equal(result.amountToCollect, 5);
});
