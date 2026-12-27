import assert from "node:assert/strict";
import test from "node:test";
import { computePurchaseTotals, createEmptyLiquorShopState } from "./liquorService.ts";
import type { LiquorProduct, LiquorTaxRule } from "../types.js";

const product: LiquorProduct = {
  id: "sku-imfl", brandName: "Test Brand", productName: "Test Whisky", category: "Whisky",
  productType: "IMFL", sizeMl: 750, sizeLabel: "750 ml", bottlesPerCase: 10,
  purchaseUnit: "case", salesUnit: "bottle", openingStockBottles: 0, stockBottles: 0,
  minStockAlertBottles: 0, purchasePricePerBottle: 100, landedCostPerBottle: 100,
  mrp: 150, wholesaleRatePerBottle: 120, wholesaleRatePerCase: 1200,
  counterRatePerBottle: 150, hsnCode: "2208", gstRate: 0, isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
};

const taxRule = (overrides: Partial<LiquorTaxRule> = {}): LiquorTaxRule => ({
  id: "vat-rule", name: "Customer VAT", kind: "vat", ratePercent: 5,
  productTypes: ["IMFL"], appliesTo: ["purchase"], effectiveFrom: "2026-01-01",
  enabled: false, priceInclusive: false, collectFromBuyer: true, ...overrides
});

function stateWithRules(rules: LiquorTaxRule[]) {
  const state = createEmptyLiquorShopState();
  state.products = [product];
  state.settings.taxRules = rules;
  return state;
}

const line = (taxComponents: Array<{ ruleId: string; ratePercent?: number; taxCreditable?: boolean }>) => [{
  productId: product.id, cases: 1, looseBottles: 0, rateUnit: "case" as const,
  purchaseRate: 1000, taxComponents
}];

test("purchase bill applies multiple manually selected tax components and editable rates", () => {
  const state = stateWithRules([
    taxRule({ ratePercent: 5 }),
    taxRule({ id: "tcs-rule", name: "TCS", kind: "tcs", ratePercent: 1, productTypes: [] })
  ]);
  const result = computePurchaseTotals(state, line([
    { ruleId: "vat-rule", ratePercent: 7.5, taxCreditable: true },
    { ruleId: "tcs-rule", ratePercent: 2 }
  ]), { purchaseDate: "2026-12-27", tcsIncludedInLandedCost: true });
  assert.equal(result.basicAmount, 1000);
  assert.equal(result.taxTotal, 75);
  assert.equal(result.tcsAmount, 20);
  assert.equal(result.totalPurchaseAmount, 1095);
  assert.equal(result.items[0].taxComponents?.length, 2);
  assert.equal(result.items[0].taxComponents?.[0].ratePercent, 7.5);
  assert.equal(result.items[0].taxAmount, 75);
  assert.equal(result.items[0].lineTotal, 1095);
  assert.equal(result.items[0].landedCostTotal, 1020);
});

test("purchase bill extracts price-inclusive tax without adding it again", () => {
  const state = stateWithRules([taxRule({ ratePercent: 10, priceInclusive: true })]);
  const result = computePurchaseTotals(state, [{
    productId: product.id, cases: 1, looseBottles: 0, rateUnit: "case",
    purchaseRate: 1100, taxComponents: [{ ruleId: "vat-rule", ratePercent: 10 }]
  }], { purchaseDate: "2026-12-27" });
  assert.equal(result.taxTotal, 100);
  assert.equal(result.totalPurchaseAmount, 1100);
  assert.equal(result.items[0].lineTotal, 1100);
});

test("purchase bill rejects a tax rule outside its effective date or product scope", () => {
  const state = stateWithRules([taxRule({ effectiveFrom: "2027-01-01" })]);
  assert.throws(() => computePurchaseTotals(state, line([{ ruleId: "vat-rule" }]), {
    purchaseDate: "2026-12-27"
  }), /not effective/);
  const wrongProduct = stateWithRules([taxRule({ productTypes: ["Wine"] })]);
  assert.throws(() => computePurchaseTotals(wrongProduct, line([{ ruleId: "vat-rule" }]), {
    purchaseDate: "2026-12-27"
  }), /does not apply/);
});
