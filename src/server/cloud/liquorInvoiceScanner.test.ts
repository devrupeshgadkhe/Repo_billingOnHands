import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLiquorPurchaseInvoice, validateLiquorInvoiceScanInput } from "./liquorInvoiceScanner.ts";

test("Cloud liquor invoice scan accepts supported bounded base64 documents", () => {
  assert.deepEqual(validateLiquorInvoiceScanInput({
    fileBase64: "YWJj", mimeType: "image/jpeg", fileName: "bill.jpg"
  }), { fileBase64: "YWJj", mimeType: "image/jpeg", fileName: "bill.jpg" });
  assert.throws(() => validateLiquorInvoiceScanInput({
    fileBase64: "YWJj", mimeType: "image/svg+xml"
  }), /JPG, PNG, WEBP or PDF/);
  assert.throws(() => validateLiquorInvoiceScanInput({
    fileBase64: "not base64!", mimeType: "image/jpeg"
  }), /empty, invalid or too large/);
});

test("Cloud liquor invoice normalization recalculates totals from extracted line facts", () => {
  const invoice = normalizeLiquorPurchaseInvoice({
    supplierName: "Supplier", invoiceNumber: "INV-1",
    subtotal: 999999, taxAmount: 999999, grandTotal: 999999,
    items: [{ name: "Whisky 750ml", quantity: 2, unit: "bottle", rate: 1000, discount: 100, gstRate: 5 }]
  });
  assert.equal(invoice.subtotal, 1900);
  assert.equal(invoice.taxAmount, 95);
  assert.equal(invoice.grandTotal, 1995);
  assert.equal(invoice.items[0]?.discount, 100);
});

test("Cloud liquor invoice normalization rejects over-discount and malformed lines", () => {
  assert.throws(() => normalizeLiquorPurchaseInvoice({
    items: [{ name: "Whisky", quantity: 1, rate: 100, discount: 101 }]
  }), /discount exceeds/);
  assert.throws(() => normalizeLiquorPurchaseInvoice({
    items: [{ name: "Whisky", quantity: 0, rate: 100 }]
  }), /invalid quantity/);
});

test("Cloud liquor invoice normalization never invents a missing tax rate", () => {
  const invoice = normalizeLiquorPurchaseInvoice({
    items: [{ name: "Wine", quantity: 1, rate: 500 }]
  });
  assert.equal(invoice.items[0]?.gstRate, 0);
  assert.equal(invoice.taxAmount, 0);
});
