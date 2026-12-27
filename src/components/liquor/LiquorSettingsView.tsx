/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import {
  Settings,
  Save,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Sliders
} from "lucide-react";
import { LiquorSettings, LiquorTaxRule, ModulePermissions } from "../../types.js";
import { LiquorFullStateResponse, liquorFetch } from "./liquorApi";

interface LiquorSettingsViewProps {
  state: LiquorFullStateResponse;
  token: string;
  settingsPerms: ModulePermissions;
  onRefresh: () => Promise<void>;
  onOpenGeneralSettings: () => void;
}

function todayTaxDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function LiquorSettingsView({
  state,
  token,
  settingsPerms,
  onRefresh,
  onOpenGeneralSettings
}: LiquorSettingsViewProps) {
  const [form, setForm] = useState<LiquorSettings>({ ...state.settings });
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setForm({ ...state.settings });
  }, [state.settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsPerms.update) {
      setErrorMsg("You do not have permission to update liquor shop settings.");
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await liquorFetch("/settings", token, {
        method: "PUT",
        body: JSON.stringify(form)
      });
      setSuccessMsg("Liquor shop operational & compliance settings updated.");
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div id="liquor-settings-view" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Liquor Shop Rules & Store Configuration</h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure excise license number, 10 PM daily closing cutoff, expense allocation rules, TCS landed-cost policy, and stock/rate safeguards.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenGeneralSettings}
          className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Store Profile, Backup & Reset</span>
        </button>
      </div>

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

      <form onSubmit={handleSave} className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Excise & Closing Cutoff */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
              <Sliders className="w-4 h-4 text-emerald-600" />
              <span>Excise, Closing & Purchase Rules</span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="liquor-excise-license-input">
                Excise License Number (Printed on Bills & Closing Statements)
              </label>
              <input
                id="liquor-excise-license-input"
                type="text"
                value={form.exciseLicenseNo}
                onChange={(e) => setForm({ ...form, exciseLicenseNo: e.target.value })}
                placeholder="e.g. FL-II-MUM-2026-808"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="liquor-default-closing-time-input">
                  Default Daily Closing Cutoff Time
                </label>
                <input
                  id="liquor-default-closing-time-input"
                  type="time"
                  value={form.defaultClosingTime}
                  onChange={(e) => setForm({ ...form, defaultClosingTime: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="liquor-allocation-basis-select">
                  Purchase Expense Allocation Basis
                </label>
                <select
                  id="liquor-allocation-basis-select"
                  value={form.expenseAllocationBasis}
                  onChange={(e) => setForm({ ...form, expenseAllocationBasis: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="quantity">By Quantity (Bottles)</option>
                  <option value="value">By Basic Value (₹)</option>
                  <option value="equal">Equal Across SKUs</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Default Purchase Entry Unit</label>
                <select
                  value={form.defaultPurchaseUnit}
                  onChange={(e) => setForm({ ...form, defaultPurchaseUnit: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="case">Case / Box</option>
                  <option value="bottle">Bottle</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Default Wholesale Unit</label>
                <select
                  value={form.defaultSalesUnit}
                  onChange={(e) => setForm({ ...form, defaultSalesUnit: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="case">Case / Box</option>
                  <option value="bottle">Bottle</option>
                </select>
              </div>
            </div>
          </div>

          {/* Accounting & Safeguard Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
              <Shield className="w-4 h-4 text-slate-700" />
              <span>Costing, Stock & Audit Safeguards</span>
            </div>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.tcsIncludedInLandedCost}
                onChange={(e) => setForm({ ...form, tcsIncludedInLandedCost: e.target.checked })}
                className="mt-0.5"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900">Include TCS in Product Landed Cost</div>
                <div className="text-slate-500">Unchecked by default (TCS tracked separately as a recoverable tax component).</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowNegativeCounterStock}
                onChange={(e) => setForm({ ...form, allowNegativeCounterStock: e.target.checked })}
                className="mt-0.5"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900">Allow Negative Counter Stock</div>
                <div className="text-slate-500">Recommended OFF to prevent overselling beyond available bottles.</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowNegativeWholesaleStock}
                onChange={(e) => setForm({ ...form, allowNegativeWholesaleStock: e.target.checked })}
                className="mt-0.5"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900">Allow Negative Wholesale Stock</div>
                <div className="text-slate-500">Recommended OFF so wholesale dispatches validate physical availability.</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requireReasonForRateOverride}
                onChange={(e) => setForm({ ...form, requireReasonForRateOverride: e.target.checked })}
                className="mt-0.5"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900">Require Reason on Wholesale Rate Override</div>
                <div className="text-slate-500">Enforces audit trail and mandatory reason whenever a contracted party rate is altered.</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requireReasonForClosingReopen}
                onChange={(e) => setForm({ ...form, requireReasonForClosingReopen: e.target.checked })}
                className="mt-0.5"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900">Require Authorization Reason to Reopen Daily Closing</div>
                <div className="text-slate-500">Protects finalized closing dates from unauthorized edits or backdated posting.</div>
              </div>
            </label>
          </div>
        </div>

        {/* Effective-dated multi-component tax rules */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Liquor Tax Rule Master</h2>
              <p className="text-[11px] text-slate-500 mt-1">Configure separate VAT, GST, TCS, Excise and custom components by product type, transaction and effective date. TCS starts at the current 2% statutory default from 1-Apr-2026 and remains editable; other tax rates start at zero. Verify applicability before enabling.</p>
            </div>
            {settingsPerms.update && (
              <button type="button" onClick={() => setForm(current => ({ ...current, taxRules: [...(current.taxRules || []), {
                id: `lq_tax_${Date.now()}`, name: "New tax rule", kind: "vat", ratePercent: 0,
                productTypes: [], appliesTo: ["purchase", "wholesale_sale", "counter_sale"],
                effectiveFrom: todayTaxDate(), enabled: false, priceInclusive: false, collectFromBuyer: true
              }] }))} className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">Add Tax Rule</button>
            )}
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
            Rates must be confirmed against the current Maharashtra notification and your licence/transaction category before activation. Excise embedded in MRP must not be charged twice. TCS must respect the buyer-use exemption for retail personal consumption.
          </div>
          {(form.taxRules || []).length === 0 && <p className="text-xs text-slate-500 py-3">No tax rules configured. Existing billing calculations remain unchanged until rules are configured and the tax engine integration is enabled.</p>}
          {(form.taxRules || []).map((rule, index) => (
            <div key={rule.id} className="border border-slate-200 rounded-xl p-3 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="text-[11px] font-semibold text-slate-600">Rule Name
                  <input value={rule.name} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, name: e.target.value } : r) }))} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-xs" maxLength={100}/>
                </label>
                <label className="text-[11px] font-semibold text-slate-600">Tax Type
                  <select value={rule.kind} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, kind: e.target.value as LiquorTaxRule["kind"] } : r) }))} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-xs bg-white">
                    <option value="vat">VAT</option><option value="gst">GST</option><option value="tcs">TCS</option><option value="excise">Excise Duty</option><option value="other">Other</option>
                  </select>
                </label>
                <label className="text-[11px] font-semibold text-slate-600">Rate (%)
                  <input type="number" min="0" max="1000" step="0.01" value={rule.ratePercent} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, ratePercent: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) } : r) }))} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-xs font-mono"/>
                </label>
                <label className="text-[11px] font-semibold text-slate-600">Product Types (comma separated)
                  <input value={rule.productTypes.join(", ")} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, productTypes: e.target.value.split(",").map(v => v.trim()).filter(Boolean) } : r) }))} placeholder="IMFL, Beer, Wine" className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-xs"/>
                </label>
                <label className="text-[11px] font-semibold text-slate-600">Effective From
                  <input type="date" value={rule.effectiveFrom} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, effectiveFrom: e.target.value } : r) }))} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-xs"/>
                </label>
                <label className="text-[11px] font-semibold text-slate-600">Effective To (optional)
                  <input type="date" value={rule.effectiveTo || ""} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, effectiveTo: e.target.value || undefined } : r) }))} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-xs"/>
                </label>
                <div className="md:col-span-2 flex flex-wrap items-center gap-4 text-[11px] pt-5">
                  {(["purchase", "wholesale_sale", "counter_sale"] as const).map(scope => <label key={scope} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={rule.appliesTo.includes(scope)} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, appliesTo: e.target.checked ? [...r.appliesTo, scope] : r.appliesTo.filter(v => v !== scope) } : r) }))}/>{scope.replace("_", " ")}</label>)}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-[11px]">
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={rule.enabled} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, enabled: e.target.checked } : r) }))}/>Enabled</label>
                  <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={rule.priceInclusive} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, priceInclusive: e.target.checked } : r) }))}/>Included in price / MRP</label>
                  <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={rule.collectFromBuyer} onChange={e => setForm(current => ({ ...current, taxRules: current.taxRules.map((r, i) => i === index ? { ...r, collectFromBuyer: e.target.checked } : r) }))}/>Collect separately where applicable</label>
                </div>
                <button type="button" onClick={() => setForm(current => ({ ...current, taxRules: current.taxRules.filter((_, i) => i !== index) }))} className="text-rose-700 font-semibold">Remove rule</button>
              </div>
            </div>
          ))}
        </div>

        {settingsPerms.update && (
          <div className="flex justify-end">
            <button
              type="submit"
              id="save-liquor-settings-btn"
              disabled={saving}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Saving Settings..." : "Save Liquor Shop Settings"}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
