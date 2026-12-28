import test from "node:test";
import assert from "node:assert/strict";
import { parseCloudLiquorTaxRules, readCloudLiquorTaxRules } from "./liquorTaxSettingsRoutes.ts";

const baseRule = {
  id: "vat-main", name: "Configured VAT", kind: "vat", ratePercent: 0,
  productTypes: ["IMFL"], appliesTo: ["counter_sale", "wholesale_sale"],
  effectiveFrom: "2026-01-01", enabled: true, priceInclusive: true, collectFromBuyer: false
};

test("accepts empty tax rules and editable zero-rate non-TCS templates", () => {
  assert.deepEqual(parseCloudLiquorTaxRules([]), []);
  assert.equal(parseCloudLiquorTaxRules([baseRule])?.[0]?.ratePercent, 0);
});

test("rejects duplicate rule IDs and unknown properties", () => {
  assert.equal(parseCloudLiquorTaxRules([baseRule, baseRule]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, unexpected: true }]), null);
});

test("rejects malformed scopes, dates, rates and booleans", () => {
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, appliesTo: ["counter_sale", "counter_sale"] }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, effectiveFrom: "01-01-2026" }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, ratePercent: Number.NaN }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, enabled: "true" }]), null);
});

test("requires statutory 2% buyer-collected non-inclusive TCS for liquor sales from 1 April 2026", () => {
  const valid = { ...baseRule, id: "tcs", name: "TCS", kind: "tcs", ratePercent: 2,
    appliesTo: ["counter_sale", "wholesale_sale"], effectiveFrom: "2026-04-01",
    priceInclusive: false, collectFromBuyer: true };
  assert.notEqual(parseCloudLiquorTaxRules([valid]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...valid, ratePercent: 1 }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...valid, priceInclusive: true }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...valid, collectFromBuyer: false }]), null);
});

test("rejects outdated TCS rules that remain active after the statutory rate change", () => {
  const old = { ...baseRule, id: "tcs-old", kind: "tcs", ratePercent: 1,
    appliesTo: ["counter_sale"], effectiveFrom: "2025-04-01",
    priceInclusive: false, collectFromBuyer: true };
  assert.equal(parseCloudLiquorTaxRules([old]), null);
  assert.deepEqual(readCloudLiquorTaxRules(null), []);
  assert.throws(() => readCloudLiquorTaxRules("{broken"), /Stored liquor tax rules are invalid/);
});

test("liquor tax settings reject impossible effective dates and accept leap days", () => {
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, effectiveFrom: "2026-02-30" }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, effectiveTo: "2026-04-31" }]), null);
  assert.equal(parseCloudLiquorTaxRules([{ ...baseRule, effectiveFrom: "2024-02-29" }])?.length, 1);
});
