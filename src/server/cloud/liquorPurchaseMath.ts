export interface LiquorPurchaseDiscountResult {
  grossAmount: number;
  discountAmount: number;
  lineCost: number;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Apply a document-line discount without allowing negative purchase value. */
export function applyLiquorPurchaseDiscount(
  grossAmount: number,
  discountAmount: number
): LiquorPurchaseDiscountResult {
  if (!Number.isFinite(grossAmount) || grossAmount < 0) {
    throw new RangeError("Purchase line amount must be a finite non-negative value.");
  }
  if (!Number.isFinite(discountAmount) || discountAmount < 0) {
    throw new RangeError("Purchase line discount must be a finite non-negative value.");
  }
  const gross = round2(grossAmount);
  const discount = round2(discountAmount);
  if (discount > gross) {
    throw new RangeError("Purchase line discount cannot exceed the line amount.");
  }
  return { grossAmount: gross, discountAmount: discount, lineCost: round2(gross - discount) };
}
