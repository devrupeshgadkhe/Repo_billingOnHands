/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import { Plus, Search, Edit3, Power, Wine, AlertCircle, CheckCircle2, X } from "lucide-react";
import { LiquorProduct, ModulePermissions } from "../../types.js";
import { liquorFetch, formatMoney, formatCaseBottles } from "./liquorApi";

interface LiquorProductsViewProps {
  products: LiquorProduct[];
  token: string;
  permissions?: ModulePermissions;
  onRefresh: () => Promise<void>;
}

const STANDARD_SIZES = [90, 180, 375, 500, 650, 750, 1000, 1500, 2000];
const CATEGORIES = ["Whisky", "Beer", "Wine", "Rum", "Vodka", "Gin", "Brandy", "Tequila", "Country Liquor", "Mixers & Others"];
const PRODUCT_TYPES = ["IMFL", "Beer", "Wine", "Foreign Liquor", "Country Liquor", "RTD", "Non-Alcoholic"];

interface ProductFormState {
  id?: string;
  brandName: string;
  productName: string;
  category: string;
  productType: string;
  sizeMl: number;
  bottlesPerCase: number;
  purchaseUnit: "case" | "bottle";
  salesUnit: "bottle" | "case";
  bottleBarcode: string;
  caseBarcode: string;
  openingStockBottles: number;
  minStockAlertBottles: number;
  purchasePricePerBottle: number;
  landedCostPerBottle: number;
  mrp: number;
  wholesaleRatePerBottle: number;
  wholesaleRatePerCase: number;
  counterRatePerBottle: number;
  hsnCode: string;
  gstRate: number;
  isActive: boolean;
}

const emptyForm = (): ProductFormState => ({
  brandName: "",
  productName: "",
  category: "Whisky",
  productType: "IMFL",
  sizeMl: 750,
  bottlesPerCase: 12,
  purchaseUnit: "case",
  salesUnit: "bottle",
  bottleBarcode: "",
  caseBarcode: "",
  openingStockBottles: 0,
  minStockAlertBottles: 12,
  purchasePricePerBottle: 0,
  landedCostPerBottle: 0,
  mrp: 0,
  wholesaleRatePerBottle: 0,
  wholesaleRatePerCase: 0,
  counterRatePerBottle: 0,
  hsnCode: "2208",
  gstRate: 0,
  isActive: true
});

