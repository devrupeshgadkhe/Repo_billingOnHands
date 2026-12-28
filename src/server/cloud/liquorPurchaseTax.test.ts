import test from "node:test";
import assert from "node:assert/strict";
import { calculateLiquorPurchaseTax, prorateLiquorPurchaseTaxSnapshot } from "./liquorPurchaseTax.ts";
import type { CloudLiquorTaxRule } from "./liquorTaxSettingsRoutes.ts";

const rule = (overrides: Partial<CloudLiquorTaxRule> = {}): CloudLiquorTaxRule => ({
  id: "gst-5", name: "GST 5%", kind: "gst", ratePercent: 5, productTypes: ["mixer"],
  appliesTo: ["purchase"], effectiveFrom: "2026-01-01", enabled: true,
  priceInclusive: false, collectFromBuyer: true, ...overrides
});

test("purchase tax uses saved rule rate and computes separate and inclusive amounts", () => {
  const result = calculateLiquorPurchaseTax(1000, [
    { ruleId: "gst-5", taxCreditable: true }, { ruleId: "excise-10", taxCreditable: false }
  ], [rule(), rule({ id: "excise-10", name: "Excise embedded", kind: "excise", ratePercent: 10, productTypes: [], priceInclusive: true, collectFromBuyer: false })], "mixer", "2026-06-01");
  assert.equal(result.taxTotal, 140.91);
  assert.equal(result.embeddedTaxTotal, 90.91);
  assert.equal(result.separatelyCollectedTaxTotal, 50);
  assert.equal(result.nonCreditableTaxTotal, 0);
});

test("purchase tax rejects disabled, wrong-scope, wrong-product and out-of-date rules", () => {
  assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "x" }], [rule({ id: "x", enabled: false })], "mixer", "2026-06-01"), /no longer active/);
  assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "x" }], [rule({ id: "x", appliesTo: ["counter_sale"] })], "mixer", "2026-06-01"), /not configured for purchases/);
  assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "x" }], [rule({ id: "x", productTypes: ["spirit"] })], "mixer", "2026-06-01"), /does not apply/);
  assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "x" }], [rule({ id: "x", effectiveFrom: "2027-01-01" })], "mixer", "2026-06-01"), /not effective/);
});

test("purchase tax validates operator rate overrides and rejects duplicate selections", () => {
  assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "gst-5" }, { ruleId: "gst-5" }], [rule()], "mixer", "2026-06-01"), /duplicated/);
  assert.equal(calculateLiquorPurchaseTax(100, [{ ruleId: "gst-5", ratePercent: 7, taxCreditable: true }], [rule()], "mixer", "2026-06-01").components[0]?.ratePercent, 7);
  assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "gst-5", ratePercent: 1001 }], [rule()], "mixer", "2026-06-01"), /between 0 and 1000/);
});

test("non-creditable tax is added to landed cost while TCS is tracked separately", () => {
  const result = calculateLiquorPurchaseTax(1000, [
    { ruleId: "vat-nc", taxCreditable: false }, { ruleId: "tcs-2", taxCreditable: false }
  ], [
    rule({ id: "vat-nc", kind: "vat", ratePercent: 10, collectFromBuyer: false }),
    rule({ id: "tcs-2", kind: "tcs", ratePercent: 2, productTypes: [], collectFromBuyer: true })
  ], "mixer", "2026-06-01");
  assert.equal(result.taxTotal, 100);
  assert.equal(result.tcsTotal, 20);
  assert.equal(result.separatelyCollectedTaxTotal, 20);
  assert.equal(result.nonCreditableTaxTotal, 100);
});

test("purchase return aggregate totals reconcile to individually rounded components", () => {
  const original = calculateLiquorPurchaseTax(0.1, [
    { ruleId: "gst-a", taxCreditable: true }, { ruleId: "gst-b", taxCreditable: true }
  ], [rule({ id: "gst-a" }), rule({ id: "gst-b" })], "mixer", "2026-06-01");
  const partial = prorateLiquorPurchaseTaxSnapshot(original, 0.5);
  assert.equal(partial.components.reduce((sum, component) => sum + component.amount, 0), partial.taxTotal);
  assert.equal(partial.taxTotal, 0.02);
});

test("partial purchase return reverses every original component including embedded tax and TCS", () => {
  const original = calculateLiquorPurchaseTax(1000, [
    { ruleId: "gst-5", taxCreditable: true },
    { ruleId: "excise-10", taxCreditable: false },
    { ruleId: "vat-3", taxCreditable: false },
    { ruleId: "tcs-2", taxCreditable: false }
  ], [
    rule({ id: "gst-5", ratePercent: 5 }),
    rule({ id: "excise-10", kind: "excise", ratePercent: 10, productTypes: [], priceInclusive: true, collectFromBuyer: false }),
    rule({ id: "vat-3", kind: "vat", ratePercent: 3, productTypes: [], collectFromBuyer: false }),
    rule({ id: "tcs-2", kind: "tcs", ratePercent: 2, productTypes: [], collectFromBuyer: true })
  ], "mixer", "2026-06-01");
  const returned = prorateLiquorPurchaseTaxSnapshot(original, 0.4);
  assert.equal(returned.components.length, 4);
  assert.equal(returned.taxTotal, 68.36);
  assert.equal(returned.embeddedTaxTotal, 36.36);
  assert.equal(returned.separatelyCollectedTaxTotal, 28);
  assert.equal(returned.tcsTotal, 8);
  assert.equal(returned.nonCreditableTaxTotal, 12);
  assert.deepEqual(returned.components.map(component => component.amount), [20, 36.36, 12, 8]);
});

test("purchase return prorates the original snapshot and never needs current tax rules", () => {
  const original = calculateLiquorPurchaseTax(1000, [{ ruleId: "gst-5", taxCreditable: true }], [rule()], "mixer", "2026-06-01");
  const partial = prorateLiquorPurchaseTaxSnapshot(original, 0.25);
  assert.equal(partial.separatelyCollectedTaxTotal, 12.5);
  assert.equal(partial.taxTotal, 12.5);
  assert.equal(partial.components[0]?.taxableBase, 250);
  assert.throws(() => prorateLiquorPurchaseTaxSnapshot(original, 1.1), /between zero and one/);
});

test("purchase tax rejects impossible calendar dates and accepts leap days", () => {
  for (const purchaseDate of ["2026-02-30", "2026-04-31", "2026-13-01", "2026-00-10", "not-a-date"]) {
    assert.throws(() => calculateLiquorPurchaseTax(100, [{ ruleId: "gst-5" }], [rule()], "mixer", purchaseDate), /real calendar date/);
  }
  const result = calculateLiquorPurchaseTax(100, [{ ruleId: "gst-5" }], [rule({ effectiveFrom: "2024-01-01" })], "mixer", "2024-02-29");
  assert.equal(result.taxTotal, 5);
});
