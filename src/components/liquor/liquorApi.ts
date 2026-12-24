/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BusinessProfile,
  LiquorAuditLog,
  LiquorCounterSale,
  LiquorDailyClosing,
  LiquorPayment,
  LiquorProduct,
  LiquorPurchase,
  LiquorRateCard,
  LiquorRateOverrideLog,
  LiquorReturn,
  LiquorSettings,
  LiquorShopState,
  LiquorStockMovement,
  LiquorSupplier,
  LiquorWholesaleParty,
  LiquorWholesaleSale,
  MiscTransaction
} from "../../types.js";

export interface LiquorFullStateResponse extends LiquorShopState {
  business: BusinessProfile;
  transactions: MiscTransaction[];
}

export interface LiquorReportResponse {
  reportKey: string;
  title: string;
  subtitle: string;
  columns: Array<{ key: string; label: string; align?: "left" | "right" | "center" }>;
  rows: Array<Record<string, any>>;
  summary: Record<string, any>;
}

export interface LiquorReportCatalogItem {
  key: string;
  title: string;
  group: string;
  description: string;
}

export function formatSummaryLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

export function formatSummaryValue(key: string, val: any): string {
  if (typeof val === "number") {
    const lk = key.toLowerCase();
    if (
      lk.includes("percent") ||
      lk.includes("margin")
    ) {
      return `${val.toFixed(2)}%`;
    }
    if (
      lk.includes("count") ||
      lk.includes("bottles") ||
      lk.includes("entries") ||
      lk.includes("bills") ||
      lk.includes("skus") ||
      lk.includes("parties") ||
      lk.includes("suppliers")
    ) {
      return val.toLocaleString("en-IN");
    }
    return formatMoney(val);
  }
  return String(val ?? "-");
}

export function formatMoney(val: number | undefined | null): string {
  const n = Number(val) || 0;
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCaseBottles(bottles: number, bottlesPerCase: number): string {
  const bpc = Math.max(1, Math.round(Number(bottlesPerCase) || 12));
  const total = Math.round(Number(bottles) || 0);
  const sign = total < 0 ? "-" : "";
  const abs = Math.abs(total);
  const cs = Math.floor(abs / bpc);
  const loose = abs % bpc;
  return `${sign}${cs} Cs + ${loose} Btl (${total} Btl)`;
}

export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export async function liquorFetch<T = any>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
    Authorization: `Bearer ${token}`
  };
  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`/api/liquor${path}`, {
    ...options,
    headers
  });
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/csv")) {
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    return (await res.text()) as unknown as T;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function downloadLiquorCsv(path: string, token: string, filename: string): Promise<void> {
  const csv = await liquorFetch<string>(path, token);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export type LiquorPrintPayload =
  | { kind: "purchase"; purchase: LiquorPurchase; supplier?: LiquorSupplier }
  | { kind: "wholesale"; sale: LiquorWholesaleSale; party?: LiquorWholesaleParty }
  | { kind: "counter"; sale: LiquorCounterSale }
  | { kind: "closing"; closing: LiquorDailyClosing }
  | { kind: "report"; report: LiquorReportResponse };

export type LiquorWorkspaceTab =
  | "liquor_dashboard"
  | "liquor_products"
  | "liquor_suppliers"
  | "liquor_purchase_entry"
  | "liquor_purchase_bills"
  | "liquor_expenses_tcs"
  | "liquor_stock"
  | "liquor_wholesale_parties"
  | "liquor_wholesale_rates"
  | "liquor_wholesale_sales"
  | "liquor_counter_sales"
  | "liquor_sales_bills"
  | "liquor_stock_ledger"
  | "liquor_daily_closing"
  | "liquor_reports"
  | "liquor_settings";
