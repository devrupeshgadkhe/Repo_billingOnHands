import test from "node:test";
import assert from "node:assert/strict";
import { planPaymentReversal, type PaymentReversalAllocation } from "./paymentReversalEngine.ts";

const allocation = (allocationId: string, invoiceId: string, allocatedAmount: string, alreadyReversedAmount = "0.00"): PaymentReversalAllocation =>
  ({ allocationId, invoiceId, allocatedAmount, alreadyReversedAmount });

test("partial reversal is allocated in stable input order and conserves exact cents", () => {
  const result = planPaymentReversal({
    paymentAmount: "100.00",
    alreadyReversedAmount: "10.00",
    requestedReversalAmount: "35.55",
    allocations: [allocation("a1", "i1", "40.00", "10.00"), allocation("a2", "i2", "60.00")],
  });
  assert.deepEqual(result, {
    amount: "35.55",
    allocationReversals: [
      { allocationId: "a1", invoiceId: "i1", amount: "30.00" },
      { allocationId: "a2", invoiceId: "i2", amount: "5.55" },
    ],
    unappliedAmount: "0.00",
    remainingPaymentAmount: "54.45",
  });
});

test("reversal beyond all net allocations remains an unapplied payment reversal", () => {
  const result = planPaymentReversal({
    paymentAmount: "100.00",
    alreadyReversedAmount: "0.00",
    requestedReversalAmount: "75.00",
    allocations: [allocation("a1", "i1", "25.00")],
  });
  assert.equal(result.allocationReversals[0]?.amount, "25.00");
  assert.equal(result.unappliedAmount, "50.00");
  assert.equal(result.remainingPaymentAmount, "25.00");
});

test("a fully allocated payment can be reversed in exact-cent partial steps", () => {
  const first = planPaymentReversal({
    paymentAmount: "0.03",
    alreadyReversedAmount: "0.00",
    requestedReversalAmount: "0.01",
    allocations: [allocation("a1", "i1", "0.03")],
  });
  const second = planPaymentReversal({
    paymentAmount: "0.03",
    alreadyReversedAmount: "0.01",
    requestedReversalAmount: "0.02",
    allocations: [allocation("a1", "i1", "0.03", "0.01")],
  });
  assert.equal(first.allocationReversals[0]?.amount, "0.01");
  assert.equal(second.allocationReversals[0]?.amount, "0.02");
  assert.equal(second.remainingPaymentAmount, "0.00");
});

test("rejects reversal amount above unreversed payment", () => {
  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "7.00", requestedReversalAmount: "3.01", allocations: [],
  }), /unreversed balance/);
});

test("rejects malformed precision, exponent notation and negative amounts", () => {
  for (const requestedReversalAmount of ["1.001", "1e2", "-0.01", "01.00", ""]) {
    assert.throws(() => planPaymentReversal({
      paymentAmount: "10.00", alreadyReversedAmount: "0.00", requestedReversalAmount, allocations: [],
    }));
  }
});

test("rejects duplicate allocation IDs and inconsistent historical reversals", () => {
  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "1.00", requestedReversalAmount: "1.00",
    allocations: [allocation("a1", "i1", "5.00"), allocation("a1", "i2", "5.00")],
  }), /Duplicate payment allocation ID/);

  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "0.50", requestedReversalAmount: "0.10",
    allocations: [allocation("a1", "i1", "5.00", "0.60")],
  }), /exceed the payment's recorded reversals/);
});

test("rejects allocations exceeding payment or reversal exceeding allocation balance", () => {
  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "0.00", requestedReversalAmount: "1.00",
    allocations: [allocation("a1", "i1", "6.00"), allocation("a2", "i2", "5.00")],
  }), /allocations exceed the payment amount/);

  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "2.00", requestedReversalAmount: "1.00",
    allocations: [allocation("a1", "i1", "5.00", "5.01")],
  }), /exceeds its original amount/);
});

test("handles very large payment amounts without JavaScript number precision loss", () => {
  const result = planPaymentReversal({
    paymentAmount: "90071992547409.91",
    alreadyReversedAmount: "0.01",
    requestedReversalAmount: "90071992547409.90",
    allocations: [],
  });
  assert.equal(result.remainingPaymentAmount, "0.00");
  assert.equal(result.unappliedAmount, "90071992547409.90");
});

test("preserves allocation inputs while planning a reversal", () => {
  const allocations = [allocation("a1", "i1", "10.00", "2.00"), allocation("a2", "i2", "5.00")];
  const before = structuredClone(allocations);
  const result = planPaymentReversal({
    paymentAmount: "20.00",
    alreadyReversedAmount: "2.00",
    requestedReversalAmount: "4.00",
    allocations,
  });
  assert.deepEqual(allocations, before);
  assert.equal(result.amount, "4.00");
});

test("skips exhausted allocations and leaves only the unapplied remainder", () => {
  const result = planPaymentReversal({
    paymentAmount: "20.00",
    alreadyReversedAmount: "10.00",
    requestedReversalAmount: "8.00",
    allocations: [allocation("a1", "i1", "10.00", "10.00"), allocation("a2", "i2", "5.00")],
  });
  assert.deepEqual(result.allocationReversals, [{ allocationId: "a2", invoiceId: "i2", amount: "5.00" }]);
  assert.equal(result.unappliedAmount, "3.00");
  assert.equal(result.remainingPaymentAmount, "2.00");
});

test("rejects blank allocation identities and inconsistent payment reversal totals", () => {
  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "0.00", requestedReversalAmount: "1.00",
    allocations: [allocation(" ", "i1", "2.00")],
  }), /allocation ID and invoice ID/);

  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "0.00", requestedReversalAmount: "1.00",
    allocations: [],
  }), /exceed the payment's recorded reversals/);
});

test("rejects historical payment reversals above the original payment", () => {
  assert.throws(() => planPaymentReversal({
    paymentAmount: "10.00", alreadyReversedAmount: "10.01", requestedReversalAmount: "0.01",
    allocations: [],
  }), /Previously reversed amount exceeds/);
});
