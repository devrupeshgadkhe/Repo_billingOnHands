import type { RequestHandler } from "express";

export type LocalPermissionModule =
  | "items" | "parties" | "tables" | "godowns" | "offers"
  | "quotations" | "sales" | "purchases" | "challans"
  | "transactions" | "reports" | "dashboard" | "access_control" | "settings"
  | "liquor_rate_cards" | "liquor_daily_closing";

export type LocalPermissionAction = "view" | "create" | "update" | "delete";

export interface LocalPermissionActor {
  role?: unknown;
  permissions?: Record<string, unknown> | null;
}

export interface LocalPermissionRequirement {
  module: LocalPermissionModule;
  action: LocalPermissionAction;
  ownerAdminOnly?: boolean;
}

function operationFor(method: string, path: string): LocalPermissionAction {
  if (method === "GET" || method === "HEAD") return "view";
  if (method === "DELETE") return "delete";
  if (method === "PUT" || method === "PATCH") return "update";
  if (method === "POST" && (
    /\/toggle(?:\/|$)/.test(path) ||
    /\/status(?:\/|$)/.test(path) ||
    /\/cancel(?:\/|$)/.test(path) ||
    path === "/tables/item" ||
    path === "/tables/seed"
  )) return "update";
  return "create";
}

/** Explicit API path-to-capability mapping. Unknown paths retain session-only access. */
export function resolveLocalPermissionRequirement(
  method: string,
  path: string,
  body?: unknown,
  invoiceTypeForId?: (id: string) => string | undefined
): LocalPermissionRequirement | null {
  const normalized = path.replace(/\/+$/, "") || "/";
  const upperMethod = method.toUpperCase();
  let module: LocalPermissionModule | null = null;

  if (/^\/items(?:\/|$)/.test(normalized)) module = "items";
  else if (/^\/parties(?:\/|$)/.test(normalized)) module = "parties";
  else if (/^\/(?:tables|kitchen-consumptions)(?:\/|$)/.test(normalized)) module = "tables";
  else if (/^\/(?:godowns|stock-transfers)(?:\/|$)/.test(normalized)) module = "godowns";
  else if (/^\/offers(?:\/|$)/.test(normalized)) module = "offers";
  else if (/^\/quotations(?:\/|$)/.test(normalized)) module = "quotations";
  else if (/^\/challans(?:\/|$)/.test(normalized)) module = "challans";
  else if (/^\/transactions(?:\/|$)/.test(normalized)) module = "transactions";
  else if (/^\/reports(?:\/|$)/.test(normalized)) module = "reports";
  else if (/^\/service\/jobs(?:\/|$)/.test(normalized)) module = "sales";
  else if (/^\/liquor\/rate-cards(?:\/|$)/.test(normalized)) module = "liquor_rate_cards";
  else if (/^\/liquor\/daily-closing(?:\/|$)/.test(normalized)) module = "liquor_daily_closing";
  else if (/^\/invoices(?:\/|$)/.test(normalized)) {
    const bodyType = body && typeof body === "object" ? String((body as Record<string, unknown>).type || "") : "";
    const id = normalized.match(/^\/invoices\/([^/]+)/)?.[1];
    const invoiceType = bodyType || (id ? invoiceTypeForId?.(decodeURIComponent(id)) || "" : "");
    module = invoiceType.startsWith("purchase") ? "purchases" : "sales";
  }

  const ownerAdminOnly = [
    /^\/ai\/engine-signature$/,
    /^\/ai\/quota-status$/,
    /^\/scanner\/status$/,
    /^\/munimji\/status$/,
    /^\/munimji\/test-keys$/,
    /^\/server-info$/,
    // Cloud sync can read the complete outbox/bootstrap payload or mutate
    // entitlement and remote state. Restrict every local sync control to Owner/Admin.
    /^\/cloud-sync(?:\/|$)/,
    // Developer bootstrap and credential checks must not be claimable or
    // brute-forced from an ordinary employee account.
    /^\/(?:enrollment|developer)\/(?:status|claim-admin|unlock)$/
  ].some((pattern) => pattern.test(normalized));

  if (/^\/ai\/parse-invoice$/.test(normalized) || /^\/scanner\/parse-bill$/.test(normalized)) {
    module = "purchases";
  } else if (/^\/ai\/parse-items-list$/.test(normalized)) {
    module = "items";
  }

  if (!module && !ownerAdminOnly) return null;
  return {
    module: module || "settings",
    action: operationFor(upperMethod, normalized),
    ...(ownerAdminOnly ? { ownerAdminOnly: true } : {})
  };
}

export function hasLocalModulePermission(
  actor: LocalPermissionActor | null | undefined,
  requirement: LocalPermissionRequirement
): boolean {
  if (!actor || typeof actor.role !== "string") return false;
  const role = actor.role.trim().toLowerCase();
  if (role === "owner" || role === "admin") return true;
  if (requirement.ownerAdminOnly) return false;
  const modules = actor.permissions;
  if (!modules || typeof modules !== "object") return false;
  const modulePermissions = modules[requirement.module];
  if (!modulePermissions || typeof modulePermissions !== "object") return false;
  return (modulePermissions as Record<string, unknown>)[requirement.action] === true;
}

export function createLocalModulePermissionGate(
  getInvoiceTypeForId?: (id: string) => string | undefined
): RequestHandler {
  return (req, res, next) => {
    const actor = res.locals.localSessionUser as LocalPermissionActor | undefined;
    const requirement = resolveLocalPermissionRequirement(
      req.method,
      req.path,
      req.body,
      getInvoiceTypeForId
    );
    if (!requirement || hasLocalModulePermission(actor, requirement)) return next();
    res.setHeader("Cache-Control", "no-store");
    return res.status(403).json({
      error: "Your account does not have permission to perform this action.",
      module: requirement.module,
      action: requirement.action
    });
  };
}
