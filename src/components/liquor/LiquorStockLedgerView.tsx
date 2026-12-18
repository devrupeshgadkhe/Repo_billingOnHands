/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import { Package, ArrowLeftRight, AlertCircle, CheckCircle2, X, Sliders } from "lucide-react";
import { LiquorProduct, LiquorStockMovement, ModulePermissions } from "../../types.js";
import { formatCaseBottles, formatMoney, liquorFetch, todayIso } from "./liquorApi";

interface LiquorStockLedgerViewProps {
  mode: "liquor_stock" | "liquor_stock_ledger";
  products: LiquorProduct[];
  stockMovements: LiquorStockMovement[];
  token: string;
  permissions?: ModulePermissions;
  onRefresh: () => Promise<void>;
}

export default function LiquorStockLedgerView({
  mode,
  products,
  stockMovements,
  token,
  permissions,
  onRefresh
}: LiquorStockLedgerViewProps) {
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Stock ledger filters
  const [filterProductId, setFilterProductId] = useState("");
  const [filterMoveType, setFilterMoveType] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");

  // Adjustment modal
  const [adjustProduct, setAdjustProduct] = useState<LiquorProduct | null>(null);
  const [adjustKind, setAdjustKind] = useState<"adjustment" | "breakage">("adjustment");
  const [adjustDelta, setAdjustDelta] = useState<number>(0);
  const [adjustDate, setAdjustDate] = useState(todayIso());
  const [adjustReason, setAdjustReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter(p => {
        if (lowStockOnly && p.stockBottles > p.minStockAlertBottles) return false;
        if (q) {
          const hay = `${p.brandName} ${p.productName} ${p.sizeLabel} ${p.category} ${p.bottleBarcode || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.brandName.localeCompare(b.brandName) || a.sizeMl - b.sizeMl);
  }, [products, search, lowStockOnly]);

  const filteredMovements = useMemo(() => {
    return stockMovements
      .filter(m => {
        if (filterProductId && m.productId !== filterProductId) return false;
        if (filterMoveType && m.movementType !== filterMoveType) return false;
        if (filterFrom && m.movementDate < filterFrom) return false;
        if (filterTo && m.movementDate > filterTo) return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [stockMovements, filterProductId, filterMoveType, filterFrom, filterTo]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    setErrorMsg(null);
    try {
      const delta = adjustKind === "breakage" ? -Math.abs(adjustDelta) : adjustDelta;
      await liquorFetch("/stock/adjust", token, {
        method: "POST",
        body: JSON.stringify({
          productId: adjustProduct.id,
          movementDate: adjustDate,
          movementType: adjustKind,
          quantityDeltaBottles: delta,
          reason: adjustReason
        })
      });
      setBanner(`Stock updated for ${adjustProduct.brandName} ${adjustProduct.productName} (${adjustProduct.sizeLabel})`);
      setAdjustProduct(null);
      setAdjustReason("");
      setAdjustDelta(0);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to adjust stock.");
    }
  };

  if (mode === "liquor_stock_ledger") {
    return (
      <div id="liquor-stock-ledger-view" className="space-y-5">
        <div className="border-b border-slate-200 pb-4">
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-emerald-700" />
            <span>Bottle-Level Stock Movement Ledger</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete audit trail of Opening Stock, Purchases, Sales, Returns, Breakage, Adjustments, and Cancellations.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <select value={filterProductId} onChange={e => setFilterProductId(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold">
            <option value="">All Products / Sizes</option>
            {products.map(p => (
              <option key={p.id} value={p.id}>{p.brandName} {p.productName} ({p.sizeLabel})</option>
            ))}
          </select>
          <select value={filterMoveType} onChange={e => setFilterMoveType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
            <option value="">All Movement Types</option>
            <option value="opening">Opening Stock</option>
            <option value="purchase">Purchase Inward</option>
            <option value="wholesale_sale">Wholesale Sale</option>
            <option value="counter_sale">Counter Sale</option>
            <option value="sale_return">Sales Return</option>
            <option value="purchase_return">Purchase Return</option>
            <option value="breakage">Breakage / Wastage</option>
            <option value="adjustment">Manual Adjustment</option>
            <option value="purchase_cancel">Purchase Cancelled</option>
            <option value="wholesale_cancel">Wholesale Cancelled</option>
            <option value="counter_cancel">Counter Cancelled</option>
          </select>
          <input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
          <input type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">Product & Size</th>
                  <th className="py-3 px-3">Movement Type</th>
                  <th className="py-3 px-3">Reference / Party</th>
                  <th className="py-3 px-3 text-right">Qty Change</th>
                  <th className="py-3 px-3 text-right">Balance After</th>
                  <th className="py-3 px-4">Reason / User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMovements.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-slate-400">No stock movements matching filters.</td></tr>
                ) : (
                  filteredMovements.slice(0, 200).map(m => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono">{m.movementDate}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{m.brandName} {m.productName} ({m.sizeMl} ml)</td>
                      <td className="py-2.5 px-3 uppercase font-mono text-[10px]">{m.movementType.replace("_", " ")}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-bold text-slate-800">{m.referenceNumber}</span>
                        {m.partyName && <span className="block text-[11px] text-slate-500">{m.partyName}</span>}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${m.quantityDeltaBottles >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                        {m.quantityDeltaBottles >= 0 ? `+${m.quantityDeltaBottles}` : m.quantityDeltaBottles} Btl
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatCaseBottles(m.balanceAfterBottles, m.bottlesPerCase)}</td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-600">
                        <div>{m.reason || "—"}</div>
                        <div className="text-[10px] font-mono text-slate-400">By: {m.createdBy}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="liquor-stock-view" className="space-y-5">
      <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-emerald-700" />
            <span>Stock Management (Cases & Bottles)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live bottle stock reconciled from a single internal base unit with case-equivalent display, breakage logging, and stock adjustments.
          </p>
        </div>
      </div>

      {banner && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row gap-3 items-center">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search SKU by brand, name, size, barcode..."
          className="flex-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
        />
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
          <input type="checkbox" checked={lowStockOnly} onChange={e => setLowStockOnly(e.target.checked)} className="w-4 h-4 rounded" />
          <span>Show Low Stock Only</span>
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                <th className="py-3 px-4">Brand / Product</th>
                <th className="py-3 px-3">Size & Conv</th>
                <th className="py-3 px-3 text-right">Stock (Bottles)</th>
                <th className="py-3 px-3 text-right">Equivalent Cases</th>
                <th className="py-3 px-3 text-right">Landed Cost</th>
                <th className="py-3 px-3 text-right">Stock Value</th>
                <th className="py-3 px-4 text-right">Adjust / Breakage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.map(p => {
                const cases = Math.floor(Math.max(0, p.stockBottles) / p.bottlesPerCase);
                const loose = Math.max(0, p.stockBottles) % p.bottlesPerCase;
                const val = Math.max(0, p.stockBottles) * (p.landedCostPerBottle || p.purchasePricePerBottle);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {p.brandName} — {p.productName}
                      {p.stockBottles <= p.minStockAlertBottles && (
                        <span className="ml-2 px-1.5 py-0.5 bg-rose-50 border border-rose-200 text-rose-700 text-[10px] rounded font-bold uppercase">Low Stock</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono">{p.sizeLabel} ({p.bottlesPerCase}/Cs)</td>
                    <td className="py-3 px-3 text-right font-mono font-bold">{p.stockBottles} Btl</td>
                    <td className="py-3 px-3 text-right font-mono text-slate-700">{cases} Cs + {loose} Btl</td>
                    <td className="py-3 px-3 text-right font-mono">{formatMoney(p.landedCostPerBottle)}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold">{formatMoney(val)}</td>
                    <td className="py-3 px-4 text-right">
                      {permissions?.update !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            setAdjustProduct(p);
                            setAdjustKind("breakage");
                            setAdjustDelta(1);
                            setAdjustDate(todayIso());
                            setAdjustReason("");
                          }}
                          className="px-2.5 py-1 border border-slate-200 rounded-lg hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" />
                          <span>Adjust / Breakage</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust / Breakage Modal */}
      {adjustProduct && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Stock Adjustment / Breakage</h3>
              <button type="button" onClick={() => setAdjustProduct(null)} className="cursor-pointer"><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono">
              {adjustProduct.brandName} {adjustProduct.productName} ({adjustProduct.sizeLabel}) • Available: <strong>{adjustProduct.stockBottles} Btl</strong>
            </div>
            {errorMsg && <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold flex items-center gap-1.5"><AlertCircle className="w-4 h-4" />{errorMsg}</div>}
            <form onSubmit={handleAdjustSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Type</label>
                  <select value={adjustKind} onChange={e => setAdjustKind(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="breakage">Breakage / Wastage (-)</option>
                    <option value="adjustment">Audit Adjustment (+/-)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date</label>
                  <input type="date" required value={adjustDate} onChange={e => setAdjustDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {adjustKind === "breakage" ? "Broken / Wasted Bottles (Count)" : "Bottle Quantity Delta (e.g. -2 or +5)"}
                </label>
                <input
                  type="number"
                  required
                  value={adjustDelta}
                  onChange={e => setAdjustDelta(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason *</label>
                <input type="text" required value={adjustReason} onChange={e => setAdjustReason(e.target.value)} placeholder="e.g. Bottle broken in godown handling" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdjustProduct(null)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer">Record Stock Movement</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
