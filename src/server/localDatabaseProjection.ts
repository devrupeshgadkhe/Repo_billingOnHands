import type { DatabaseState } from "../types.js";
import {
  hasLocalModulePermission,
  type LocalPermissionActor,
  type LocalPermissionModule
} from "./localModulePermissions.js";

function canView(actor: LocalPermissionActor, module: LocalPermissionModule): boolean {
  return hasLocalModulePermission(actor, { module, action: "view" });
}

/**
 * Returns the least-privilege bootstrap projection for a local employee.
 * The persisted DatabaseState is never mutated. Owner/admin retain the full
 * state; employee user-directory data is available only through /api/users.
 */
export function projectLocalDatabaseStateForActor(
  state: DatabaseState,
  actor: LocalPermissionActor
): DatabaseState {
  const role = typeof actor.role === "string" ? actor.role.trim().toLowerCase() : "";
  if (role === "owner" || role === "admin") return state;

  const salesView = canView(actor, "sales");
  const purchasesView = canView(actor, "purchases");
  const itemsView = canView(actor, "items");
  const partiesView = canView(actor, "parties");
  const transactionsView = canView(actor, "transactions");
  const rateCardsView = canView(actor, "liquor_rate_cards");
  const dailyClosingView = canView(actor, "liquor_daily_closing");

  let liquorShop = state.liquorShop;
  if (liquorShop) {
    const source = liquorShop as unknown as Record<string, any>;
    const settings = source.settings && typeof source.settings === "object"
      ? { ...source.settings, exciseLicenseNo: canView(actor, "settings") ? source.settings.exciseLicenseNo : "" }
      : source.settings;
    liquorShop = {
      ...source,
      settings,
      products: itemsView
        ? (source.products || []).map((product: Record<string, any>) => purchasesView
            ? product
            : { ...product, purchasePricePerBottle: 0, landedCostPerBottle: 0 })
        : [],
      suppliers: purchasesView ? source.suppliers || [] : [],
      purchases: purchasesView ? source.purchases || [] : [],
      wholesaleParties: partiesView ? source.wholesaleParties || [] : [],
      rateCards: rateCardsView ? source.rateCards || [] : [],
      rateOverrides: rateCardsView ? source.rateOverrides || [] : [],
      wholesaleSales: salesView ? source.wholesaleSales || [] : [],
      counterSales: salesView ? source.counterSales || [] : [],
      stockMovements: purchasesView ? source.stockMovements || [] : [],
      returns: (source.returns || []).filter((entry: Record<string, unknown>) =>
        (entry.returnType === "sale_return" && salesView) ||
        (entry.returnType === "purchase_return" && purchasesView)
      ),
      payments: (source.payments || []).filter((entry: Record<string, unknown>) =>
        (entry.direction === "receive_wholesale" && salesView) ||
        (entry.direction === "pay_supplier" && purchasesView)
      ),
      dailyClosings: dailyClosingView ? source.dailyClosings || [] : [],
      auditLogs: []
    } as unknown as DatabaseState["liquorShop"];
  }

  return {
    ...state,
    items: itemsView ? state.items : [],
    parties: partiesView ? state.parties : [],
    invoices: state.invoices.filter((invoice) =>
      (invoice.type === "sale" || invoice.type === "sale_return") ? salesView : purchasesView
    ),
    godowns: canView(actor, "godowns") ? state.godowns : [],
    stockTransfers: canView(actor, "godowns") ? state.stockTransfers : [],
    offers: canView(actor, "offers") ? state.offers : [],
    challans: canView(actor, "challans") ? state.challans : [],
    quotations: canView(actor, "quotations") ? state.quotations : [],
    // User administration has its own protected, sanitized /api/users DTO.
    users: undefined,
    transactions: transactionsView ? state.transactions : [],
    tables: canView(actor, "tables") ? state.tables : [],
    kitchenConsumptions: canView(actor, "tables") ? state.kitchenConsumptions : [],
    serviceJobs: salesView ? state.serviceJobs : [],
    liquorShop
  };
}
