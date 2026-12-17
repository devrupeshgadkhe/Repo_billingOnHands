/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, AlertTriangle } from "lucide-react";
import { ModulePermissions, UserPermissions } from "../../types.js";
import {
  LiquorFullStateResponse,
  LiquorPrintPayload,
  LiquorWorkspaceTab,
  liquorFetch
} from "./liquorApi";
import LiquorDashboard from "./LiquorDashboard";
import LiquorProductsView from "./LiquorProductsView";
import LiquorSuppliersView from "./LiquorSuppliersView";
import LiquorPurchasesView from "./LiquorPurchasesView";
import LiquorStockLedgerView from "./LiquorStockLedgerView";
import LiquorWholesaleView from "./LiquorWholesaleView";
import LiquorCounterSalesView from "./LiquorCounterSalesView";
import LiquorDailyClosingView from "./LiquorDailyClosingView";
import LiquorReportsView from "./LiquorReportsView";
import LiquorSettingsView from "./LiquorSettingsView";
import LiquorPrintModal from "./LiquorPrintModal";

interface LiquorWorkspaceProps {
  activeTab: LiquorWorkspaceTab;
  onNavigateTab: (tab: string) => void;
  token: string;
  userRole: string;
  permissions?: UserPermissions;
  onRefreshParentDb: () => Promise<void>;
}

const FULL_PERMS: ModulePermissions = { view: true, create: true, update: true, delete: true };
const VIEW_ONLY_PERMS: ModulePermissions = { view: true, create: false, update: false, delete: false };

export default function LiquorWorkspace({
  activeTab,
  onNavigateTab,
  token,
  userRole,
  permissions,
  onRefreshParentDb
}: LiquorWorkspaceProps) {
  const [state, setState] = useState<LiquorFullStateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printPayload, setPrintPayload] = useState<LiquorPrintPayload | null>(null);

  const loadLiquorState = useCallback(async (silent = false) => {
    if (!silent && !state) setLoading(true);
    setErrorMsg(null);
    try {
      const data = await liquorFetch<LiquorFullStateResponse>("/state", token);
      setState(data);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to load Liquor Shop data.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      loadLiquorState(false);
    }
  }, [token, loadLiquorState]);

  const handleRefreshAll = useCallback(async () => {
    await loadLiquorState(true);
    await onRefreshParentDb();
  }, [loadLiquorState, onRefreshParentDb]);

  const resolvedPerms = useMemo(() => {
    const isAdminLike = userRole === "owner" || userRole === "admin" || userRole === "manager";
    const fallback = isAdminLike ? FULL_PERMS : VIEW_ONLY_PERMS;
    return {
      items: permissions?.items || fallback,
      parties: permissions?.parties || fallback,
      purchases: permissions?.purchases || fallback,
      sales: permissions?.sales || fallback,
      reports: permissions?.reports || fallback,
      settings: permissions?.settings || (isAdminLike ? FULL_PERMS : VIEW_ONLY_PERMS),
      liquor_rate_cards: permissions?.liquor_rate_cards || (isAdminLike ? FULL_PERMS : VIEW_ONLY_PERMS),
      liquor_daily_closing: permissions?.liquor_daily_closing || (isAdminLike ? FULL_PERMS : { view: true, create: true, update: false, delete: false })
    };
  }, [permissions, userRole]);

  if (loading && !state) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-slate-500">
        <RefreshCw className="w-6 h-6 animate-spin text-emerald-600" />
        <p className="text-xs font-medium">Loading Liquor Shop Operations Engine...</p>
      </div>
    );
  }

  if (errorMsg && !state) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-800 space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm">
          <AlertTriangle className="w-5 h-5" />
          <span>Unable to load Liquor Shop workspace</span>
        </div>
        <p className="text-xs">{errorMsg}</p>
        <button
          type="button"
          onClick={() => loadLiquorState(false)}
          className="px-4 py-2 bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!state) return null;

  return (
    <>
      {activeTab === "liquor_dashboard" && (
        <LiquorDashboard
          state={state}
          onNavigate={(tab) => {
            onNavigateTab(tab);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      {activeTab === "liquor_products" && (
        <LiquorProductsView
          products={state.products}
          token={token}
          permissions={resolvedPerms.items}
          onRefresh={handleRefreshAll}
        />
      )}

      {activeTab === "liquor_suppliers" && (
        <LiquorSuppliersView
          suppliers={state.suppliers}
          purchases={state.purchases}
          token={token}
          permissions={resolvedPerms.parties}
          onRefresh={handleRefreshAll}
        />
      )}

      {(activeTab === "liquor_purchase_entry" ||
        activeTab === "liquor_purchase_bills" ||
        activeTab === "liquor_expenses_tcs") && (
        <LiquorPurchasesView
          mode={activeTab}
          products={state.products}
          suppliers={state.suppliers}
          purchases={state.purchases}
          settings={state.settings}
          token={token}
          permissions={resolvedPerms.purchases}
          onRefresh={handleRefreshAll}
          onPrint={setPrintPayload}
          onNavigate={(tab) => onNavigateTab(tab)}
        />
      )}

      {(activeTab === "liquor_stock" || activeTab === "liquor_stock_ledger") && (
        <LiquorStockLedgerView
          mode={activeTab}
          products={state.products}
          stockMovements={state.stockMovements}
          token={token}
          permissions={resolvedPerms.items}
          onRefresh={handleRefreshAll}
        />
      )}

      {(activeTab === "liquor_wholesale_parties" ||
        activeTab === "liquor_wholesale_rates" ||
        activeTab === "liquor_wholesale_sales") && (
        <LiquorWholesaleView
          mode={activeTab}
          products={state.products}
          wholesaleParties={state.wholesaleParties}
          rateCards={state.rateCards}
          rateOverrides={state.rateOverrides}
          token={token}
          partyPermissions={resolvedPerms.parties}
          salesPermissions={resolvedPerms.sales}
          ratePermissions={resolvedPerms.liquor_rate_cards}
          onRefresh={handleRefreshAll}
          onNavigate={(tab) => onNavigateTab(tab)}
          onPrint={setPrintPayload}
        />
      )}

      {(activeTab === "liquor_counter_sales" || activeTab === "liquor_sales_bills") && (
        <LiquorCounterSalesView
          mode={activeTab}
          products={state.products}
          wholesaleParties={state.wholesaleParties}
          wholesaleSales={state.wholesaleSales}
          counterSales={state.counterSales}
          returns={state.returns}
          token={token}
          permissions={resolvedPerms.sales}
          onRefresh={handleRefreshAll}
          onNavigate={(tab) => onNavigateTab(tab)}
          onPrint={setPrintPayload}
        />
      )}

      {activeTab === "liquor_daily_closing" && (
        <LiquorDailyClosingView
          state={state}
          token={token}
          closingPerms={resolvedPerms.liquor_daily_closing}
          onRefresh={handleRefreshAll}
          onPrint={setPrintPayload}
        />
      )}

      {activeTab === "liquor_reports" && (
        <LiquorReportsView
          state={state}
          token={token}
          onPrint={setPrintPayload}
        />
      )}

      {activeTab === "liquor_settings" && (
        <LiquorSettingsView
          state={state}
          token={token}
          settingsPerms={resolvedPerms.settings}
          onRefresh={handleRefreshAll}
          onOpenGeneralSettings={() => onNavigateTab("settings")}
        />
      )}

      {printPayload && (
        <LiquorPrintModal
          payload={printPayload}
          business={state.business}
          exciseLicenseNo={state.settings.exciseLicenseNo}
          onClose={() => setPrintPayload(null)}
        />
      )}
    </>
  );
}
