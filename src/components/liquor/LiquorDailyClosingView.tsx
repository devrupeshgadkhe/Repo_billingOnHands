/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  Lock,
  Unlock,
  Clock,
  RefreshCw,
  Printer,
  CheckCircle2,
  AlertTriangle,
  History
} from "lucide-react";
import { LiquorDailyClosing, ModulePermissions } from "../../types.js";
import {
  LiquorFullStateResponse,
  LiquorPrintPayload,
  formatCaseBottles,
  formatMoney,
  liquorFetch,
  todayIso
} from "./liquorApi";

interface LiquorDailyClosingViewProps {
  state: LiquorFullStateResponse;
  token: string;
  closingPerms: ModulePermissions;
  onRefresh: () => Promise<void>;
  onPrint: (payload: LiquorPrintPayload) => void;
}

export default function LiquorDailyClosingView({
  state,
  token,
  closingPerms,
  onRefresh,
  onPrint
}: LiquorDailyClosingViewProps) {
  const [closingDate, setClosingDate] = useState<string>(todayIso());
  const [cutoffTime, setCutoffTime] = useState<string>(state.settings.defaultClosingTime || "22:00");
  const [notes, setNotes] = useState<string>("");
  const [preview, setPreview] = useState<LiquorDailyClosing | null>(null);
  const [alreadyFinalized, setAlreadyFinalized] = useState<boolean>(false);
  const [existingClosing, setExistingClosing] = useState<LiquorDailyClosing | null>(null);
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [reopenTarget, setReopenTarget] = useState<LiquorDailyClosing | null>(null);
  const [reopenReason, setReopenReason] = useState<string>("");

  const loadPreview = async (targetDate: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await liquorFetch<{
        preview: LiquorDailyClosing;
        alreadyFinalized: boolean;
        existingClosing: LiquorDailyClosing | null;
      }>(`/closings/preview?date=${encodeURIComponent(targetDate)}`, token);
      setPreview(data.preview);
      setAlreadyFinalized(Boolean(data.alreadyFinalized));
      setExistingClosing(data.existingClosing);
      const initialCounts: Record<string, number> = {};
      for (const snap of data.preview.productSnapshots) {
        initialCounts[snap.productId] = snap.calculatedClosingBottles;
      }
      setPhysicalCounts(initialCounts);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to load daily closing preview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview(closingDate);
  }, [closingDate, state.dailyClosings.length]);

  useEffect(() => {
    setCutoffTime(state.settings.defaultClosingTime || "22:00");
  }, [state.settings.defaultClosingTime]);

  const liveVarianceTotals = useMemo(() => {
    if (!preview) return { calcBottles: 0, physBottles: 0, varBottles: 0, varValue: 0 };
    let calcBottles = 0;
    let physBottles = 0;
    let varBottles = 0;
    let varValue = 0;
    for (const s of preview.productSnapshots) {
      const phys = physicalCounts[s.productId] !== undefined
        ? Math.max(0, Math.round(Number(physicalCounts[s.productId]) || 0))
        : s.calculatedClosingBottles;
      const v = phys - s.calculatedClosingBottles;
      calcBottles += s.calculatedClosingBottles;
      physBottles += phys;
      varBottles += v;
      varValue += v * s.landedCostPerBottle;
    }
    return { calcBottles, physBottles, varBottles, varValue };
  }, [preview, physicalCounts]);

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingPerms.create) {
      setErrorMsg("You do not have permission to finalize daily closings.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const data = await liquorFetch<{ closing: LiquorDailyClosing }>("/closings", token, {
        method: "POST",
        body: JSON.stringify({
          closingDate,
          cutoffTime,
          physicalCounts,
          notes
        })
      });
      setSuccessMsg(`Daily Closing ${data.closing.closingNumber} finalized for ${closingDate}.`);
      setNotes("");
      await onRefresh();
      await loadPreview(closingDate);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to finalize daily closing.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenTarget) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const data = await liquorFetch<{ closing: LiquorDailyClosing }>(
        `/closings/${encodeURIComponent(reopenTarget.id)}/reopen`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ reason: reopenReason.trim() })
        }
      );
      setSuccessMsg(`Daily Closing ${data.closing.closingNumber} (${data.closing.closingDate}) has been reopened.`);
      setReopenTarget(null);
      setReopenReason("");
      await onRefresh();
      await loadPreview(closingDate);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to reopen daily closing.");
    } finally {
      setSubmitting(false);
    }
  };

  const displayClosing = alreadyFinalized && existingClosing ? existingClosing : preview;

  return (
    <div id="liquor-daily-closing-view" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Daily Closing & End-of-Day Reconciliation</h1>
          <p className="text-xs text-slate-500 mt-1">
            Verify bottle counts, reconcile Cash/UPI/Bank/Card/Credit collections, and lock daily register at {state.settings.defaultClosingTime || "22:00"} (10:00 PM).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div>
            <label className="sr-only" htmlFor="closing-date-input">Closing Date</label>
            <input
              id="closing-date-input"
              type="date"
              value={closingDate}
              onChange={(e) => setClosingDate(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-white text-slate-800"
            />
          </div>
          <button
            type="button"
            onClick={() => loadPreview(closingDate)}
            disabled={loading}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Preview</span>
          </button>
          {displayClosing && (
            <button
              type="button"
              onClick={() => onPrint({ kind: "closing", closing: displayClosing })}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Statement</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback alerts */}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Status banner */}
      {alreadyFinalized && existingClosing ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-amber-900">
                Day Finalized & Locked ({existingClosing.closingNumber})
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Closed on {new Date(existingClosing.closedAt).toLocaleString("en-IN")} by <strong>{existingClosing.closedBy}</strong> at cutoff <span className="font-mono">{existingClosing.cutoffTime}</span>. New purchases, sales, returns, or adjustments for {closingDate} are locked.
              </p>
            </div>
          </div>
          {closingPerms.update && (
            <button
              type="button"
              id="reopen-current-closing-btn"
              onClick={() => {
                setReopenTarget(existingClosing);
                setReopenReason("");
              }}
              className="px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Reopen Day</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-900">
            <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>Open Register ({closingDate})</strong> — Verify physical bottle counts below and finalize End-of-Day Closing. Default cutoff: <span className="font-mono font-bold">{state.settings.defaultClosingTime || "22:00"}</span>.
            </span>
          </div>
        </div>
      )}

      {/* Summary KPI Grid */}
      {displayClosing && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500 font-medium">Counter Sales</div>
            <div className="text-base font-bold font-mono text-slate-900 mt-1">{formatMoney(displayClosing.counterSalesTotal)}</div>
            <div className="text-[10px] text-slate-500 font-mono">{displayClosing.counterBottles} Btl</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500 font-medium">Wholesale Sales</div>
            <div className="text-base font-bold font-mono text-slate-900 mt-1">{formatMoney(displayClosing.wholesaleSalesTotal)}</div>
            <div className="text-[10px] text-slate-500 font-mono">{displayClosing.wholesaleBottles} Btl</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500 font-medium">Cash / UPI / Bank</div>
            <div className="text-base font-bold font-mono text-emerald-700 mt-1">
              {formatMoney(displayClosing.cashTotal + displayClosing.upiTotal + displayClosing.bankTotal + displayClosing.cardTotal)}
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              Cash {formatMoney(displayClosing.cashTotal)} • UPI {formatMoney(displayClosing.upiTotal)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500 font-medium">Credit Sales</div>
            <div className="text-base font-bold font-mono text-amber-700 mt-1">{formatMoney(displayClosing.creditSalesTotal)}</div>
            <div className="text-[10px] text-slate-500 font-mono">Recv: {formatMoney(displayClosing.receivablesTotal)}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500 font-medium">Purchases + TCS</div>
            <div className="text-base font-bold font-mono text-slate-900 mt-1">{formatMoney(displayClosing.purchaseTotal)}</div>
            <div className="text-[10px] text-slate-500 font-mono">
              TCS {formatMoney(displayClosing.tcsTotal)} • Exp {formatMoney(displayClosing.purchaseExpensesTotal)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500 font-medium">Est. Net Profit</div>
            <div className={`text-base font-bold font-mono mt-1 ${displayClosing.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
              {formatMoney(displayClosing.netProfit)}
            </div>
            <div className="text-[10px] text-slate-500 font-mono">Gross: {formatMoney(displayClosing.grossProfit)}</div>
          </div>
        </div>
      )}

      {/* Physical Count Verification & Closing Form */}
      {displayClosing && (
        <form onSubmit={handleFinalize} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">SKU-Wise Closing Stock & Physical Bottle Count</h2>
              <p className="text-[11px] text-slate-500">
                Enter actual counted bottles on shelves to detect shrinkage or variance before locking the day.
              </p>
            </div>
            {!alreadyFinalized && (
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="text-slate-600">
                  System: <strong>{liveVarianceTotals.calcBottles}</strong> Btl
                </span>
                <span className="text-slate-600">
                  Physical: <strong>{liveVarianceTotals.physBottles}</strong> Btl
                </span>
                <span className={`font-bold ${liveVarianceTotals.varBottles === 0 ? "text-emerald-700" : "text-rose-700"}`}>
                  Var: {liveVarianceTotals.varBottles > 0 ? "+" : ""}{liveVarianceTotals.varBottles} Btl ({formatMoney(liveVarianceTotals.varValue)})
                </span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-3">Brand & Product (Size)</th>
                  <th className="py-2.5 px-3 text-right">Opening</th>
                  <th className="py-2.5 px-3 text-right">Purchase</th>
                  <th className="py-2.5 px-3 text-right">Wholesale</th>
                  <th className="py-2.5 px-3 text-right">Counter</th>
                  <th className="py-2.5 px-3 text-right">Returns/Adj</th>
                  <th className="py-2.5 px-3 text-right">System Closing</th>
                  <th className="py-2.5 px-3 text-right">Physical Count (Btl)</th>
                  <th className="py-2.5 px-3 text-right">Variance</th>
                  <th className="py-2.5 px-3 text-right">Closing Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayClosing.productSnapshots.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-6 text-center text-slate-500">
                      No products available for closing reconciliation.
                    </td>
                  </tr>
                ) : (
                  displayClosing.productSnapshots.map((snap) => {
                    const physVal = alreadyFinalized
                      ? snap.physicalClosingBottles
                      : (physicalCounts[snap.productId] ?? snap.calculatedClosingBottles);
                    const variance = physVal - snap.calculatedClosingBottles;
                    const retAdj = snap.saleReturnBottles - snap.purchaseReturnBottles + snap.adjustmentBottles;
                    return (
                      <tr key={snap.productId} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">
                            {snap.brandName} {snap.productName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {snap.sizeLabel} • {snap.bottlesPerCase} Btl/Cs
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono">{snap.openingBottles}</td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700">+{snap.purchaseBottles}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-700">-{snap.wholesaleBottles}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-700">-{snap.counterBottles}</td>
                        <td className="py-2 px-3 text-right font-mono">{retAdj >= 0 ? `+${retAdj}` : retAdj}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                          <div>{snap.calculatedClosingBottles} Btl</div>
                          <div className="text-[10px] text-slate-400">{formatCaseBottles(snap.calculatedClosingBottles, snap.bottlesPerCase)}</div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {alreadyFinalized ? (
                            <span className="font-bold">{snap.physicalClosingBottles}</span>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              aria-label={`Physical count for ${snap.brandName} ${snap.productName} ${snap.sizeLabel}`}
                              data-physical-product={snap.productId}
                              value={physVal}
                              onChange={(e) =>
                                setPhysicalCounts((prev) => ({
                                  ...prev,
                                  [snap.productId]: Math.max(0, Math.floor(Number(e.target.value) || 0))
                                }))
                              }
                              className="w-24 px-2 py-1 border border-slate-300 rounded text-right font-mono text-xs bg-white"
                            />
                          )}
                        </td>
                        <td className={`py-2 px-3 text-right font-mono font-bold ${variance === 0 ? "text-emerald-700" : "text-rose-700"}`}>
                          {variance > 0 ? `+${variance}` : variance} Btl
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                          {formatMoney(snap.stockValue)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {!alreadyFinalized && (
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1" htmlFor="closing-cutoff-input">
                    Closing Cutoff Time (HH:mm)
                  </label>
                  <input
                    id="closing-cutoff-input"
                    type="time"
                    value={cutoffTime}
                    onChange={(e) => setCutoffTime(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1" htmlFor="closing-notes-input">
                    Closing Remarks / Cash Drawer Notes
                  </label>
                  <input
                    id="closing-notes-input"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional variance or register notes..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  />
                </div>
              </div>

              {closingPerms.create ? (
                <button
                  type="submit"
                  id="finalize-daily-closing-btn"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>{submitting ? "Finalizing..." : `Finalize Closing (${closingDate})`}</span>
                </button>
              ) : (
                <div className="text-xs text-amber-700 font-medium">
                  View-only access: daily closing creation permission required to finalize.
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {/* Historical Closings Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-bold text-slate-900">Daily Closing History</h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500">{state.dailyClosings.length} records</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                <th className="py-2.5 px-3">Closing No</th>
                <th className="py-2.5 px-3">Date & Cutoff</th>
                <th className="py-2.5 px-3 text-right">Total Sales</th>
                <th className="py-2.5 px-3 text-right">Cash / UPI</th>
                <th className="py-2.5 px-3 text-right">Closing Stock</th>
                <th className="py-2.5 px-3 text-right">Variance</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Closed By</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.dailyClosings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-500">
                    No daily closings recorded yet.
                  </td>
                </tr>
              ) : (
                state.dailyClosings
                  .slice()
                  .sort((a, b) => b.closingDate.localeCompare(a.closingDate) || b.closedAt.localeCompare(a.closedAt))
                  .map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{c.closingNumber}</td>
                      <td className="py-2.5 px-3 font-mono">
                        <div>{c.closingDate}</div>
                        <div className="text-[10px] text-slate-500">Cutoff: {c.cutoffTime}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatMoney(c.totalSales)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <div>Cash: {formatMoney(c.cashTotal)}</div>
                        <div className="text-[10px] text-slate-500">UPI: {formatMoney(c.upiTotal)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <div>{c.physicalClosingBottles} Btl</div>
                        <div className="text-[10px] text-slate-500">{formatMoney(c.stockValuationClosing)}</div>
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${c.varianceBottles === 0 ? "text-emerald-700" : "text-rose-700"}`}>
                        {c.varianceBottles > 0 ? `+${c.varianceBottles}` : c.varianceBottles} Btl
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            c.status === "finalized"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {c.status}
                        </span>
                        {c.reopenReason && (
                          <div className="text-[10px] text-slate-500 mt-0.5">Reopened: {c.reopenReason}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        <div>{c.closedBy}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(c.closedAt).toLocaleDateString("en-IN")}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPrint({ kind: "closing", closing: c })}
                            className="px-2 py-1 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Print
                          </button>
                          {c.status === "finalized" && closingPerms.update && (
                            <button
                              type="button"
                              onClick={() => {
                                setReopenTarget(c);
                                setReopenReason("");
                              }}
                              className="px-2 py-1 border border-amber-300 bg-amber-50 rounded text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                            >
                              Reopen
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Authorized Reopen Modal */}
      {reopenTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleReopenSubmit} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <Unlock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Authorized Reopen: {reopenTarget.closingNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Reopening <strong>{reopenTarget.closingDate}</strong> marks the existing closing as reversed and logs an audit entry.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="reopen-reason-input">
                Mandatory Authorization Reason (min 5 characters)
              </label>
              <textarea
                id="reopen-reason-input"
                rows={3}
                required
                minLength={5}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="State reason for reopening this finalized closing..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setReopenTarget(null);
                  setReopenReason("");
                }}
                className="px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="confirm-reopen-closing-btn"
                disabled={submitting}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                {submitting ? "Reopening..." : "Confirm Reopen"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
