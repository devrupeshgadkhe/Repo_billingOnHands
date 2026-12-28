import assert from "node:assert/strict";
import test from "node:test";
import { CloudInvoiceScannerError, validateCloudInvoiceScanInput } from "./cloudInvoiceScanner.ts";

test("cloud invoice scan accepts the offline scanner's supported image and PDF formats", () => {
  for (const mimeType of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) {
    assert.equal(validateCloudInvoiceScanInput({ fileBase64: "YWJj", mimeType, fileName: "bill.pdf" }).mimeType, mimeType);
  }
});

test("cloud invoice scan rejects unsupported formats, malformed base64 and oversized payloads", () => {
  assert.throws(() => validateCloudInvoiceScanInput({ fileBase64: "YWJj", mimeType: "text/plain" }), CloudInvoiceScannerError);
  assert.throws(() => validateCloudInvoiceScanInput({ fileBase64: "bad!", mimeType: "image/jpeg" }), CloudInvoiceScannerError);
  assert.throws(() => validateCloudInvoiceScanInput({ fileBase64: "A".repeat(3_700_004), mimeType: "image/jpeg" }), CloudInvoiceScannerError);
});

test("cloud invoice scan rejects unexpected properties", () => {
  assert.throws(() => validateCloudInvoiceScanInput({ fileBase64: "YWJj", mimeType: "image/jpeg", apiKey: "must-not-be-client-supplied" }), /unsupported properties/);
});

test("cloud invoice scan rejects invalid file names and non-object requests", () => {
  assert.throws(() => validateCloudInvoiceScanInput(null), /request is invalid/);
  assert.throws(() => validateCloudInvoiceScanInput({ fileBase64: "YWJj", mimeType: "image/jpeg", fileName: "x".repeat(181) }), /file name is too long/);
});

test("cloud invoice scan preserves the original upload name for the existing review flow", () => {
  const input = validateCloudInvoiceScanInput({ fileBase64: "YWJj", mimeType: "application/pdf", fileName: "supplier-original.pdf" });
  assert.equal(input.fileName, "supplier-original.pdf");
  assert.equal(input.fileBase64, "YWJj");
});
