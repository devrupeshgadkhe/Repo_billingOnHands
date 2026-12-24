/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  ShoppingBag,
  ReceiptIndianRupee,
  Plus,
  Trash2,
  Printer,
  XCircle,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  X
} from "lucide-react";
import {
  LiquorCounterSale,
  LiquorProduct,
  LiquorReturn,
  LiquorWholesaleParty,
  LiquorWholesaleSale,
  ModulePermissions
} from "../../types.js";
import {
  LiquorPrintPayload,
  LiquorWorkspaceTab,
  formatMoney,
  liquorFetch,
  todayIso
} from "./liquorApi";

interface LiquorCounterSalesViewProps {
  mode: "liquor_counter_sales" | "liquor_sales_bills";
  products: LiquorProduct[];
  wholesaleParties: LiquorWholesaleParty[];
  wholesaleSales: LiquorWholesaleSale[];
  counterSales: LiquorCounterSale[];
  returns: LiquorReturn[];
  token: string;
  permissions?: ModulePermissions;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: LiquorWorkspaceTab) => void;
  onPrint: (payload: LiquorPrintPayload) => void;
}

interface CounterLine {
  productId: string;
  quantityBottles: number;
  ratePerBottle: number;
  discountAmount: number;
}

export default function LiquorCounterSalesView({
  mode,
  products,
  wholesaleParties,
  wholesaleSales,
  counterSales,
  returns,
  token,
  permissions,
  onRefresh,
  onNavigate,
  onPrint
}: LiquorCounterSalesViewProps) {
  const firstProd = products.find(p => p.isActive) || products[0];
  const [saleDate, setSaleDate] = useState(todayIso());
  const [shiftLabel, setShiftLabel] = useState("Evening Counter");
  const [entryType, setEntryType] = useState<"daily_aggregate" | "formal_bill">("daily_aggregate");
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<CounterLine[]>([
    {
      productId: firstProd?.id || "",
      quantityBottles: 1,
      ratePerBottle: firstProd?.counterRatePerBottle || 0,
      discountAmount: 0
    }
  ]);

  const [cashAmount, setCashAmount] = useState<number>(firstProd?.counterRatePerBottle || 0);
  const [upiAmount, setUpiAmount] = useState(0);
  const [bankAmount, setBankAmount] = useState(0);
  const [cardAmount, setCardAmount] = useState(0);
  const [paymentTouched, setPaymentTouched] = useState(false);

  const [billsTab, setBillsTab] = useState<"wholesale" | "counter" | "returns">("wholesale");
  const [search, setSearch] = useState("");
  const [cancelModal, setCancelModal] = useState<{ kind: "wholesale" | "counter"; id: string; number: string } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [returnModal, setReturnModal] = useState<{ kind: "wholesale" | "counter"; sale: any } | null>(null);
  const [retQtys, setRetQtys] = useState<Record<string, number>>({});
  const [retReason, setRetReason] = useState("");

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const preview = useMemo(() => {
    const prodMap = new Map(products.map(p => [p.id, p]));
    const computed = lines.map(row => {
      const prod = prodMap.get(row.productId);
      const qty = Math.max(0, Math.floor(Number(row.quantityBottles) || 0));
      const gross = Number((qty * (Number(row.ratePerBottle) || 0)).toFixed(2));
      const disc = Math.min(gross, Math.max(0, Number(row.discountAmount) || 0));
      const lineTotal = Number((gross - disc).toFixed(2));
      return { ...row, prod, qty, lineTotal };
    });
    const totalBottles = computed.reduce((s, r) => s + r.qty, 0);
    const totalAmount = Number(computed.reduce((s, r) => s + r.lineTotal, 0).toFixed(2));
    return { lines: computed, totalBottles, totalAmount };
  }, [lines, products]);

  const effectiveCash = paymentTouched ? cashAmount : Math.max(0, Number((preview.totalAmount - upiAmount - bankAmount - cardAmount).toFixed(2)));
  const splitTotal = Number((effectiveCash + upiAmount + bankAmount + cardAmount).toFixed(2));

  const handleSubmitCounterSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await liquorFetch<{ counterSale: LiquorCounterSale }>("/counter-sales", token, {
        method: "POST",
        body: JSON.stringify({
          saleDate,
          shiftLabel,
          entryType,
          customerName: customerName.trim() || undefined,
          customerMobile: customerMobile.trim() || undefined,
          items: lines,
          cashAmount: effectiveCash,
          upiAmount,
          bankAmount,
          cardAmount,
          notes
        })
      });
      setBanner(`Posted Counter Sale ${res.counterSale.receiptNumber} (${formatMoney(res.counterSale.totalAmount)})`);
      const nextProd = products.find(p => p.isActive) || products[0];
      setLines([{ productId: nextProd?.id || "", quantityBottles: 1, ratePerBottle: nextProd?.counterRatePerBottle || 0, discountAmount: 0 }]);
      setCashAmount(nextProd?.counterRatePerBottle || 0);
      setUpiAmount(0);
      setBankAmount(0);
      setCardAmount(0);
      setPaymentTouched(false);
      setCustomerName("");
      setCustomerMobile("");
      setNotes("");
      await onRefresh();
      if (entryType === "formal_bill") {
        onPrint({ kind: "counter", sale: res.counterSale });
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to post counter sale.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModal) return;
    setErrorMsg(null);
    try {
      const url = cancelModal.kind === "wholesale"
        ? `/wholesale-sales/${encodeURIComponent(cancelModal.id)}/cancel`
        : `/counter-sales/${encodeURIComponent(cancelModal.id)}/cancel`;
      await liquorFetch(url, token, { method: "POST", body: JSON.stringify({ reason: cancelReason }) });
      setBanner(`Cancelled ${cancelModal.number}`);
      setCancelModal(null);
      setCancelReason("");
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to cancel sale.");
    }
  };

  const handleSaleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnModal) return;
    const sale = returnModal.sale;
    const retItems = sale.items
      .filter((it: any) => (retQtys[it.productId] || 0) > 0)
      .map((it: any) => ({
        productId: it.productId,
        quantityBottles: retQtys[it.productId],
        ratePerBottle: returnModal.kind === "wholesale" ? it.appliedRatePerBottle : it.ratePerBottle
      }));
    if (retItems.length === 0) {
      setErrorMsg("Specify at least 1 bottle to return.");
      return;
    }
    try {
      const res = await liquorFetch("/returns", token, {
        method: "POST",
        body: JSON.stringify({
          returnType: "sale_return",
          returnDate: todayIso(),
          originalReferenceId: sale.id,
          settlementMode: returnModal.kind === "wholesale" ? "adjust_ledger" : "cash",
          reason: retReason,
          items: retItems
        })
      });
      setBanner(`Posted Sales Return ${res.returnRecord.returnNumber}`);
      setReturnModal(null);
      setRetReason("");
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to post sales return.");
    }
  };

  if (mode === "liquor_counter_sales") {
    return (
      <div id="liquor-counter-sales-view" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-emerald-700" />
              <span>Counter Sales (Retail POS & Daily Entry)</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Fast bottle entry with Cash / UPI / Bank / Card split modes. Stock deducts in bottles accurately and prevents negative sales.
            </p>
          </div>
          <button type="button" onClick={() => onNavigate("liquor_sales_bills")} className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold cursor-pointer">
            View All Sales Bills
          </button>
        </div>

        {banner && (
          <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {banner}</span>
            <button type="button" onClick={() => setBanner(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}
        {errorMsg && (
          <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmitCounterSale} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Sale Date</label>
              <input id="lq-ctr-date" type="date" required value={saleDate} onChange={e => setSaleDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Counter Shift</label>
              <input type="text" value={shiftLabel} onChange={e => setShiftLabel(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Entry Mode</label>
              <select value={entryType} onChange={e => setEntryType(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                <option value="daily_aggregate">Daily Aggregate Entry</option>
                <option value="formal_bill">Formal Receipt / Print Bill</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Customer Name (Optional)</label>
              <input type="text" value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Walk-in Customer" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Mobile (Optional)</label>
              <input type="text" value={customerMobile} onChange={e => setCustomerMobile(e.target.value)} placeholder="+91..." className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">Counter Items Sold</span>
              <button
                type="button"
                onClick={() => {
                  const p = products.find(pr => pr.isActive) || products[0];
                  setLines([...lines, { productId: p?.id || "", quantityBottles: 1, ratePerBottle: p?.counterRatePerBottle || 0, discountAmount: 0 }]);
                }}
                className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase bg-slate-50/50">
                    <th className="py-2.5 px-3 min-w-[240px]">Product (Available Stock)</th>
                    <th className="py-2.5 px-2 text-right w-28">Bottles Qty</th>
                    <th className="py-2.5 px-2 text-right w-32">Counter Rate/Btl (₹)</th>
                    <th className="py-2.5 px-2 text-right w-28">Discount (₹)</th>
                    <th className="py-2.5 px-3 text-right">Line Total</th>
                    <th className="py-2.5 px-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.lines.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <select
                          value={row.productId}
                          onChange={e => {
                            const prod = products.find(p => p.id === e.target.value);
                            const n = [...lines];
                            n[idx] = { ...n[idx], productId: e.target.value, ratePerBottle: prod?.counterRatePerBottle || 0 };
                            setLines(n);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                        >
                          <option value="">Select Product...</option>
                          {products.filter(p => p.isActive).map(p => (
                            <option key={p.id} value={p.id}>{p.brandName} {p.productName} ({p.sizeLabel} • Stock: {p.stockBottles} Btl)</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          id={`lq-ctr-qty-${idx}`}
                          type="number"
                          min={1}
                          value={row.quantityBottles}
                          onChange={e => {
                            const n = [...lines];
                            n[idx] = { ...n[idx], quantityBottles: Math.max(1, Number(e.target.value) || 1) };
                            setLines(n);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono font-bold"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.ratePerBottle}
                          onChange={e => {
                            const n = [...lines];
                            n[idx] = { ...n[idx], ratePerBottle: Math.max(0, Number(e.target.value) || 0) };
                            setLines(n);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.discountAmount}
                          onChange={e => {
                            const n = [...lines];
                            n[idx] = { ...n[idx], discountAmount: Math.max(0, Number(e.target.value) || 0) };
                            setLines(n);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{formatMoney(row.lineTotal)}</td>
                      <td className="py-2 px-2 text-right">
                        {lines.length > 1 && (
                          <button type="button" onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-6 gap-3 items-end text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Cash (₹)</label>
              <input id="lq-ctr-cash" type="number" step="0.01" min={0} value={effectiveCash} onChange={e => { setPaymentTouched(true); setCashAmount(Math.max(0, Number(e.target.value) || 0)); }} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">UPI (₹)</label>
              <input id="lq-ctr-upi" type="number" step="0.01" min={0} value={upiAmount} onChange={e => setUpiAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Bank Transfer (₹)</label>
              <input type="number" step="0.01" min={0} value={bankAmount} onChange={e => setBankAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Card (₹)</label>
              <input id="lq-ctr-card" type="number" step="0.01" min={0} value={cardAmount} onChange={e => setCardAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Notes</label>
              <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional remarks..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div className="text-right space-y-1.5">
              <div className="font-mono text-xs text-slate-600">{preview.totalBottles} Btl • Split: {formatMoney(splitTotal)}</div>
              <div className="font-mono text-lg font-black text-slate-900">Total: {formatMoney(preview.totalAmount)}</div>
              {permissions?.create !== false && (
                <button id="lq-ctr-submit-btn" type="submit" disabled={saving || preview.totalBottles <= 0} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer">
                  {saving ? "Posting..." : "Post Counter Sale"}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    );
  }

  // MODE 2: Sales Bills Register (Wholesale + Counter + Returns)
  const q = search.trim().toLowerCase();
  const filteredWhs = wholesaleSales.filter(s => !q || `${s.billNumber} ${s.wholesalePartyName}`.toLowerCase().includes(q));
  const filteredCtr = counterSales.filter(s => !q || `${s.receiptNumber} ${s.shiftLabel} ${s.customerName || ""}`.toLowerCase().includes(q));

  return (
    <div id="liquor-sales-bills-view" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ReceiptIndianRupee className="w-5 h-5 text-emerald-700" />
            <span>Sales Bills & Returns Register</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">Inspect, print/PDF, return, or cancel Wholesale Bills and Counter Sales receipts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onNavigate("liquor_counter_sales")} className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer">+ Counter Sale</button>
          <button type="button" onClick={() => onNavigate("liquor_wholesale_sales")} className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer">+ Wholesale Bill</button>
        </div>
      </div>

      {banner && <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">{banner}</div>}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setBillsTab("wholesale")} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${billsTab === "wholesale" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>Wholesale Bills ({wholesaleSales.length})</button>
          <button type="button" onClick={() => setBillsTab("counter")} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${billsTab === "counter" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>Counter Sales ({counterSales.length})</button>
          <button type="button" onClick={() => setBillsTab("returns")} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${billsTab === "returns" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>Sales & Purchase Returns ({returns.length})</button>
        </div>
        <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search bill #, party, shift..." className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs sm:w-64" />
      </div>

      {billsTab === "wholesale" && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase"><th className="py-3 px-4">Bill #</th><th className="py-3 px-3">Date</th><th className="py-3 px-3">Wholesale Party</th><th className="py-3 px-3 text-right">Bottles</th><th className="py-3 px-3 text-right">Total</th><th className="py-3 px-3 text-right">Paid / Due</th><th className="py-3 px-3 text-center">Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filteredWhs.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-bold">{s.billNumber}</td>
                    <td className="py-2.5 px-3 font-mono">{s.saleDate}</td>
                    <td className="py-2.5 px-3 font-semibold">{s.wholesalePartyName}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{s.totalBottles} Btl</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">{formatMoney(s.totalAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">{formatMoney(s.paidAmount)} / <span className="text-rose-700">{formatMoney(s.outstandingAmount)}</span></td>
                    <td className="py-2.5 px-3 text-center uppercase text-[10px] font-bold">{s.status === "cancelled" ? "Cancelled" : s.paymentStatus}</td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => onPrint({ kind: "wholesale", sale: s, party: wholesaleParties.find(w => w.id === s.wholesalePartyId) })} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer" title="Print / PDF"><Printer className="w-3.5 h-3.5" /></button>
                        {s.status === "posted" && permissions?.create !== false && (
                          <button type="button" onClick={() => { setRetQtys({}); setRetReason(""); setErrorMsg(null); setReturnModal({ kind: "wholesale", sale: s }); }} className="p-1.5 border border-slate-200 rounded-lg hover:bg-amber-50 text-amber-700 cursor-pointer" title="Sales Return"><RotateCcw className="w-3.5 h-3.5" /></button>
                        )}
                        {s.status === "posted" && permissions?.delete !== false && (
                          <button type="button" onClick={() => { setCancelReason(""); setErrorMsg(null); setCancelModal({ kind: "wholesale", id: s.id, number: s.billNumber }); }} className="p-1.5 border border-slate-200 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer" title="Cancel"><XCircle className="w-3.5 h-3.5" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredWhs.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">No wholesale bills found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {billsTab === "counter" && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase"><th className="py-3 px-4">Receipt #</th><th className="py-3 px-3">Date / Shift</th><th className="py-3 px-3">Type / Customer</th><th className="py-3 px-3 text-right">Bottles</th><th className="py-3 px-3 text-right">Cash / UPI / Card</th><th className="py-3 px-3 text-right">Total</th><th className="py-3 px-3 text-center">Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCtr.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-bold">{s.receiptNumber}</td>
                    <td className="py-2.5 px-3 font-mono">{s.saleDate} • {s.shiftLabel}</td>
                    <td className="py-2.5 px-3">{s.customerName || "Counter Customer"}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{s.totalBottles} Btl</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">{formatMoney(s.cashAmount)} / {formatMoney(s.upiAmount)} / {formatMoney(s.cardAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">{formatMoney(s.totalAmount)}</td>
                    <td className="py-2.5 px-3 text-center uppercase text-[10px] font-bold">{s.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => onPrint({ kind: "counter", sale: s })} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer" title="Print / PDF"><Printer className="w-3.5 h-3.5" /></button>
                        {s.status === "posted" && permissions?.create !== false && (
                          <button type="button" onClick={() => { setRetQtys({}); setRetReason(""); setErrorMsg(null); setReturnModal({ kind: "counter", sale: s }); }} className="p-1.5 border border-slate-200 rounded-lg hover:bg-amber-50 text-amber-700 cursor-pointer" title="Sales Return"><RotateCcw className="w-3.5 h-3.5" /></button>
                        )}
                        {s.status === "posted" && permissions?.delete !== false && (
                          <button type="button" onClick={() => { setCancelReason(""); setErrorMsg(null); setCancelModal({ kind: "counter", id: s.id, number: s.receiptNumber }); }} className="p-1.5 border border-slate-200 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer" title="Cancel"><XCircle className="w-3.5 h-3.5" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredCtr.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">No counter sales found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {billsTab === "returns" && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase"><th className="py-3 px-4">Return #</th><th className="py-3 px-3">Type</th><th className="py-3 px-3">Date</th><th className="py-3 px-3">Ref / Party</th><th className="py-3 px-3 text-right">Bottles</th><th className="py-3 px-3 text-right">Amount</th><th className="py-3 px-4">Reason</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {returns.map(r => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono font-bold">{r.returnNumber}</td>
                    <td className="py-2.5 px-3 uppercase text-[10px] font-bold">{r.returnType.replace("_", " ")}</td>
                    <td className="py-2.5 px-3 font-mono">{r.returnDate}</td>
                    <td className="py-2.5 px-3">{r.originalReferenceNumber} — {r.partyName}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{r.totalBottles} Btl</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">{formatMoney(r.totalAmount)}</td>
                    <td className="py-2.5 px-4">{r.reason}</td>
                  </tr>
                ))}
                {returns.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">No returns posted yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cancelModal && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Cancel {cancelModal.number}</h3>
            {errorMsg && <div className="p-2 bg-rose-50 text-rose-800 rounded-lg">{errorMsg}</div>}
            <form onSubmit={handleCancelSale} className="space-y-3">
              <textarea required rows={3} value={cancelReason} onChange={e => setCancelReason(e.target.value)} placeholder="Cancellation reason (min 3 chars)..." className="w-full p-2.5 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setCancelModal(null)} className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer">Back</button><button type="submit" className="px-4 py-2 bg-rose-600 text-white rounded-lg font-bold cursor-pointer">Confirm Cancel</button></div>
            </form>
          </div>
        </div>
      )}

      {returnModal && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Sales Return</h3>
            {errorMsg && <div className="p-2 bg-rose-50 text-rose-800 rounded-lg">{errorMsg}</div>}
            <form onSubmit={handleSaleReturn} className="space-y-3">
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {returnModal.sale.items.map((it: any) => (
                  <div key={it.productId} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                      <div className="font-semibold">{it.brandName} {it.productName} ({it.sizeLabel})</div>
                      <div className="font-mono text-[11px] text-slate-500">Sold: {it.totalBottles ?? it.quantityBottles} Btl</div>
                    </div>
                    <input type="number" min={0} max={it.totalBottles ?? it.quantityBottles} value={retQtys[it.productId] || 0} onChange={e => setRetQtys({ ...retQtys, [it.productId]: Math.max(0, Number(e.target.value) || 0) })} className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
                  </div>
                ))}
              </div>
              <input type="text" required value={retReason} onChange={e => setRetReason(e.target.value)} placeholder="Return reason..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setReturnModal(null)} className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer">Cancel</button><button type="submit" className="px-4 py-2 bg-amber-600 text-white rounded-lg font-bold cursor-pointer">Post Sales Return</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
