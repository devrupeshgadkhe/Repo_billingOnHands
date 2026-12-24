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
import { LiquorSettings, ModulePermissions } from "../../types.js";
import { LiquorFullStateResponse, liquorFetch } from "./liquorApi";

interface LiquorSettingsViewProps {
  state: LiquorFullStateResponse;
  token: string;
  settingsPerms: ModulePermissions;
  onRefresh: () => Promise<void>;
  onOpenGeneralSettings: () => void;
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
