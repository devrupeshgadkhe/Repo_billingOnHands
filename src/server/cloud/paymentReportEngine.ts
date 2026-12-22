export type PaymentActivity = {
  paymentId: string;
  paymentDate: string;
  direction: "received" | "paid";
  paymentMode: "cash" | "bank" | "upi" | "card" | "cheque" | "other";
  amount: string;
};

export type PaymentReversalActivity = {
  reversalId: string;
  paymentId: string;
  reversalDate: string;
  amount: string;
};

export type NetPaymentSummary = {
  direction: PaymentActivity["direction"];
  paymentMode: PaymentActivity["paymentMode"];
  grossAmount: string;
  reversedAmount: string;
  netAmount: string;
  paymentCount: number;
  reversalCount: number;
};

const MONEY = /^(?:0|[1-9]\\d{0,15})(?:\\.\\d{1,2})?$/;

function dateIsValid(value: string): boolean {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function cents(value: string, field: string): bigint {
  if (!MONEY.test(value)) throw new TypeError(field + " must be a non-negative amount with at most two decimals.");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2));
}

function format(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  return sign + (absolute / 100n).toString() + "." + (absolute % 100n).toString().padStart(2, "0");
}

/**
 * Reports payment cashflow activity by transaction date:
 * original receipts/payments are positive on paymentDate; reversals are
 * negative on reversalDate. This intentionally allows a negative net for a
 * period when an old payment is reversed in the current period.
 *
 * All reversal history is validated, including rows outside the requested
 * period, so corrupt cumulative reversals cannot silently distort a report.
 */
export function summarizeNetPaymentActivity(input: {
  from: string;
  to: string;
  payments: readonly PaymentActivity[];
  reversals: readonly PaymentReversalActivity[];
}): NetPaymentSummary[] {
  if (!dateIsValid(input.from) || !dateIsValid(input.to) || input.from > input.to) {
    throw new TypeError("A valid inclusive payment activity date range is required.");
  }

  const paymentById = new Map<string, PaymentActivity>();
  const paymentAmountById = new Map<string, bigint>();
  const groups = new Map<string, {
    direction: PaymentActivity["direction"];
    paymentMode: PaymentActivity["paymentMode"];
    gross: bigint;
    reversed: bigint;
    paymentCount: number;
    reversalCount: number;
  }>();

  const getGroup = (payment: PaymentActivity) => {
    const key = payment.direction + ":" + payment.paymentMode;
    let group = groups.get(key);
    if (!group) {
      group = { direction: payment.direction, paymentMode: payment.paymentMode, gross: 0n, reversed: 0n, paymentCount: 0, reversalCount: 0 };
      groups.set(key, group);
    }
    return group;
  };

  for (const payment of input.payments) {
    if (!payment.paymentId.trim() || paymentById.has(payment.paymentId)) {
      throw new TypeError("Payment IDs must be non-empty and unique.");
    }
    if (!dateIsValid(payment.paymentDate) || !["received", "paid"].includes(payment.direction) ||
        !["cash", "bank", "upi", "card", "cheque", "other"].includes(payment.paymentMode)) {
      throw new TypeError("Payment activity contains an invalid date, direction or mode.");
    }
    const amount = cents(payment.amount, "payment amount");
    if (amount <= 0n) throw new RangeError("Payment amount must be positive.");
    paymentById.set(payment.paymentId, payment);
    paymentAmountById.set(payment.paymentId, amount);
    if (payment.paymentDate >= input.from && payment.paymentDate <= input.to) {
      const group = getGroup(payment);
      group.gross += amount;
      group.paymentCount++;
    }
  }

  const reversalIds = new Set<string>();
  const reversedByPayment = new Map<string, bigint>();
  for (const reversal of input.reversals) {
    if (!reversal.reversalId.trim() || reversalIds.has(reversal.reversalId)) {
      throw new TypeError("Payment reversal IDs must be non-empty and unique.");
    }
    reversalIds.add(reversal.reversalId);
    const payment = paymentById.get(reversal.paymentId);
    if (!payment) throw new TypeError("Payment reversal references an unknown payment: " + reversal.paymentId);
    if (!dateIsValid(reversal.reversalDate)) throw new TypeError("Payment reversal date is invalid.");
    const amount = cents(reversal.amount, "reversal amount");
    if (amount <= 0n) throw new RangeError("Payment reversal amount must be positive.");

    const cumulative = (reversedByPayment.get(reversal.paymentId) ?? 0n) + amount;
    if (cumulative > paymentAmountById.get(reversal.paymentId)!) {
      throw new RangeError("Cumulative payment reversals exceed the original payment amount: " + reversal.paymentId);
    }
    reversedByPayment.set(reversal.paymentId, cumulative);

    if (reversal.reversalDate >= input.from && reversal.reversalDate <= input.to) {
      const group = getGroup(payment);
      group.reversed += amount;
      group.reversalCount++;
    }
  }

  return [...groups.values()]
    .sort((a, b) => a.direction.localeCompare(b.direction) || a.paymentMode.localeCompare(b.paymentMode))
    .map(group => ({
      direction: group.direction,
      paymentMode: group.paymentMode,
      grossAmount: format(group.gross),
      reversedAmount: format(group.reversed),
      netAmount: format(group.gross - group.reversed),
      paymentCount: group.paymentCount,
      reversalCount: group.reversalCount,
    }));
}
