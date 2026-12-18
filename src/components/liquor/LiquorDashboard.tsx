/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from "react";
import {
  Wine,
  ShoppingBag,
  FileText,
  Truck,
  Package,
  Clock,
  AlertTriangle,
  TrendingUp,
  ArrowRight,
  Lock,
  Unlock
} from "lucide-react";
import { LiquorFullStateResponse, LiquorWorkspaceTab, formatMoney, formatCaseBottles, todayIso } from "./liquorApi";

interface LiquorDashboardProps {
  state: LiquorFullStateResponse;
  onNavigate: (tab: LiquorWorkspaceTab) => void;
}

export default function LiquorDashboard({ state, onNavigate }: LiquorDashboardProps) {
  const today = todayIso();

  const metrics = useMemo(() => {
    const todayCounter = state.counterSales
      .filter(s => s.status === "posted" && s.saleDate === today)
      .reduce((sum, s) => sum + s.totalAmount, 0);
    const todayWholesale = state.wholesaleSales
      .filter(s => s.status === "posted" && s.saleDate === today)
      .reduce((sum, s) => sum + s.totalAmount, 0);
    const todayPurchases = state.purchases
      .filter(p => p.status === "posted" && p.purchaseDate === today)
      .reduce((sum, p) => sum + p.totalPurchaseAmount, 0);
    const stockValue = state.products.reduce(
      (sum, p) => sum + Math.max(0, p.stockBottles) * (p.landedCostPerBottle || p.purchasePricePerBottle),
      0
    );
    const totalBottles = state.products.reduce((sum, p) => sum + Math.max(0, p.stockBottles), 0);
    const lowStock = state.products.filter(p => p.isActive && p.stockBottles <= p.minStockAlertBottles);
    const supplierPayables = state.suppliers.reduce((sum, s) => sum + Math.max(0, s.currentBalance), 0);
    const wholesaleReceivables = state.wholesaleParties.reduce((sum, w) => sum + Math.max(0, w.currentBalance), 0);
    const todayClosing = state.dailyClosings.find(c => c.closingDate === today && c.status === "finalized");

    const now = new Date();
    const [ch, cm] = (state.settings.defaultClosingTime || "22:00").split(":").map(Number);
    const cutoffMins = (ch || 22) * 60 + (cm || 0);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const minsLeft = cutoffMins - nowMins;

    return {
      todayCounter,
      todayWholesale,
      todayTotalSales: todayCounter + todayWholesale,
      todayPurchases,
      stockValue,
      totalBottles,
      lowStock,
      supplierPayables,
      wholesaleReceivables,
      todayClosing,
      minsLeft
    };
  }, [state, today]);

  return (
    <div id="liquor-dashboard-view" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Liquor Shop Operations Overview</h1>
          <p className="text-xs text-slate-500 mt-1">
            {state.business.name} • Excise License: <span className="font-mono font-semibold text-slate-700">{state.settings.exciseLicenseNo || state.business.exciseLicenseNo || "Not Set"}</span> • Date: <span className="font-mono">{today}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("liquor_counter_sales")}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>New Counter Sale</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("liquor_wholesale_sales")}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>New Wholesale Bill</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("liquor_purchase_entry")}
            className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Truck className="w-3.5 h-3.5" />
            <span>New Purchase</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Today Total Sales</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
            {formatMoney(metrics.todayTotalSales)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            Ctr: {formatMoney(metrics.todayCounter)} • Whs: {formatMoney(metrics.todayWholesale)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Current Inventory Value</span>
            <Package className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
            {formatMoney(metrics.stockValue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            {state.products.filter(p => p.isActive).length} Active SKUs • {metrics.totalBottles.toLocaleString("en-IN")} Bottles
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Wholesale Receivables</span>
            <FileText className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
            {formatMoney(metrics.wholesaleReceivables)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Supplier Payables: <span className="font-mono font-semibold text-rose-700">{formatMoney(metrics.supplierPayables)}</span>
          </div>
        </div>

        <div className={`border rounded-xl p-4 shadow-2xs ${metrics.todayClosing ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Daily Closing ({state.settings.defaultClosingTime || "22:00"})</span>
            {metrics.todayClosing ? <Lock className="w-4 h-4 text-emerald-700" /> : <Unlock className="w-4 h-4 text-amber-700" />}
          </div>
          <div className="text-base font-bold text-slate-900 mt-1.5">
            {metrics.todayClosing ? `Closed (${metrics.todayClosing.closingNumber})` : "Open for Billing"}
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="text-[11px] text-slate-600 font-mono">
              {metrics.todayClosing
                ? `Variance: ${metrics.todayClosing.varianceBottles} Btl`
                : metrics.minsLeft > 0
                  ? `${Math.floor(metrics.minsLeft / 60)}h ${metrics.minsLeft % 60}m until cutoff`
                  : "Closing cutoff time reached"}
            </span>
            <button
              type="button"
              onClick={() => onNavigate("liquor_daily_closing")}
              className="text-[11px] font-bold text-slate-900 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Manage</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Low Stock Alert Table */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Low Stock Brand & Size Alerts ({metrics.lowStock.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("liquor_stock")}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Open Stock Management
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase bg-slate-50/50">
                  <th className="py-2.5 px-4">Brand & Product</th>
                  <th className="py-2.5 px-3">Size</th>
                  <th className="py-2.5 px-3 text-right">Current Stock</th>
                  <th className="py-2.5 px-4 text-right">Min Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.lowStock.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      All active liquor SKUs are above minimum stock levels.
                    </td>
                  </tr>
                ) : (
                  metrics.lowStock.slice(0, 8).map(p => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {p.brandName} — {p.productName}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">{p.sizeLabel}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                        {formatCaseBottles(p.stockBottles, p.bottlesPerCase)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600">{p.minStockAlertBottles} Btl</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Audit & Quick Links */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Recent Activity Log
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("liquor_reports")}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              All 19 Reports
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-80">
            {state.auditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No audit events logged yet. Start by adding SKUs, purchases, or sales.
              </div>
            ) : (
              state.auditLogs.slice(0, 10).map(log => (
                <div key={log.id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 truncate">{log.summary}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono mt-0.5">
                    <span>{log.actorUsername} ({log.actorRole})</span>
                    <span>{log.createdAt.slice(0, 16).replace("T", " ")}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
