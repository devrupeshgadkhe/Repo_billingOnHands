import type { LiquorTaxKind, LiquorTaxRule, LiquorTaxTransaction } from "../types.js";

export interface LiquorTaxContext {
  transaction: LiquorTaxTransaction;
  productType: string;
  date: string;
  buyerUse?: "personal_retail" | "business" | "unknown";
  /** Section 394(2) written buyer declaration for qualifying manufacturing/processing/production/power-generation use. */
  tcsExemptionDeclared?: boolean;
}

export interface LiquorTaxLine {
  ruleId: string;
  name: string;
  kind: LiquorTaxKind;
  ratePercent: number;
  taxableBase: number;
  amount: number;
  includedInPrice: boolean;
  collectedSeparately: boolean;
}

export interface LiquorTaxBreakdown {
  lines: LiquorTaxLine[];
  totalTax: number;
  amountToCollect: number;
  embeddedTax: number;
  byKind: Record<LiquorTaxKind, number>;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateLiquorTaxBreakdown(
  baseAmount: number,
  rules: readonly LiquorTaxRule[],
  context: LiquorTaxContext
): LiquorTaxBreakdown {
  if (!Number.isFinite(baseAmount) || baseAmount < 0) throw new RangeError("Tax base must be a finite non-negative amount.");
  const parsedDate = typeof context.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(context.date) ? new Date(context.date + "T00:00:00Z") : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== context.date) {
    throw new TypeError("Tax calculation date must be a real calendar date in YYYY-MM-DD format.");
  }
  const normalizedType = context.productType.trim().toLowerCase();
  const result: LiquorTaxBreakdown = {
    lines: [], totalTax: 0, amountToCollect: 0, embeddedTax: 0,
    byKind: { vat: 0, gst: 0, tcs: 0, excise: 0, other: 0 }
  };
  const seen = new Set<string>();
  for (const rule of rules) {
    if (!rule || rule.enabled !== true || !rule.id || seen.has(rule.id)) continue;
    seen.add(rule.id);
    if (!rule.appliesTo.includes(context.transaction)) continue;
    if (rule.productTypes.length && !rule.productTypes.some(type => type.trim().toLowerCase() === normalizedType)) continue;
    if (context.date < rule.effectiveFrom || (rule.effectiveTo && context.date > rule.effectiveTo)) continue;
    if (rule.kind === "tcs" && context.date < "2026-04-01" && context.buyerUse === "personal_retail") continue;
    if (rule.kind === "tcs" && context.tcsExemptionDeclared === true) continue;
    if (rule.kind === "gst" && !["non-alcoholic", "non_alcoholic", "mixer", "soft drink"].includes(normalizedType)) continue;
    const rate = Number(rule.ratePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1000) throw new RangeError(`Invalid rate in tax rule '${rule.name}'.`);
    if (rate === 0) continue;
    const includedInPrice = rule.priceInclusive || (rule.kind === "excise" && !rule.collectFromBuyer);
    const amount = includedInPrice ? round2(baseAmount * rate / (100 + rate)) : round2(baseAmount * rate / 100);
    const collectedSeparately = rule.collectFromBuyer && !includedInPrice;
    result.lines.push({
      ruleId: rule.id, name: rule.name, kind: rule.kind, ratePercent: rate,
      taxableBase: round2(includedInPrice ? baseAmount - amount : baseAmount), amount, includedInPrice, collectedSeparately
    });
    result.byKind[rule.kind] = round2(result.byKind[rule.kind] + amount);
    result.totalTax = round2(result.totalTax + amount);
    if (includedInPrice) result.embeddedTax = round2(result.embeddedTax + amount);
    if (collectedSeparately) result.amountToCollect = round2(result.amountToCollect + amount);
  }
  return result;
}