export default function LiquorProductsView({
  products,
  token,
  permissions,
  onRefresh
}: LiquorProductsViewProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const canCreate = permissions?.create !== false;
  const canUpdate = permissions?.update !== false;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter(p => {
        if (categoryFilter && p.category !== categoryFilter) return false;
        if (statusFilter === "active" && !p.isActive) return false;
        if (statusFilter === "inactive" && p.isActive) return false;
        if (q) {
          const hay = `${p.brandName} ${p.productName} ${p.sizeLabel} ${p.bottleBarcode || ""} ${p.caseBarcode || ""} ${p.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.brandName.localeCompare(b.brandName) || a.productName.localeCompare(b.productName) || a.sizeMl - b.sizeMl);
  }, [products, search, categoryFilter, statusFilter]);

  const openNew = () => {
    setForm(emptyForm());
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (p: LiquorProduct) => {
    setForm({
      id: p.id,
      brandName: p.brandName,
      productName: p.productName,
      category: p.category,
      productType: p.productType,
      sizeMl: p.sizeMl,
      bottlesPerCase: p.bottlesPerCase,
      purchaseUnit: p.purchaseUnit,
      salesUnit: p.salesUnit,
      bottleBarcode: p.bottleBarcode || "",
      caseBarcode: p.caseBarcode || "",
      openingStockBottles: p.openingStockBottles,
      minStockAlertBottles: p.minStockAlertBottles,
      purchasePricePerBottle: p.purchasePricePerBottle,
      landedCostPerBottle: p.landedCostPerBottle,
      mrp: p.mrp,
      wholesaleRatePerBottle: p.wholesaleRatePerBottle,
      wholesaleRatePerCase: p.wholesaleRatePerCase,
      counterRatePerBottle: p.counterRatePerBottle,
      hsnCode: p.hsnCode || "2208",
      gstRate: p.gstRate || 0,
      isActive: p.isActive
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      if (form.id) {
        await liquorFetch(`/products/${encodeURIComponent(form.id)}`, token, {
          method: "PUT",
          body: JSON.stringify(form)
        });
        setBanner(`Updated SKU: ${form.brandName} ${form.productName} (${form.sizeMl} ml)`);
      } else {
        await liquorFetch("/products", token, {
          method: "POST",
          body: JSON.stringify(form)
        });
        setBanner(`Created SKU: ${form.brandName} ${form.productName} (${form.sizeMl} ml)`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save product SKU.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: LiquorProduct) => {
    try {
      await liquorFetch(`/products/${encodeURIComponent(p.id)}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !p.isActive })
      });
      await onRefresh();
    } catch (err: any) {
      setBanner(err?.message || "Failed to update product status.");
    }
  };

  return (
    <div id="liquor-products-view" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Wine className="w-5 h-5 text-emerald-700" />
            <span>Products & Brand Master</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Each bottle size (e.g. 750 ml vs 180 ml) is maintained as an independent SKU with accurate case-to-bottle conversion.
          </p>
        </div>

        {canCreate && (
          <button
            id="liquor-add-product-btn"
            type="button"
            onClick={openNew}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Brand / Size SKU</span>
          </button>
        )}
      </div>

      {banner && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search brand, product, ml size, bottle or case barcode..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-emerald-600"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                <th className="py-3 px-4">Brand / Product</th>
                <th className="py-3 px-3">Category / Type</th>
                <th className="py-3 px-3">Size & Case Conv.</th>
                <th className="py-3 px-3 text-right">Stock (Cs + Btl)</th>
                <th className="py-3 px-3 text-right">Landed / MRP</th>
                <th className="py-3 px-3 text-right">Whs / Counter Rate</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No liquor SKUs found matching your filter.
                  </td>
                </tr>
              ) : (
                filtered.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{p.brandName}</div>
                      <div className="text-slate-600">{p.productName}</div>
                      {(p.bottleBarcode || p.caseBarcode) && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {p.bottleBarcode && `Btl: ${p.bottleBarcode}`} {p.caseBarcode && `• Cs: ${p.caseBarcode}`}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-800">{p.category}</div>
                      <div className="text-[11px] text-slate-500">{p.productType}</div>
                    </td>
                    <td className="py-3 px-3 font-mono">
                      <div className="font-bold text-slate-900">{p.sizeLabel}</div>
                      <div className="text-[11px] text-slate-500">1 Case = {p.bottlesPerCase} Btl</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <div className={`font-bold ${p.stockBottles <= p.minStockAlertBottles ? "text-rose-700" : "text-slate-900"}`}>
                        {formatCaseBottles(p.stockBottles, p.bottlesPerCase)}
                      </div>
                      <div className="text-[10px] text-slate-400">Min: {p.minStockAlertBottles} Btl</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <div className="text-slate-700">Cost: {formatMoney(p.landedCostPerBottle)}</div>
                      <div className="font-semibold text-slate-900">MRP: {formatMoney(p.mrp)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <div className="text-slate-800">Whs: {formatMoney(p.wholesaleRatePerBottle)}/Btl</div>
                      <div className="font-bold text-emerald-700">Ctr: {formatMoney(p.counterRatePerBottle)}/Btl</div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${p.isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500 border border-slate-200"}`}>
                        {p.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canUpdate && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            title="Edit SKU"
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(p)}
                            title={p.isActive ? "Deactivate SKU" : "Activate SKU"}
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <h3 className="text-sm font-bold text-slate-900">
                {form.id ? "Edit Liquor Product / Size SKU" : "Add New Liquor Product / Size SKU"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 hover:bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Brand Name *</label>
                  <input
                    id="lq-prod-brand"
                    type="text"
                    required
                    value={form.brandName}
                    onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                    placeholder="e.g. Royal Stag"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Product Name *</label>
                  <input
                    id="lq-prod-name"
                    type="text"
                    required
                    value={form.productName}
                    onChange={(e) => setForm({ ...form, productName: e.target.value })}
                    placeholder="e.g. Royal Stag Deluxe Whisky"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category *</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Product Type *</label>
                  <select
                    value={form.productType}
                    onChange={(e) => setForm({ ...form, productType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {PRODUCT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {/* Volume & Case Conversion */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Size / Volume (ml) *</label>
                  <input
                    id="lq-prod-size"
                    type="number"
                    min={1}
                    required
                    value={form.sizeMl}
                    onChange={(e) => setForm({ ...form, sizeMl: Number(e.target.value) || 0 })}
                    list="standard-liquor-sizes"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white"
                  />
                  <datalist id="standard-liquor-sizes">
                    {STANDARD_SIZES.map(s => <option key={s} value={s}>{s} ml</option>)}
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Units per Case (Btl) *</label>
                  <input
                    id="lq-prod-bpc"
                    type="number"
                    min={1}
                    required
                    value={form.bottlesPerCase}
                    onChange={(e) => {
                      const bpc = Math.max(1, Number(e.target.value) || 1);
                      setForm({
                        ...form,
                        bottlesPerCase: bpc,
                        wholesaleRatePerCase: Number((form.wholesaleRatePerBottle * bpc).toFixed(2))
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Default Purchase Unit</label>
                  <select
                    value={form.purchaseUnit}
                    onChange={(e) => setForm({ ...form, purchaseUnit: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="case">Case / Box</option>
                    <option value="bottle">Bottle</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Default Sales Unit</label>
                  <select
                    value={form.salesUnit}
                    onChange={(e) => setForm({ ...form, salesUnit: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="bottle">Bottle</option>
                    <option value="case">Case / Box</option>
                  </select>
                </div>
              </div>

              {/* Barcodes & Stock */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bottle Barcode</label>
                  <input
                    id="lq-prod-bottle-barcode"
                    type="text"
                    value={form.bottleBarcode}
                    onChange={(e) => setForm({ ...form, bottleBarcode: e.target.value })}
                    placeholder="Optional EAN/UPC"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Case Barcode</label>
                  <input
                    id="lq-prod-case-barcode"
                    type="text"
                    value={form.caseBarcode}
                    onChange={(e) => setForm({ ...form, caseBarcode: e.target.value })}
                    placeholder="Optional Case Barcode"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {form.id ? "Initial Opening Stock (Btl)" : "Opening Stock (Bottles)"}
                  </label>
                  <input
                    id="lq-prod-opening"
                    type="number"
                    min={0}
                    disabled={Boolean(form.id)}
                    value={form.openingStockBottles}
                    onChange={(e) => setForm({ ...form, openingStockBottles: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Min Stock Alert (Bottles)</label>
                  <input
                    id="lq-prod-min-stock"
                    type="number"
                    min={0}
                    value={form.minStockAlertBottles}
                    onChange={(e) => setForm({ ...form, minStockAlertBottles: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              {/* Pricing */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Purchase Price / Bottle (₹)</label>
                  <input
                    id="lq-prod-pur-price"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.purchasePricePerBottle}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      setForm({
                        ...form,
                        purchasePricePerBottle: val,
                        landedCostPerBottle: form.id ? form.landedCostPerBottle : val
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Landed Cost / Bottle (₹)</label>
                  <input
                    id="lq-prod-landed"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.landedCostPerBottle}
                    onChange={(e) => setForm({ ...form, landedCostPerBottle: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">MRP / Bottle (₹)</label>
                  <input
                    id="lq-prod-mrp"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Wholesale Rate / Bottle (₹)</label>
                  <input
                    id="lq-prod-whs-rate"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.wholesaleRatePerBottle}
                    onChange={(e) => {
                      const bRate = Number(e.target.value) || 0;
                      setForm({
                        ...form,
                        wholesaleRatePerBottle: bRate,
                        wholesaleRatePerCase: Number((bRate * form.bottlesPerCase).toFixed(2))
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Wholesale Rate / Case (₹)</label>
                  <input
                    id="lq-prod-whs-case-rate"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.wholesaleRatePerCase}
                    onChange={(e) => {
                      const cRate = Number(e.target.value) || 0;
                      setForm({
                        ...form,
                        wholesaleRatePerCase: cRate,
                        wholesaleRatePerBottle: Number((cRate / Math.max(1, form.bottlesPerCase)).toFixed(2))
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Counter Selling Rate / Btl (₹)</label>
                  <input
                    id="lq-prod-ctr-rate"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.counterRatePerBottle}
                    onChange={(e) => setForm({ ...form, counterRatePerBottle: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="lq-prod-save-btn"
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-lg font-bold cursor-pointer"
                >
                  {saving ? "Saving..." : form.id ? "Save Changes" : "Create Product SKU"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
