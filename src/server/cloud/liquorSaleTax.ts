import { calculateLiquorTaxBreakdown, type LiquorTaxBreakdown } from "../liquorTaxEngine.ts";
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
