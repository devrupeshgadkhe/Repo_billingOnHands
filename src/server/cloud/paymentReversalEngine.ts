export type PaymentReversalAllocation = {
  allocationId: string;
  invoiceId: string;
  allocatedAmount: string;
  alreadyReversedAmount: string;
};

export type PlannedAllocationReversal = {
  allocationId: string;
  invoiceId: string;
  amount: string;
};

export type PaymentReversalPlan = {
  amount: string;
  allocationReversals: PlannedAllocationReversal[];
  unappliedAmount: string;
  remainingPaymentAmount: string;
};

const MONEY = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;

function parseCents(value: string, field: string): bigint {
  if (!MONEY.test(value)) {
    throw new TypeError(field + " must be a non-negative amount with at most two decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2));
}

function formatCents(value: bigint): string {
  if (value < 0n) throw new RangeError("A payment reversal plan cannot contain a negative amount.");
  return (value / 100n).toString() + "." + (value % 100n).toString().padStart(2, "0");
}

/**
 * Plans a deterministic partial/full payment reversal without performing I/O.
 *
 * Allocation rows must be supplied in the caller's stable order (the API will
 * select them by created_at, id). Reversal is applied to each allocation's
 * unreversed balance in that order; any remaining amount is the unapplied
 * portion of the payment. This function never mutates its inputs.
 */
export function planPaymentReversal(input: {
  paymentAmount: string;
  alreadyReversedAmount: string;
  requestedReversalAmount: string;
  allocations: PaymentReversalAllocation[];
}): PaymentReversalPlan {
  const payment = parseCents(input.paymentAmount, "paymentAmount");
  const alreadyReversed = parseCents(input.alreadyReversedAmount, "alreadyReversedAmount");
  const requested = parseCents(input.requestedReversalAmount, "requestedReversalAmount");

  if (payment <= 0n) throw new RangeError("Payment amount must be positive.");
  if (alreadyReversed > payment) throw new RangeError("Previously reversed amount exceeds the original payment.");
  if (requested <= 0n) throw new RangeError("Requested reversal amount must be positive.");
  if (requested > payment - alreadyReversed) {
    throw new RangeError("Requested reversal exceeds the payment's unreversed balance.");
  }

  const seen = new Set<string>();
  let totalAllocated = 0n;
  let totalAllocationReversed = 0n;
  const normalized = input.allocations.map((allocation, index) => {
    if (!allocation.allocationId.trim() || !allocation.invoiceId.trim()) {
      throw new TypeError("Every allocation requires an allocation ID and invoice ID.");
    }
    if (seen.has(allocation.allocationId)) {
      throw new TypeError("Duplicate payment allocation ID: " + allocation.allocationId);
    }
    seen.add(allocation.allocationId);
    const allocated = parseCents(allocation.allocatedAmount, "allocations[" + index + "].allocatedAmount");
    const reversed = parseCents(allocation.alreadyReversedAmount, "allocations[" + index + "].alreadyReversedAmount");
    if (allocated <= 0n) throw new RangeError("Original allocation amount must be positive.");
    if (reversed > allocated) throw new RangeError("Previously reversed allocation exceeds its original amount.");
    totalAllocated += allocated;
    totalAllocationReversed += reversed;
    return { allocationId: allocation.allocationId, invoiceId: allocation.invoiceId, available: allocated - reversed };
  });

  if (totalAllocated > payment) {
    throw new RangeError("Original allocations exceed the payment amount.");
  }
  if (totalAllocationReversed > alreadyReversed) {
    throw new RangeError("Allocation reversals exceed the payment's recorded reversals.");
  }

  let remainingToAllocate = requested;
  const allocationReversals: PlannedAllocationReversal[] = [];
  for (const allocation of normalized) {
    if (remainingToAllocate === 0n) break;
    const amount = allocation.available < remainingToAllocate ? allocation.available : remainingToAllocate;
    if (amount > 0n) {
      allocationReversals.push({
        allocationId: allocation.allocationId,
        invoiceId: allocation.invoiceId,
        amount: formatCents(amount),
      });
      remainingToAllocate -= amount;
    }
  }

  return {
    amount: formatCents(requested),
    allocationReversals,
    unappliedAmount: formatCents(remainingToAllocate),
    remainingPaymentAmount: formatCents(payment - alreadyReversed - requested),
  };
}
