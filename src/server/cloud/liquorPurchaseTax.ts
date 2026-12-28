import type { CloudLiquorTaxRule } from "./liquorTaxSettingsRoutes.ts";

export interface LiquorPurchaseTaxComponent {
  ruleId: string;
  name: string;
  kind: CloudLiquorTaxRule["kind"];
  ratePercent: number;
  taxableBase: number;
  amount: number;
  taxCreditable: boolean;
  priceInclusive: boolean;
  collectFromBuyer: boolean;
}

export interface LiquorPurchaseTaxSnapshot {
  components: LiquorPurchaseTaxComponent[];
  taxTotal: number;
  embeddedTaxTotal: number;
  separatelyCollectedTaxTotal: number;
  tcsTotal: number;
  nonCreditableTaxTotal: number;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateLiquorPurchaseTax(
  baseAmount: number,
  selections: readonly { ruleId: string; ratePercent?: number; taxCreditable?: boolean }[],
  rules: readonly CloudLiquorTaxRule[],
  productType: string,
  purchaseDate: string
): LiquorPurchaseTaxSnapshot {
  if (!Number.isFinite(baseAmount) || baseAmount < 0) throw new RangeError("Purchase tax base must be a finite non-negative amount.");
  const parsedPurchaseDate = typeof purchaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)
    ? new Date(purchaseDate + "T00:00:00Z")
    : null;
  if (!parsedPurchaseDate || Number.isNaN(parsedPurchaseDate.getTime()) ||
      parsedPurchaseDate.toISOString().slice(0, 10) !== purchaseDate) {
    throw new TypeError("Purchase tax date must be a real calendar date in YYYY-MM-DD format.");
  }
  if (!Array.isArray(selections) || selections.length > 20) throw new TypeError("Purchase tax selections are invalid.");
  const seen = new Set<string>();
  const normalizedType = productType.trim().toLowerCase();
  const components = selections.map((selection, index) => {
    if (!selection || typeof selection.ruleId !== "string" || !selection.ruleId || seen.has(selection.ruleId)) {
      throw new TypeError("Purchase tax selection " + (index + 1) + " is invalid or duplicated.");
    }
    if (selection.taxCreditable !== undefined && typeof selection.taxCreditable !== "boolean") {
      throw new TypeError("Purchase tax recoverability selection is invalid.");
    }
    if (selection.ratePercent !== undefined && (typeof selection.ratePercent !== "number" || !Number.isFinite(selection.ratePercent) || selection.ratePercent < 0 || selection.ratePercent > 1000)) {
      throw new RangeError("Purchase tax rate override must be between 0 and 1000%.");
    }
    seen.add(selection.ruleId);
    const rule = rules.find(candidate => candidate.id === selection.ruleId);
    if (!rule || !rule.enabled) throw new TypeError("Selected purchase tax rule is no longer active. Refresh the purchase form.");
    if (!rule.appliesTo.includes("purchase")) throw new TypeError("Tax rule '" + rule.name + "' is not configured for purchases.");
    if (rule.productTypes.length && !rule.productTypes.some(type => type.trim().toLowerCase() === normalizedType)) {
      throw new TypeError("Tax rule '" + rule.name + "' does not apply to product type '" + productType + "'.");
    }
    if (purchaseDate < rule.effectiveFrom || (rule.effectiveTo && purchaseDate > rule.effectiveTo)) {
      throw new TypeError("Tax rule '" + rule.name + "' is not effective on " + purchaseDate + ".");
    }
    // Match the offline purchase workflow: an operator may override the selected rule's rate.
    // Rule scope, product applicability, effective dates and tax treatment remain server-authoritative.
    const ratePercent = selection.ratePercent === undefined ? rule.ratePercent : selection.ratePercent;
    const amount = round2(rule.priceInclusive ? baseAmount * ratePercent / (100 + ratePercent || 1) : baseAmount * ratePercent / 100);
    return {
      ruleId: rule.id, name: rule.name, kind: rule.kind, ratePercent,
      taxableBase: round2(rule.priceInclusive ? baseAmount - amount : baseAmount),
      amount,
      taxCreditable: selection.taxCreditable === true,
      priceInclusive: rule.priceInclusive,
      collectFromBuyer: rule.collectFromBuyer
    };
  });
  return {
    components,
    taxTotal: round2(components.filter(x => x.kind !== "tcs").reduce((sum, x) => sum + x.amount, 0)),
    embeddedTaxTotal: round2(components.filter(x => x.priceInclusive && x.kind !== "tcs").reduce((sum, x) => sum + x.amount, 0)),
    separatelyCollectedTaxTotal: round2(components.filter(x => x.collectFromBuyer && !x.priceInclusive).reduce((sum, x) => sum + x.amount, 0)),
    tcsTotal: round2(components.filter(x => x.kind === "tcs").reduce((sum, x) => sum + x.amount, 0)),
    nonCreditableTaxTotal: round2(components.filter(x => x.kind !== "tcs" && !x.taxCreditable && !x.priceInclusive).reduce((sum, x) => sum + x.amount, 0))
  };
}

/** Reverse the immutable tax snapshot from the original receipt, never today's tax master. */
export function prorateLiquorPurchaseTaxSnapshot(snapshot: unknown, fraction: number): LiquorPurchaseTaxSnapshot {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new RangeError("Purchase return fraction must be between zero and one.");
  const source = snapshot && typeof snapshot === "object" ? snapshot as Partial<LiquorPurchaseTaxSnapshot> : {};
  const scale = (value: unknown) => round2(Number.isFinite(Number(value)) ? Number(value) * fraction : 0);
  const components = Array.isArray(source.components) ? source.components.map(component => ({
    ...component,
    taxableBase: scale(component.taxableBase),
    amount: scale(component.amount)
  })) : [];
  if (components.length === 0) {
    return {
      components,
      taxTotal: scale(source.taxTotal),
      embeddedTaxTotal: scale(source.embeddedTaxTotal),
      separatelyCollectedTaxTotal: scale(source.separatelyCollectedTaxTotal),
      tcsTotal: scale(source.tcsTotal),
      nonCreditableTaxTotal: scale(source.nonCreditableTaxTotal)
    };
  }
  const sum = (predicate: (component: LiquorPurchaseTaxComponent) => boolean) =>
    round2(components.filter(predicate).reduce((total, component) => total + component.amount, 0));
  return {
    components,
    taxTotal: sum(component => component.kind !== "tcs"),
    embeddedTaxTotal: sum(component => component.kind !== "tcs" && component.priceInclusive),
    separatelyCollectedTaxTotal: sum(component => component.collectFromBuyer && !component.priceInclusive),
    tcsTotal: sum(component => component.kind === "tcs"),
    nonCreditableTaxTotal: sum(component => component.kind !== "tcs" && !component.taxCreditable && !component.priceInclusive)
  };
}
