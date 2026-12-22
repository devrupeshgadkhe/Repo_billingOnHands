export const SHOP_CAPABILITIES = [
  "shop.profile.read",
  "shop.profile.manage",
  "staff.read",
  "staff.manage",
  "catalog.read",
  "catalog.manage",
  "party.read",
  "party.manage",
  "sales.create",
  "sales.edit_draft",
  "sales.cancel_posted",
  "purchase.create",
  "payment.receive",
  "payment.make",
  "payment.reverse",
  "stock.read",
  "stock.adjust",
  "stock.transfer",
  "reports.operational.read",
  "reports.financial.read",
  "finance.transaction.manage",
  "quotation.manage",
  "challan.manage",
  "offers.manage",
  "restaurant.order.manage",
  "restaurant.kot.manage",
  "service.job.manage",
  "liquor.purchase.manage",
  "liquor.counter_sale.create",
  "liquor.rate_card.manage",
  "liquor.day_close.finalize",
  "sync.read",
  "sync.push",
  "sync.bootstrap",
  "audit.read",
  "shop.settings.manage"
] as const;

export type ShopCapability = typeof SHOP_CAPABILITIES[number];
export type ShopRole =
  | "shop_owner"
  | "manager"
  | "cashier"
  | "stock_operator"
  | "accountant"
  | "viewer";

const ALL_CAPABILITIES = new Set<ShopCapability>(SHOP_CAPABILITIES);

const ROLE_DEFAULTS: Readonly<Record<ShopRole, ReadonlySet<ShopCapability>>> = {
  shop_owner: ALL_CAPABILITIES,
  manager: new Set([
    "shop.profile.read", "staff.read", "catalog.read", "catalog.manage",
    "party.read", "party.manage", "sales.create", "sales.edit_draft",
    "purchase.create", "payment.receive", "payment.make", "stock.read",
    "stock.adjust", "stock.transfer", "reports.operational.read", "reports.financial.read", "finance.transaction.manage", "quotation.manage", "challan.manage", "offers.manage",
    "restaurant.order.manage", "restaurant.kot.manage", "service.job.manage",
    "liquor.purchase.manage", "liquor.counter_sale.create", "liquor.rate_card.manage",
    "sync.read", "sync.push"
  ]),
  cashier: new Set([
    "shop.profile.read", "catalog.read", "party.read", "sales.create",
    "payment.receive", "stock.read", "quotation.manage", "restaurant.order.manage",
    "restaurant.kot.manage", "service.job.manage", "liquor.counter_sale.create"
  ]),
  stock_operator: new Set([
    "shop.profile.read", "catalog.read", "stock.read", "stock.adjust", "stock.transfer", "challan.manage"
  ]),
  accountant: new Set([
    "shop.profile.read", "catalog.read", "party.read", "purchase.create",
    "payment.receive", "payment.make", "stock.read",
    "reports.operational.read", "reports.financial.read", "finance.transaction.manage",
    "liquor.purchase.manage"
  ]),
  viewer: new Set([
    "shop.profile.read", "catalog.read", "party.read", "stock.read"
  ])
};

const ROLE_NAMES = new Set<ShopRole>([
  "shop_owner", "manager", "cashier", "stock_operator", "accountant", "viewer"
]);

/**
 * Only explicit boolean overrides for known capabilities are honored.
 * Approval-only and limited-scope permissions stay denied until their
 * approval/scoping workflows are implemented.
 */
export function hasShopCapability(
  roleValue: unknown,
  permissionOverrides: unknown,
  capability: ShopCapability
): boolean {
  if (typeof roleValue !== "string" || !ROLE_NAMES.has(roleValue as ShopRole)) {
    return false;
  }

  let allowed = ROLE_DEFAULTS[roleValue as ShopRole].has(capability);
  if (
    permissionOverrides === null ||
    permissionOverrides === undefined
  ) {
    return allowed;
  }

  if (
    typeof permissionOverrides !== "object" ||
    Array.isArray(permissionOverrides)
  ) {
    return false;
  }

  const overrides = permissionOverrides as Record<string, unknown>;
  for (const [key, value] of Object.entries(overrides)) {
    if (!ALL_CAPABILITIES.has(key as ShopCapability) || typeof value !== "boolean") {
      return false;
    }
  }

  if (Object.prototype.hasOwnProperty.call(overrides, capability)) {
    allowed = overrides[capability] as boolean;
  }
  return allowed;
}
