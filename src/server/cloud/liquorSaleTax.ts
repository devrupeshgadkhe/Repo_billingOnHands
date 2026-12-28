import { calculateLiquorTaxBreakdown, type LiquorTaxBreakdown, type LiquorTaxLine } from "../liquorTaxEngine.ts";
import type { LiquorTaxRule, LiquorTaxTransaction } from "../../types.js";

export interface LiquorSaleTaxContext {
  transaction: Extract<LiquorTaxTransaction, "counter_sale" | "wholesale_sale">;
  productType: string;
  date: string;
  buyerUse: "personal_retail" | "business";
}

export interface LiquorSaleTaxResult {
  baseAmount: number;
  taxToCollect: number;
  totalAmount: number;
  breakdown: LiquorTaxBreakdown;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateLiquorSaleTax(
  baseAmount: number,
  rules: readonly LiquorTaxRule[],
  context: LiquorSaleTaxContext
): LiquorSaleTaxResult {
  const normalizedBase = round2(baseAmount);
  const breakdown = calculateLiquorTaxBreakdown(normalizedBase, rules, context);
  return {
    baseAmount: normalizedBase,
    taxToCollect: breakdown.amountToCollect,
    totalAmount: round2(normalizedBase + breakdown.amountToCollect),
    breakdown
  };
}

/** Pro-rate the original immutable sale tax snapshot for a partial credit note. */
export function prorateLiquorTaxBreakdown(snapshot: unknown, fraction: number): LiquorTaxBreakdown {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new RangeError("Return tax fraction must be between zero and one.");
  const source = snapshot && typeof snapshot === "object" ? snapshot as Partial<LiquorTaxBreakdown> : {};
  const scale = (value: unknown) => round2(Number.isFinite(Number(value)) ? Number(value) * fraction : 0);
  const lines: LiquorTaxLine[] = Array.isArray(source.lines) ? source.lines.map(line => ({
    ...line,
    taxableBase: scale(line.taxableBase),
    amount: scale(line.amount)
  })) : [];
  const kinds: Array<keyof LiquorTaxBreakdown["byKind"]> = ["vat", "gst", "tcs", "excise", "other"];
  const byKind = Object.fromEntries(kinds.map(kind => [kind, scale(source.byKind?.[kind])])) as LiquorTaxBreakdown["byKind"];
  return {
    lines,
    totalTax: scale(source.totalTax),
    amountToCollect: scale(source.amountToCollect),
    embeddedTax: scale(source.embeddedTax),
    byKind
  };
}
