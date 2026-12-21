import test from "node:test";
import assert from "node:assert/strict";
import { calculateInvoiceOffer, type InvoiceOfferCandidate, type InvoiceOfferLine } from "./invoiceOfferEngine.ts";

const line = (itemId: string, grossAmount: number, category: string | null = "snacks", brand: string | null = "acme"): InvoiceOfferLine =>
  ({ itemId, category, brand, quantity: 1, grossAmount, existingDiscount: 0 });
const offer = (overrides: Partial<InvoiceOfferCandidate> = {}): InvoiceOfferCandidate => ({
  id: "offer-1", name: "10% off", offer_type: "percentage_discount", target_type: "all_items",
  target_id: null, discount_type: "percentage", discount_value: "10", minimum_quantity: "0",
  minimum_invoice_value: "0", maximum_discount: null, starts_at: "2026-12-01",
  ends_at: "2026-12-31", priority: 10, ...overrides,
});

test("percentage offer is allocated proportionally across eligible lines", () => {
  const result = calculateInvoiceOffer([offer()], [line("a", 100), line("b", 200)], "2026-12-21");
  assert.ok(result);
  assert.equal(result.discountAmount, 30);
  assert.deepEqual(result.lineDiscounts, [10, 20]);
});

test("targeted offer discounts only matching category lines", () => {
  const result = calculateInvoiceOffer([offer({ target_type: "category", target_id: "snacks" })],
    [line("a", 100, "snacks"), line("b", 200, "beverages")], "2026-12-21");
  assert.ok(result);
  assert.equal(result.discountAmount, 10);
  assert.deepEqual(result.lineDiscounts, [10, 0]);
});

test("manual line discounts reduce the eligible offer base", () => {
  const result = calculateInvoiceOffer([offer()], [{ ...line("a", 100), existingDiscount: 20 }], "2026-12-21");
  assert.ok(result);
  assert.equal(result.discountAmount, 8);
});

test("minimum bill and quantity requirements are enforced", () => {
  assert.equal(calculateInvoiceOffer([offer({ minimum_invoice_value: "150" })], [line("a", 100)], "2026-12-21"), null);
  assert.equal(calculateInvoiceOffer([offer({ minimum_quantity: "2" })], [line("a", 100)], "2026-12-21"), null);
});

test("offer date window is inclusive and rejects dates outside the window", () => {
  assert.ok(calculateInvoiceOffer([offer()], [line("a", 100)], "2026-12-01"));
  assert.ok(calculateInvoiceOffer([offer()], [line("a", 100)], "2026-12-31"));
  assert.equal(calculateInvoiceOffer([offer()], [line("a", 100)], "2026-11-30"), null);
  assert.equal(calculateInvoiceOffer([offer()], [line("a", 100)], "2027-01-01"), null);
});

test("maximum discount cap and eligible subtotal prevent over-discounting", () => {
  const result = calculateInvoiceOffer([offer({ offer_type: "flat_discount", discount_type: "flat", discount_value: "90", maximum_discount: "25" })], [line("a", 20)], "2026-12-21");
  assert.ok(result);
  assert.equal(result.discountAmount, 20);
});

test("flat per-unit and bill-slab discounts calculate their intended fixed values", () => {
  const flat = calculateInvoiceOffer([offer({ offer_type: "flat_discount", discount_type: "flat", discount_value: "5" })],
    [{ ...line("a", 100), quantity: 3 }], "2026-12-21");
  assert.equal(flat?.discountAmount, 15);
  const slab = calculateInvoiceOffer([offer({ offer_type: "bill_slab_discount", discount_type: "flat", discount_value: "25" })],
    [line("a", 100)], "2026-12-21");
  assert.equal(slab?.discountAmount, 25);
});

test("only the highest-priority eligible direct discount is selected; cashback and BOGO are excluded", () => {
  const result = calculateInvoiceOffer([
    offer({ id: "cashback", offer_type: "cashback", discount_type: "cashback", priority: 1 }),
    offer({ id: "bogo", offer_type: "buy_x_get_y", discount_type: "free_item", priority: 2 }),
    offer({ id: "later", discount_value: "20", priority: 20 }),
    offer({ id: "first", discount_value: "5", priority: 5 }),
  ], [line("a", 100)], "2026-12-21");
  assert.equal(result?.offerId, "first");
  assert.equal(result?.discountAmount, 5);
});

test("rounding remainder is conserved and non-matching targets are ignored", () => {
  const result = calculateInvoiceOffer([offer({ target_type: "brand", target_id: "other" })],
    [line("a", 100, "snacks", "acme")], "2026-12-21");
  assert.equal(result, null);
  const split = calculateInvoiceOffer([offer({ discount_value: "33.33" })],
    [line("a", 1), line("b", 1), line("c", 1)], "2026-12-21");
  assert.equal(split?.lineDiscounts.reduce((sum, value) => sum + value, 0), split?.discountAmount);
});

test("cent allocation never creates a negative line discount for tiny promotions", () => {
  const result = calculateInvoiceOffer([offer({ discount_value: "0.5" })],
    [line("a", 1), line("b", 1), line("c", 1), line("d", 1)], "2026-12-21");
  assert.ok(result);
  assert.deepEqual(result.lineDiscounts, [0.01, 0.01, 0, 0]);
  assert.ok(result.lineDiscounts.every(value => value >= 0));
  assert.equal(Math.round(result.lineDiscounts.reduce((sum, value) => sum + value, 0) * 100),
    Math.round(result.discountAmount * 100));
});
