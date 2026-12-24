import test from "node:test";
import assert from "node:assert/strict";
import { summarizeNetPaymentActivity } from "./paymentReportEngine.ts";

test("reports payment and reversal activity on their own dates with exact-cent net totals", () => {
  const result = summarizeNetPaymentActivity({
    from: "2026-12-01",
    to: "2026-12-31",
    payments: [
      { paymentId: "p1", paymentDate: "2026-12-03", direction: "received", paymentMode: "upi", amount: "100.01" },
      { paymentId: "p2", paymentDate: "2026-12-04", direction: "received", paymentMode: "upi", amount: "0.02" },
      { paymentId: "p3", paymentDate: "2026-12-05", direction: "paid", paymentMode: "cash", amount: "20.00" },
    ],
    reversals: [
      { reversalId: "r1", paymentId: "p1", reversalDate: "2026-12-10", amount: "25.01" },
      { reversalId: "r2", paymentId: "p3", reversalDate: "2026-12-11", amount: "5.00" },
    ],
  });
  assert.deepEqual(result, [
    { direction: "paid", paymentMode: "cash", grossAmount: "20.00", reversedAmount: "5.00", netAmount: "15.00", paymentCount: 1, reversalCount: 1 },
    { direction: "received", paymentMode: "upi", grossAmount: "100.03", reversedAmount: "25.01", netAmount: "75.02", paymentCount: 2, reversalCount: 1 },
  ]);
});

test("includes a current-period reversal of an older payment as negative net activity", () => {
  const result = summarizeNetPaymentActivity({
    from: "2026-12-01", to: "2026-12-31",
    payments: [{ paymentId: "old", paymentDate: "2026-11-30", direction: "received", paymentMode: "cash", amount: "50.00" }],
    reversals: [{ reversalId: "old-r1", paymentId: "old", reversalDate: "2026-12-02", amount: "12.34" }],
  });
  assert.deepEqual(result, [
    { direction: "received", paymentMode: "cash", grossAmount: "0.00", reversedAmount: "12.34", netAmount: "-12.34", paymentCount: 0, reversalCount: 1 },
  ]);
});

test("does not include out-of-range original or reversal activity", () => {
  const result = summarizeNetPaymentActivity({
    from: "2026-12-10", to: "2026-12-20",
    payments: [{ paymentId: "p1", paymentDate: "2026-12-01", direction: "received", paymentMode: "bank", amount: "100.00" }],
    reversals: [{ reversalId: "r1", paymentId: "p1", reversalDate: "2026-12-21", amount: "10.00" }],
  });
  assert.deepEqual(result, []);
});

test("rejects invalid dates, duplicate IDs, missing source payments and invalid money", () => {
  assert.throws(() => summarizeNetPaymentActivity({ from: "2026-02-30", to: "2026-03-01", payments: [], reversals: [] }), /date range/);
  assert.throws(() => summarizeNetPaymentActivity({ from: "2026-12-02", to: "2026-12-01", payments: [], reversals: [] }), /date range/);
  const duplicate = { paymentId: "p", paymentDate: "2026-12-01", direction: "received" as const, paymentMode: "cash" as const, amount: "1.00" };
  assert.throws(() => summarizeNetPaymentActivity({ from: "2026-12-01", to: "2026-12-31", payments: [duplicate, duplicate], reversals: [] }), /unique/);
  assert.throws(() => summarizeNetPaymentActivity({ from: "2026-12-01", to: "2026-12-31", payments: [], reversals: [{ reversalId: "r1", paymentId: "missing", reversalDate: "2026-12-01", amount: "1.00" }] }), /unknown payment/);
  assert.throws(() => summarizeNetPaymentActivity({ from: "2026-12-01", to: "2026-12-31", payments: [{ ...duplicate, amount: "1.001" }], reversals: [] }), /two decimals/);
});

test("rejects duplicate or missing reversal IDs", () => {
  const payment = [{ paymentId: "p1", paymentDate: "2026-12-01", direction: "received" as const, paymentMode: "cash" as const, amount: "10.00" }];
  assert.throws(() => summarizeNetPaymentActivity({
    from: "2026-12-01", to: "2026-12-31", payments: payment,
    reversals: [
      { reversalId: "r1", paymentId: "p1", reversalDate: "2026-12-02", amount: "1.00" },
      { reversalId: "r1", paymentId: "p1", reversalDate: "2026-12-03", amount: "1.00" },
    ],
  }), /reversal IDs.*unique/);
  assert.throws(() => summarizeNetPaymentActivity({
    from: "2026-12-01", to: "2026-12-31", payments: payment,
    reversals: [{ reversalId: " ", paymentId: "p1", reversalDate: "2026-12-02", amount: "1.00" }],
  }), /reversal IDs.*unique/);
});

test("rejects cumulative reversals above the original payment, even across reporting periods", () => {
  const payment = [{ paymentId: "p1", paymentDate: "2026-11-01", direction: "received" as const, paymentMode: "upi" as const, amount: "10.00" }];
  assert.throws(() => summarizeNetPaymentActivity({
    from: "2026-12-01", to: "2026-12-31", payments: payment,
    reversals: [
      { reversalId: "r1", paymentId: "p1", reversalDate: "2026-11-20", amount: "7.00" },
      { reversalId: "r2", paymentId: "p1", reversalDate: "2026-12-02", amount: "3.01" },
    ],
  }), /Cumulative payment reversals exceed/);
});

test("handles very large amounts without floating-point precision loss", () => {
  const result = summarizeNetPaymentActivity({
    from: "2026-12-01", to: "2026-12-31",
    payments: [{ paymentId: "large", paymentDate: "2026-12-01", direction: "received", paymentMode: "bank", amount: "90071992547409.91" }],
    reversals: [{ reversalId: "large-r1", paymentId: "large", reversalDate: "2026-12-02", amount: "0.01" }],
  });
  assert.equal(result[0]?.netAmount, "90071992547409.90");
});
