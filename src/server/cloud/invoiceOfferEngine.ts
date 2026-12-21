export type InvoiceOfferLine = {
  itemId: string;
  category: string | null;
  brand: string | null;
  quantity: number;
  grossAmount: number;
  existingDiscount: number;
};

export type InvoiceOfferCandidate = {
  id: string;
  name: string;
  offer_type: string;
  target_type: string;
  target_id: string | null;
  discount_type: string | null;
  discount_value: string | number | null;
  minimum_quantity: string | number | null;
  minimum_invoice_value: string | number | null;
  maximum_discount: string | number | null;
  starts_at: string | Date | null;
  ends_at: string | Date | null;
  priority: number;
};

export type AppliedInvoiceOffer = {
  offerId: string;
  offerName: string;
  offerType: string;
  targetType: string;
  targetId: string | null;
  discountAmount: number;
  lineDiscounts: number[];
  eligibleLineIndexes: number[];
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const amount = (value: string | number | null) => value === null ? 0 : Number(value);
const dateOnly = (value: string | Date | null) => {
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
};

function matchesTarget(offer: InvoiceOfferCandidate, line: InvoiceOfferLine): boolean {
  const target = (offer.target_id ?? "").trim().toLocaleLowerCase();
  switch (offer.target_type) {
    case "all_items": return true;
    case "item": return target !== "" && line.itemId.toLocaleLowerCase() === target;
    case "category": return target !== "" && (line.category ?? "").trim().toLocaleLowerCase() === target;
    case "brand": return target !== "" && (line.brand ?? "").trim().toLocaleLowerCase() === target;
    default: return false;
  }
}

/**
 * Selects one deterministic, eligible direct-discount offer for a sale invoice.
 * Cashback and free-item schemes are deliberately excluded until their monetary,
 * tax and stock-ledger workflows are implemented.
 */
export function calculateInvoiceOffer(
  offers: InvoiceOfferCandidate[],
  lines: InvoiceOfferLine[],
  invoiceDate: string,
): AppliedInvoiceOffer | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) || !lines.length) return null;
  const normalizedLines = lines.map(line => ({
    ...line,
    eligibleBase: Math.max(0, round2(line.grossAmount - line.existingDiscount)),
  }));
  const invoiceBase = round2(normalizedLines.reduce((sum, line) => sum + line.eligibleBase, 0));

  const ordered = [...offers].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  for (const offer of ordered) {
    if (!["percentage_discount", "flat_discount", "bill_slab_discount"].includes(offer.offer_type)) continue;
    if (offer.offer_type === "percentage_discount" && offer.discount_type !== "percentage") continue;
    if (offer.offer_type !== "percentage_discount" && offer.discount_type !== "flat") continue;

    const starts = dateOnly(offer.starts_at), ends = dateOnly(offer.ends_at);
    if ((starts && invoiceDate < starts) || (ends && invoiceDate > ends)) continue;
    if (invoiceBase < amount(offer.minimum_invoice_value)) continue;

    const eligible = normalizedLines.map((line, index) => ({ line, index }))
      .filter(({ line }) => matchesTarget(offer, line));
    const eligibleQuantity = eligible.reduce((sum, entry) => sum + entry.line.quantity, 0);
    const eligibleBase = round2(eligible.reduce((sum, entry) => sum + entry.line.eligibleBase, 0));
    if (!eligible.length || eligibleQuantity < amount(offer.minimum_quantity) || eligibleBase <= 0) continue;

    let requested = 0;
    if (offer.offer_type === "percentage_discount") {
      const percent = amount(offer.discount_value);
      if (percent <= 0 || percent > 100) continue;
      requested = round2(eligibleBase * percent / 100);
    } else if (offer.offer_type === "flat_discount") {
      const perUnit = amount(offer.discount_value);
      if (perUnit <= 0) continue;
      requested = round2(perUnit * eligibleQuantity);
    } else {
      const fixed = amount(offer.discount_value);
      if (fixed <= 0) continue;
      requested = fixed;
    }

    const cap = amount(offer.maximum_discount);
    const discountAmount = round2(Math.min(eligibleBase, requested, cap > 0 ? cap : Number.POSITIVE_INFINITY));
    if (discountAmount <= 0) continue;

    const lineDiscounts = lines.map(() => 0);
    const discountCents = Math.round(discountAmount * 100);
    const eligibleCents = eligible.map(entry => ({
      ...entry,
      baseCents: Math.round(entry.line.eligibleBase * 100),
      rawCents: discountCents * entry.line.eligibleBase / eligibleBase,
    }));
    let allocatedCents = 0;
    for (const entry of eligibleCents) {
      const cents = Math.min(entry.baseCents, Math.floor(entry.rawCents));
      lineDiscounts[entry.index] = cents / 100;
      allocatedCents += cents;
    }
    let remainingCents = discountCents - allocatedCents;
    const remainderOrder = [...eligibleCents].sort((a, b) =>
      (b.rawCents - Math.floor(b.rawCents)) - (a.rawCents - Math.floor(a.rawCents)) ||
      a.index - b.index,
    );
    while (remainingCents > 0) {
      let progressed = false;
      for (const entry of remainderOrder) {
        const currentCents = Math.round(lineDiscounts[entry.index]! * 100);
        if (currentCents >= entry.baseCents) continue;
        lineDiscounts[entry.index] = (currentCents + 1) / 100;
        remainingCents--;
        progressed = true;
        if (remainingCents === 0) break;
      }
      if (!progressed) throw new Error("Invoice offer discount could not be allocated without exceeding a line value.");
    }
    return {
      offerId: offer.id,
      offerName: offer.name,
      offerType: offer.offer_type,
      targetType: offer.target_type,
      targetId: offer.target_id,
      discountAmount,
      lineDiscounts,
      eligibleLineIndexes: eligible.map(entry => entry.index),
    };
  }
  return null;
}
