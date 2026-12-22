export type QuotationMathLine = {
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  gstRate: string;
};

export type QuotationMathCharge = { amount: string };

export type QuotationTotals = {
  subtotal: number;
  lineDiscount: number;
  overallDiscount: number;
  taxTotal: number;
  extraChargesTotal: number;
  totalAmount: number;
  valid: boolean;
  validationError: string;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Mirrors the cloud quotation API's per-line taxable/tax rounding and
 * document-level subtotal/discount/charge calculation.
 */
export function calculateQuotationTotals(
  lines: QuotationMathLine[],
  charges: QuotationMathCharge[],
  overallDiscountValue: string,
): QuotationTotals {
  const parsedLines = lines.map((line, index) => {
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    const discount = Number(line.discountAmount);
    const gstRate = Number(line.gstRate);
    const gross = quantity * unitPrice;
    if (
      !Number.isFinite(quantity) || quantity <= 0 ||
      !Number.isFinite(unitPrice) || unitPrice < 0 ||
      !Number.isFinite(discount) || discount < 0 || discount > gross ||
      !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100
    ) {
      return { valid: false, error: "Line " + (index + 1) + " has an invalid quantity, rate, discount or GST." };
    }
    const taxable = round2(gross - discount);
    return { valid: true, gross, discount, tax: round2(taxable * gstRate / 100) };
  });

  const parsedCharges = charges.map((charge, index) => {
    const amount = Number(charge.amount);
    return Number.isFinite(amount) && amount > 0
      ? { valid: true, amount }
      : { valid: false, error: "Extra charge " + (index + 1) + " must be a positive amount." };
  });
  const subtotal = round2(parsedLines.reduce((sum, line) => sum + (line.valid ? line.gross : 0), 0));
  const lineDiscount = round2(parsedLines.reduce((sum, line) => sum + (line.valid ? line.discount : 0), 0));
  const taxTotal = round2(parsedLines.reduce((sum, line) => sum + (line.valid ? line.tax : 0), 0));
  const extraChargesTotal = round2(parsedCharges.reduce((sum, charge) => sum + (charge.valid ? charge.amount : 0), 0));
  const overallDiscount = Number(overallDiscountValue);
  let validationError = parsedLines.find(line => !line.valid)?.error
    || parsedCharges.find(charge => !charge.valid)?.error
    || "";

  if (!validationError && (!Number.isFinite(overallDiscount) || overallDiscount < 0)) {
    validationError = "Overall discount must be a valid non-negative amount.";
  }
  if (!validationError && overallDiscount > round2(subtotal - lineDiscount)) {
    validationError = "Overall discount cannot exceed the taxable subtotal.";
  }

  return {
    subtotal,
    lineDiscount,
    overallDiscount: Number.isFinite(overallDiscount) ? overallDiscount : 0,
    taxTotal,
    extraChargesTotal,
    totalAmount: round2(subtotal - lineDiscount - (Number.isFinite(overallDiscount) ? overallDiscount : 0) + taxTotal + extraChargesTotal),
    valid: validationError.length === 0,
    validationError,
  };
}
