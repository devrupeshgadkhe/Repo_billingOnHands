/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router, Request, Response } from "express";
import {
  DatabaseState,
  LiquorCounterSale,
  LiquorCounterSaleItem,
  LiquorPayment,
  LiquorProduct,
  LiquorPurchase,
  LiquorRateCard,
  LiquorReturn,
  LiquorReturnItem,
  LiquorShopState,
  LiquorSupplier,
  LiquorWholesaleParty,
  LiquorWholesaleSale,
  LiquorWholesaleSaleItem,
  ModulePermissions,
  UserAccount
} from "../types.js";
import {
  LIQUOR_REPORT_CATALOG,
  LiquorValidationError,
  appendAuditLog,
  assertDayNotClosed,
  buildLiquorReport,
  calculateClosingPreview,
  computePurchaseTotals,
  formatSizeLabel,
  nextDocNumber,
  normalizeLiquorShopState,
  reportToCsv,
  resolveWholesaleProductRate,
  round2,
  todayIsoDate,
  nowIso,
  uid
} from "./liquorService.js";

export interface LiquorRouterDeps {
  readDb: () => DatabaseState;
  writeDb: (db: DatabaseState) => void;
  verifySessionToken: (token: string) => { username: string } | null;
  getDefaultPermissionsFor: (role: string) => Record<string, ModulePermissions | undefined>;
}

interface AuthedActor {
  username: string;
  name: string;
  role: string;
  permissions: Record<string, ModulePermissions | undefined>;
}

function extractBearerToken(req: Request): string {
  const authHeader = String(req.headers.authorization || "").trim();
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const xToken = req.headers["x-auth-token"];
  if (typeof xToken === "string" && xToken.trim()) {
    return xToken.trim();
  }
  return "";
}

function hasModulePermission(
  actor: AuthedActor,
  moduleKey: string,
  action: keyof ModulePermissions,
  getDefaultPermissionsFor: LiquorRouterDeps["getDefaultPermissionsFor"]
): boolean {
  if (actor.username.toLowerCase() === "admin" || actor.role === "owner" || actor.role === "admin") {
    return true;
  }
  const mod = actor.permissions?.[moduleKey];
  if (mod && typeof mod === "object" && typeof mod[action] === "boolean") {
    return mod[action];
  }
  const fallback = getDefaultPermissionsFor(actor.role)?.[moduleKey];
  if (fallback && typeof fallback[action] === "boolean") {
    return fallback[action];
  }
  return false;
}

function getLiquorState(db: DatabaseState): LiquorShopState {
  if (!db.liquorShop) {
    db.liquorShop = normalizeLiquorShopState(undefined, db.business?.exciseLicenseNo || "");
  }
  return db.liquorShop;
}

function sendError(res: Response, err: unknown) {
  if (err instanceof LiquorValidationError) {
    return res.status(err.status).json({ error: err.message });
  }
  const message = err instanceof Error ? err.message : "Unexpected Liquor Shop server error.";
  return res.status(500).json({ error: message });
}

export function createLiquorRouter(deps: LiquorRouterDeps) {
  const router = Router();

  // Enforce authentication, user validity, and liquor_shop business mode on all routes
  router.use((req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authentication token required." });
    }
    const verified = deps.verifySessionToken(token);
    if (!verified) {
      return res.status(401).json({ error: "Session token is invalid or expired. Please sign in again." });
    }
    const db = deps.readDb();
    if (db.business?.businessType !== "liquor_shop") {
      return res.status(403).json({ error: "Liquor Shop endpoints are restricted to Liquor Shop business mode." });
    }
    const user: UserAccount | undefined = (db.users || []).find(
      u => u.username.toLowerCase() === verified.username.toLowerCase()
    );
    if (!user) {
      return res.status(401).json({ error: "User account no longer exists or access was revoked." });
    }
    const actor: AuthedActor = {
      username: user.username,
      name: user.name,
      role: user.role,
      permissions: (user.permissions || deps.getDefaultPermissionsFor(user.role)) as any
    };
    res.locals.liquorActor = actor;
    next();
  });

  const requirePerm = (moduleKey: string, action: keyof ModulePermissions) => {
    return (_req: Request, res: Response, next: () => void) => {
      const actor = res.locals.liquorActor as AuthedActor;
      if (!hasModulePermission(actor, moduleKey, action, deps.getDefaultPermissionsFor)) {
        return res.status(403).json({
          error: `Permission denied: requires '${moduleKey}.${action}' authority.`
        });
      }
      next();
    };
  };

  // 1. Full Liquor State & Settings
  router.get("/state", (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    res.json({
      business: db.business,
      transactions: db.transactions || [],
      ...state
    });
  });

  router.put("/settings", requirePerm("settings", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const body = req.body || {};

      if (body.taxRules !== undefined) {
        if (!Array.isArray(body.taxRules) || body.taxRules.length > 100) {
          throw new LiquorValidationError("Tax rules must be an array containing at most 100 rules.");
        }
        const seenTaxRuleIds = new Set<string>();
        state.settings.taxRules = body.taxRules.map((raw: any, index: number) => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new LiquorValidationError(`Tax rule ${index + 1} is invalid.`);
          const id = typeof raw.id === "string" ? raw.id.trim() : "";
          const name = typeof raw.name === "string" ? raw.name.trim() : "";
          if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || seenTaxRuleIds.has(id)) throw new LiquorValidationError(`Tax rule ${index + 1} has an invalid or duplicate ID.`);
          seenTaxRuleIds.add(id);
          if (!name || name.length > 100) throw new LiquorValidationError(`Tax rule ${index + 1} needs a name up to 100 characters.`);
          const kind = String(raw.kind || "");
          if (!["vat", "gst", "tcs", "excise", "other"].includes(kind)) throw new LiquorValidationError(`Tax rule '${name}' has an unsupported tax type.`);
          const ratePercent = Number(raw.ratePercent);
          if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 1000) throw new LiquorValidationError(`Tax rule '${name}' has an invalid percentage rate.`);
          const datePattern = /^\d{4}-\d{2}-\d{2}$/;
          const effectiveFrom = String(raw.effectiveFrom || "");
          const effectiveTo = raw.effectiveTo ? String(raw.effectiveTo) : undefined;
          if (!datePattern.test(effectiveFrom) || (effectiveTo && !datePattern.test(effectiveTo)) || (effectiveTo && effectiveTo < effectiveFrom)) {
            throw new LiquorValidationError(`Tax rule '${name}' has an invalid effective date range.`);
          }
          const productTypes = Array.isArray(raw.productTypes) ? raw.productTypes.filter((v: unknown): v is string => typeof v === "string").map((v: string) => v.trim()).filter(Boolean).slice(0, 30) : [];
          const appliesTo = Array.isArray(raw.appliesTo) ? raw.appliesTo.filter((v: unknown): v is "purchase" | "wholesale_sale" | "counter_sale" => ["purchase", "wholesale_sale", "counter_sale"].includes(String(v))) : [];
          return { id, name, kind, ratePercent, productTypes, appliesTo, effectiveFrom, ...(effectiveTo ? { effectiveTo } : {}), enabled: raw.enabled === true, priceInclusive: raw.priceInclusive === true, collectFromBuyer: raw.collectFromBuyer === true };
        });
      }

      if (body.taxRules !== undefined) {
        if (!Array.isArray(body.taxRules) || body.taxRules.length > 100) {
          throw new LiquorValidationError("Tax rules must be an array containing at most 100 rules.");
        }
        const ids = new Set<string>();
        const validDate = (value: unknown): value is string => {
          if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
          const parsed = new Date(value + "T00:00:00.000Z");
          return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
        };
        state.settings.taxRules = body.taxRules.map((raw: any, index: number) => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
            throw new LiquorValidationError(`Tax rule ${index + 1} is invalid.`);
          }
          const id = String(raw.id || "").trim();
          const name = String(raw.name || "").trim();
          const kind = String(raw.kind || "");
          const ratePercent = Number(raw.ratePercent);
          const allowedKinds = ["vat", "gst", "tcs", "excise", "other"];
          const allowedScopes = ["purchase", "wholesale_sale", "counter_sale"];
          const productTypes = Array.isArray(raw.productTypes) ? raw.productTypes : [];
          const appliesTo = Array.isArray(raw.appliesTo) ? raw.appliesTo : [];
          if (!id || id.length > 100 || ids.has(id)) throw new LiquorValidationError(`Tax rule ${index + 1} needs a unique ID.`);
          if (!name || name.length > 100) throw new LiquorValidationError(`Tax rule ${index + 1} needs a name up to 100 characters.`);
          if (!allowedKinds.includes(kind)) throw new LiquorValidationError(`Tax rule ${index + 1} has an unsupported tax type.`);
          if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 1000) throw new LiquorValidationError(`Tax rule ${index + 1} has an invalid rate (0–1000%).`);
          if (productTypes.length > 30 || productTypes.some((v: unknown) => typeof v !== "string" || v.length > 60)) throw new LiquorValidationError(`Tax rule ${index + 1} has invalid product types.`);
          if (appliesTo.length > allowedScopes.length || appliesTo.some((v: unknown) => !allowedScopes.includes(String(v)))) throw new LiquorValidationError(`Tax rule ${index + 1} has invalid transaction scopes.`);
          if (!validDate(raw.effectiveFrom)) throw new LiquorValidationError(`Tax rule ${index + 1} needs a valid Effective From date.`);
          if (raw.effectiveTo !== undefined && raw.effectiveTo !== "" && (!validDate(raw.effectiveTo) || raw.effectiveTo < raw.effectiveFrom)) throw new LiquorValidationError(`Tax rule ${index + 1} has an invalid Effective To date.`);
          ids.add(id);
          return {
            id, name, kind, ratePercent,
            productTypes: productTypes.map((v: string) => v.trim()).filter(Boolean),
            appliesTo: [...new Set(appliesTo)] as LiquorSettings["taxRules"][number]["appliesTo"],
            effectiveFrom: raw.effectiveFrom,
            ...(raw.effectiveTo ? { effectiveTo: raw.effectiveTo } : {}),
            enabled: raw.enabled === true,
            priceInclusive: raw.priceInclusive === true,
            collectFromBuyer: raw.collectFromBuyer === true
          };
        });
      }

      if (body.defaultClosingTime !== undefined) {
        const t = String(body.defaultClosingTime).trim();
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) {
          throw new LiquorValidationError("Closing cutoff time must use 24-hour HH:mm format (e.g. 22:00).");
        }
        state.settings.defaultClosingTime = t;
      }
      if (body.expenseAllocationBasis !== undefined) {
        if (!["quantity", "value", "equal"].includes(body.expenseAllocationBasis)) {
          throw new LiquorValidationError("Allocation basis must be quantity, value, or equal.");
        }
        state.settings.expenseAllocationBasis = body.expenseAllocationBasis;
      }
      if (body.exciseLicenseNo !== undefined) {
        state.settings.exciseLicenseNo = String(body.exciseLicenseNo).trim();
        db.business.exciseLicenseNo = state.settings.exciseLicenseNo;
      }
      if (body.tcsIncludedInLandedCost !== undefined) {
        state.settings.tcsIncludedInLandedCost = Boolean(body.tcsIncludedInLandedCost);
      }
      if (body.allowNegativeCounterStock !== undefined) {
        state.settings.allowNegativeCounterStock = Boolean(body.allowNegativeCounterStock);
      }
      if (body.allowNegativeWholesaleStock !== undefined) {
        state.settings.allowNegativeWholesaleStock = Boolean(body.allowNegativeWholesaleStock);
      }
      if (body.defaultPurchaseUnit !== undefined) {
        state.settings.defaultPurchaseUnit = body.defaultPurchaseUnit === "bottle" ? "bottle" : "case";
      }
      if (body.defaultSalesUnit !== undefined) {
        state.settings.defaultSalesUnit = body.defaultSalesUnit === "case" ? "case" : "bottle";
      }
      if (body.requireReasonForRateOverride !== undefined) {
        state.settings.requireReasonForRateOverride = Boolean(body.requireReasonForRateOverride);
      }
      if (body.requireReasonForClosingReopen !== undefined) {
        state.settings.requireReasonForClosingReopen = Boolean(body.requireReasonForClosingReopen);
      }

      appendAuditLog(state, {
        action: "SETTINGS_UPDATED",
        entityType: "settings",
        entityId: "liquor_settings",
        summary: "Updated Liquor Shop operational settings",
        details: { settings: state.settings },
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ settings: state.settings });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 2. Products / Brand Master
  router.get("/products", requirePerm("items", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const search = String(req.query.q || "").trim().toLowerCase();
    const category = String(req.query.category || "").trim().toLowerCase();
    const activeOnly = req.query.activeOnly === "true";

    const items = state.products.filter(p => {
      if (activeOnly && !p.isActive) return false;
      if (category && p.category.toLowerCase() !== category) return false;
      if (search) {
        const hay = `${p.brandName} ${p.productName} ${p.sizeLabel} ${p.bottleBarcode || ""} ${p.caseBarcode || ""} ${p.category}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    res.json({ products: items });
  });

  router.post("/products", requirePerm("items", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const brandName = String(b.brandName || "").trim();
      const productName = String(b.productName || "").trim();
      const category = String(b.category || "").trim() || "Whisky";
      const productType = String(b.productType || "").trim() || "IMFL";
      const sizeMl = Math.round(Number(b.sizeMl) || 0);
      const bottlesPerCase = Math.round(Number(b.bottlesPerCase) || 0);

      if (!brandName) throw new LiquorValidationError("Brand Name is required.");
      if (!productName) throw new LiquorValidationError("Product Name is required.");
      if (sizeMl <= 0) throw new LiquorValidationError("Size / Volume (ml) must be a positive integer.");
      if (bottlesPerCase < 1) throw new LiquorValidationError("Units per Case must be at least 1 bottle.");

      const dupVariant = state.products.find(
        p =>
          p.brandName.toLowerCase() === brandName.toLowerCase() &&
          p.productName.toLowerCase() === productName.toLowerCase() &&
          p.sizeMl === sizeMl
      );
      if (dupVariant) {
        throw new LiquorValidationError(
          `Product variant '${brandName} ${productName} (${sizeMl} ml)' already exists.`,
          409
        );
      }

      const bottleBarcode = String(b.bottleBarcode || "").trim();
      const caseBarcode = String(b.caseBarcode || "").trim();
      if (bottleBarcode && caseBarcode && bottleBarcode === caseBarcode) {
        throw new LiquorValidationError("Bottle barcode and Case barcode cannot be identical.");
      }
      if (bottleBarcode) {
        const dupCode = state.products.find(p => p.bottleBarcode === bottleBarcode || p.caseBarcode === bottleBarcode);
        if (dupCode) throw new LiquorValidationError(`Barcode '${bottleBarcode}' is already assigned to another SKU.`, 409);
      }
      if (caseBarcode) {
        const dupCode = state.products.find(p => p.bottleBarcode === caseBarcode || p.caseBarcode === caseBarcode);
        if (dupCode) throw new LiquorValidationError(`Case barcode '${caseBarcode}' is already assigned to another SKU.`, 409);
      }

      const openingStockBottles = Math.max(0, Math.round(Number(b.openingStockBottles) || 0));
      const purchasePricePerBottle = round2(Math.max(0, Number(b.purchasePricePerBottle) || 0));
      const landedCostPerBottle = round2(Math.max(0, Number(b.landedCostPerBottle ?? purchasePricePerBottle) || 0));
      const mrp = round2(Math.max(0, Number(b.mrp) || 0));
      const wholesaleRatePerBottle = round2(Math.max(0, Number(b.wholesaleRatePerBottle) || 0));
      const wholesaleRatePerCase = round2(
        b.wholesaleRatePerCase !== undefined && Number(b.wholesaleRatePerCase) > 0
          ? Number(b.wholesaleRatePerCase)
          : wholesaleRatePerBottle * bottlesPerCase
      );
      const counterRatePerBottle = round2(Math.max(0, Number(b.counterRatePerBottle) || mrp));
      const now = nowIso();

      const product: LiquorProduct = {
        id: uid("lq_prod"),
        brandName,
        productName,
        category,
        productType,
        sizeMl,
        sizeLabel: formatSizeLabel(sizeMl),
        bottlesPerCase,
        purchaseUnit: b.purchaseUnit === "bottle" ? "bottle" : "case",
        salesUnit: b.salesUnit === "case" ? "case" : "bottle",
        bottleBarcode,
        caseBarcode,
        openingStockBottles,
        stockBottles: openingStockBottles,
        minStockAlertBottles: Math.max(0, Math.round(Number(b.minStockAlertBottles) || 0)),
        purchasePricePerBottle,
        landedCostPerBottle,
        mrp,
        wholesaleRatePerBottle,
        wholesaleRatePerCase,
        counterRatePerBottle,
        hsnCode: String(b.hsnCode || "2208").trim(),
        gstRate: Math.max(0, Number(b.gstRate) || 0),
        isActive: b.isActive !== false,
        hasTransactions: false,
        createdAt: now,
        updatedAt: now
      };

      state.products.push(product);
      if (openingStockBottles > 0) {
        state.stockMovements.push({
          id: uid("lq_mov"),
          movementDate: todayIsoDate(),
          productId: product.id,
          brandName: product.brandName,
          productName: product.productName,
          sizeMl: product.sizeMl,
          bottlesPerCase: product.bottlesPerCase,
          movementType: "opening",
          quantityDeltaBottles: openingStockBottles,
          balanceAfterBottles: openingStockBottles,
          unitCostPerBottle: product.landedCostPerBottle,
          referenceType: "opening_stock",
          referenceId: product.id,
          referenceNumber: "OPENING",
          partyName: "Opening Inventory",
          reason: "Opening stock on SKU creation",
          createdBy: actor.username,
          createdAt: now
        });
      }

      appendAuditLog(state, {
        action: "PRODUCT_CREATED",
        entityType: "product",
        entityId: product.id,
        referenceNumber: `${product.brandName} ${product.productName} ${product.sizeLabel}`,
        summary: `Created SKU ${product.brandName} ${product.productName} (${product.sizeLabel}, ${product.bottlesPerCase}/case)`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ product });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.put("/products/:id", requirePerm("items", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const idx = state.products.findIndex(p => p.id === req.params.id);
      if (idx === -1) throw new LiquorValidationError("Product SKU not found.", 404);
      const existing = state.products[idx];
      const b = req.body || {};

      const brandName = String(b.brandName ?? existing.brandName).trim();
      const productName = String(b.productName ?? existing.productName).trim();
      const sizeMl = Math.round(Number(b.sizeMl ?? existing.sizeMl) || 0);
      const bottlesPerCase = Math.round(Number(b.bottlesPerCase ?? existing.bottlesPerCase) || 0);

      if (!brandName || !productName || sizeMl <= 0 || bottlesPerCase < 1) {
        throw new LiquorValidationError("Brand Name, Product Name, valid sizeMl, and bottlesPerCase (>= 1) are required.");
      }

      const hasTx =
        Boolean(existing.hasTransactions) ||
        state.stockMovements.some(m => m.productId === existing.id && m.movementType !== "opening");
      if (hasTx && bottlesPerCase !== existing.bottlesPerCase) {
        throw new LiquorValidationError(
          "Units per Case cannot be modified after purchases or sales exist for this SKU. Create a new variant instead.",
          409
        );
      }

      const dupVariant = state.products.find(
        p =>
          p.id !== existing.id &&
          p.brandName.toLowerCase() === brandName.toLowerCase() &&
          p.productName.toLowerCase() === productName.toLowerCase() &&
          p.sizeMl === sizeMl
      );
      if (dupVariant) {
        throw new LiquorValidationError(
          `Another SKU already exists for '${brandName} ${productName} (${sizeMl} ml)'.`,
          409
        );
      }

      const bottleBarcode = b.bottleBarcode !== undefined ? String(b.bottleBarcode).trim() : (existing.bottleBarcode || "");
      const caseBarcode = b.caseBarcode !== undefined ? String(b.caseBarcode).trim() : (existing.caseBarcode || "");
      if (bottleBarcode && caseBarcode && bottleBarcode === caseBarcode) {
        throw new LiquorValidationError("Bottle barcode and Case barcode cannot be the same.");
      }
      if (bottleBarcode) {
        const dup = state.products.find(p => p.id !== existing.id && (p.bottleBarcode === bottleBarcode || p.caseBarcode === bottleBarcode));
        if (dup) throw new LiquorValidationError(`Barcode '${bottleBarcode}' is already used by another SKU.`, 409);
      }
      if (caseBarcode) {
        const dup = state.products.find(p => p.id !== existing.id && (p.bottleBarcode === caseBarcode || p.caseBarcode === caseBarcode));
        if (dup) throw new LiquorValidationError(`Case barcode '${caseBarcode}' is already used by another SKU.`, 409);
      }

      const wholesaleRatePerBottle = round2(Math.max(0, Number(b.wholesaleRatePerBottle ?? existing.wholesaleRatePerBottle) || 0));
      const updated: LiquorProduct = {
        ...existing,
        brandName,
        productName,
        category: String(b.category ?? existing.category).trim(),
        productType: String(b.productType ?? existing.productType).trim(),
        sizeMl,
        sizeLabel: formatSizeLabel(sizeMl),
        bottlesPerCase,
        purchaseUnit: b.purchaseUnit ? (b.purchaseUnit === "bottle" ? "bottle" : "case") : existing.purchaseUnit,
        salesUnit: b.salesUnit ? (b.salesUnit === "case" ? "case" : "bottle") : existing.salesUnit,
        bottleBarcode,
        caseBarcode,
        minStockAlertBottles: Math.max(0, Math.round(Number(b.minStockAlertBottles ?? existing.minStockAlertBottles) || 0)),
        purchasePricePerBottle: round2(Math.max(0, Number(b.purchasePricePerBottle ?? existing.purchasePricePerBottle) || 0)),
        landedCostPerBottle: round2(Math.max(0, Number(b.landedCostPerBottle ?? existing.landedCostPerBottle) || 0)),
        mrp: round2(Math.max(0, Number(b.mrp ?? existing.mrp) || 0)),
        wholesaleRatePerBottle,
        wholesaleRatePerCase: round2(
          b.wholesaleRatePerCase !== undefined
            ? Math.max(0, Number(b.wholesaleRatePerCase) || 0)
            : wholesaleRatePerBottle * bottlesPerCase
        ),
        counterRatePerBottle: round2(Math.max(0, Number(b.counterRatePerBottle ?? existing.counterRatePerBottle) || 0)),
        hsnCode: String(b.hsnCode ?? existing.hsnCode ?? "2208").trim(),
        gstRate: Math.max(0, Number(b.gstRate ?? existing.gstRate) || 0),
        isActive: b.isActive !== undefined ? Boolean(b.isActive) : existing.isActive,
        updatedAt: nowIso()
      };

      state.products[idx] = updated;
      appendAuditLog(state, {
        action: "PRODUCT_UPDATED",
        entityType: "product",
        entityId: updated.id,
        referenceNumber: `${updated.brandName} ${updated.productName} ${updated.sizeLabel}`,
        summary: `Updated SKU ${updated.brandName} ${updated.productName} (${updated.sizeLabel})`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ product: updated });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.patch("/products/:id/status", requirePerm("items", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const prod = state.products.find(p => p.id === req.params.id);
      if (!prod) throw new LiquorValidationError("Product SKU not found.", 404);
      prod.isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !prod.isActive;
      prod.updatedAt = nowIso();
      appendAuditLog(state, {
        action: prod.isActive ? "PRODUCT_ACTIVATED" : "PRODUCT_DEACTIVATED",
        entityType: "product",
        entityId: prod.id,
        referenceNumber: `${prod.brandName} ${prod.productName} ${prod.sizeLabel}`,
        summary: `${prod.isActive ? "Activated" : "Deactivated"} SKU ${prod.brandName} ${prod.productName} (${prod.sizeLabel})`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ product: prod });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 3. Suppliers
  router.get("/suppliers", requirePerm("parties", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    res.json({ suppliers: state.suppliers });
  });

  router.post("/suppliers", requirePerm("parties", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};
      const name = String(b.name || "").trim();
      if (!name) throw new LiquorValidationError("Supplier Name is required.");

      const openingBalance = round2(Number(b.openingBalance) || 0);
      const now = nowIso();
      const supplier: LiquorSupplier = {
        id: uid("lq_sup"),
        supplierCode: String(b.supplierCode || nextDocNumber("SUP", state.suppliers.map(s => s.supplierCode))).trim(),
        name,
        contactPerson: String(b.contactPerson || "").trim(),
        mobile: String(b.mobile || "").trim(),
        address: String(b.address || "").trim(),
        state: String(b.state || db.business.state || "Maharashtra").trim(),
        gstin: String(b.gstin || "").trim().toUpperCase(),
        openingBalance,
        currentBalance: openingBalance,
        paymentTerms: String(b.paymentTerms || "").trim(),
        notes: String(b.notes || "").trim(),
        isActive: b.isActive !== false,
        createdAt: now,
        updatedAt: now
      };
      state.suppliers.push(supplier);
      appendAuditLog(state, {
        action: "SUPPLIER_CREATED",
        entityType: "supplier",
        entityId: supplier.id,
        referenceNumber: supplier.supplierCode,
        summary: `Added supplier ${supplier.name}`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ supplier });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.put("/suppliers/:id", requirePerm("parties", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const idx = state.suppliers.findIndex(s => s.id === req.params.id);
      if (idx === -1) throw new LiquorValidationError("Supplier not found.", 404);
      const existing = state.suppliers[idx];
      const b = req.body || {};
      const name = String(b.name ?? existing.name).trim();
      if (!name) throw new LiquorValidationError("Supplier Name is required.");

      const updated: LiquorSupplier = {
        ...existing,
        supplierCode: String(b.supplierCode ?? existing.supplierCode).trim(),
        name,
        contactPerson: String(b.contactPerson ?? existing.contactPerson).trim(),
        mobile: String(b.mobile ?? existing.mobile).trim(),
        address: String(b.address ?? existing.address).trim(),
        state: String(b.state ?? existing.state).trim(),
        gstin: String(b.gstin ?? existing.gstin).trim().toUpperCase(),
        paymentTerms: String(b.paymentTerms ?? existing.paymentTerms).trim(),
        notes: String(b.notes ?? existing.notes).trim(),
        isActive: b.isActive !== undefined ? Boolean(b.isActive) : existing.isActive,
        updatedAt: nowIso()
      };
      state.suppliers[idx] = updated;
      deps.writeDb(db);
      res.json({ supplier: updated });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get("/suppliers/:id/ledger", requirePerm("parties", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const supplier = state.suppliers.find(s => s.id === req.params.id);
      if (!supplier) throw new LiquorValidationError("Supplier not found.", 404);
      const purchases = state.purchases.filter(p => p.supplierId === supplier.id);
      const payments = state.payments.filter(p => p.partyId === supplier.id && p.direction === "pay_supplier");
      const returns = state.returns.filter(r => r.partyId === supplier.id && r.returnType === "purchase_return");
      res.json({ supplier, purchases, payments, returns });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 4. Purchase Management
  router.get("/purchases", requirePerm("purchases", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const search = String(req.query.q || "").trim().toLowerCase();
    const supplierId = String(req.query.supplierId || "").trim();
    const status = String(req.query.paymentStatus || "").trim().toLowerCase();
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");

    const filtered = state.purchases
      .filter(p => {
        if (supplierId && p.supplierId !== supplierId) return false;
        if (status && p.paymentStatus !== status) return false;
        if (from && p.purchaseDate < from) return false;
        if (to && p.purchaseDate > to) return false;
        if (search) {
          const hay = `${p.purchaseNumber} ${p.supplierInvoiceNo} ${p.supplierName} ${p.notes}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt));

    res.json({ purchases: filtered });
  });

  router.get("/purchases/export", requirePerm("purchases", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const search = String(req.query.q || "").trim().toLowerCase();
    const supplierId = String(req.query.supplierId || "").trim();
    const status = String(req.query.paymentStatus || "").trim().toLowerCase();
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");

    const filtered = state.purchases
      .filter(p => {
        if (supplierId && p.supplierId !== supplierId) return false;
        if (status && p.paymentStatus !== status) return false;
        if (from && p.purchaseDate < from) return false;
        if (to && p.purchaseDate > to) return false;
        if (search) {
          const hay = `${p.purchaseNumber} ${p.supplierInvoiceNo} ${p.supplierName} ${p.notes}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt));

    const headers = [
      "Purchase Bill No",
      "Supplier Invoice No",
      "Supplier Invoice Date",
      "Purchase Date",
      "Supplier Name",
      "Total Bottles",
      "Basic Purchase Amount",
      "Discount",
      "Tax Amount",
      "TCS Amount",
      "Freight",
      "Hamali",
      "Other & Additional Expenses",
      "Final Purchase Amount",
      "Paid Amount",
      "Outstanding Amount",
      "Payment Status",
      "Status",
      "Created By"
    ];
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      headers.join(","),
      ...filtered.map(p =>
        [
          p.purchaseNumber,
          p.supplierInvoiceNo,
          p.supplierInvoiceDate,
          p.purchaseDate,
          p.supplierName,
          p.totalBottles,
          p.basicAmount.toFixed(2),
          p.discountTotal.toFixed(2),
          p.taxTotal.toFixed(2),
          p.tcsAmount.toFixed(2),
          p.freightAmount.toFixed(2),
          p.hamaliAmount.toFixed(2),
          round2(p.otherExpenses + p.additionalCharges).toFixed(2),
          p.totalPurchaseAmount.toFixed(2),
          p.paidAmount.toFixed(2),
          p.outstandingAmount.toFixed(2),
          p.paymentStatus,
          p.status,
          p.createdBy
        ]
          .map(esc)
          .join(",")
      )
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="liquor_purchases_${todayIsoDate()}.csv"`);
    res.send(lines.join("\n"));
  });

  router.get("/purchases/:id", requirePerm("purchases", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const purchase = state.purchases.find(p => p.id === req.params.id);
      if (!purchase) throw new LiquorValidationError("Purchase bill not found.", 404);
      const stockMovements = state.stockMovements.filter(m => m.referenceId === purchase.id);
      const auditLogs = state.auditLogs.filter(a => a.entityId === purchase.id);
      res.json({ purchase, stockMovements, auditLogs });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/purchases", requirePerm("purchases", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const supplierId = String(b.supplierId || "").trim();
      const supplier = state.suppliers.find(s => s.id === supplierId);
      if (!supplier) throw new LiquorValidationError("Valid supplier is required.");

      const supplierInvoiceNo = String(b.supplierInvoiceNo || "").trim();
      if (!supplierInvoiceNo) throw new LiquorValidationError("Supplier Invoice Number is required.");

      const purchaseDate = String(b.purchaseDate || todayIsoDate()).trim();
      const supplierInvoiceDate = String(b.supplierInvoiceDate || purchaseDate).trim();
      assertDayNotClosed(state, purchaseDate);

      const dupInvoice = state.purchases.find(
        p =>
          p.status === "posted" &&
          p.supplierId === supplier.id &&
          p.supplierInvoiceNo.trim().toLowerCase() === supplierInvoiceNo.toLowerCase()
      );
      if (dupInvoice) {
        throw new LiquorValidationError(
          `Duplicate supplier invoice '${supplierInvoiceNo}' already exists for ${supplier.name} (${dupInvoice.purchaseNumber}).`,
          409
        );
      }

      const computed = computePurchaseTotals(state, b.items, {
        tcsAmount: b.tcsAmount,
        freightAmount: b.freightAmount,
        hamaliAmount: b.hamaliAmount,
        otherExpenses: b.otherExpenses,
        additionalCharges: b.additionalCharges,
        allocationBasis: b.allocationBasis,
        tcsIncludedInLandedCost: b.tcsIncludedInLandedCost
      });

      const paymentMode = ["cash", "upi", "bank", "card", "credit"].includes(String(b.paymentMode))
        ? (b.paymentMode as LiquorPurchase["paymentMode"])
        : "credit";
      let paidAmount = round2(Math.max(0, Number(b.paidAmount) || 0));
      if (b.paymentStatus === "paid" && paidAmount === 0) {
        paidAmount = computed.totalPurchaseAmount;
      }
      if (paidAmount > computed.totalPurchaseAmount) {
        throw new LiquorValidationError("Paid amount cannot exceed Total Purchase Amount.");
      }
      const outstandingAmount = round2(computed.totalPurchaseAmount - paidAmount);
      const paymentStatus: LiquorPurchase["paymentStatus"] =
        outstandingAmount <= 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid";

      const purchaseNumber = nextDocNumber(
        "LPUR",
        state.purchases.map(p => p.purchaseNumber)
      );
      const purchaseId = uid("lq_pur");
      const now = nowIso();

      const purchase: LiquorPurchase = {
        id: purchaseId,
        purchaseNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierInvoiceNo,
        supplierInvoiceDate,
        purchaseDate,
        ...computed,
        paymentStatus,
        paymentMode,
        paidAmount,
        outstandingAmount,
        notes: String(b.notes || "").trim(),
        attachmentName: b.attachmentName ? String(b.attachmentName).trim() : undefined,
        attachmentDataUrl: b.attachmentDataUrl ? String(b.attachmentDataUrl) : undefined,
        status: "posted",
        createdBy: actor.username,
        createdAt: now
      };

      // Post inventory increase & update weighted-average landed cost
      for (const line of purchase.items) {
        const prod = state.products.find(p => p.id === line.productId)!;
        const prevStock = Math.max(0, prod.stockBottles);
        const prevCost = prod.landedCostPerBottle || prod.purchasePricePerBottle || 0;
        const nextStock = prod.stockBottles + line.totalBottles;
        const nextAvgCost =
          prevStock <= 0
            ? line.landedCostPerBottle
            : round2((prevStock * prevCost + line.landedCostTotal) / (prevStock + line.totalBottles));

        prod.stockBottles = nextStock;
        prod.purchasePricePerBottle = line.effectiveBottleRate;
        prod.landedCostPerBottle = nextAvgCost;
        prod.hasTransactions = true;
        prod.updatedAt = now;

        state.stockMovements.push({
          id: uid("lq_mov"),
          movementDate: purchase.purchaseDate,
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          bottlesPerCase: prod.bottlesPerCase,
          movementType: "purchase",
          quantityDeltaBottles: line.totalBottles,
          balanceAfterBottles: nextStock,
          unitCostPerBottle: line.landedCostPerBottle,
          referenceType: "purchase",
          referenceId: purchase.id,
          referenceNumber: purchase.purchaseNumber,
          partyName: supplier.name,
          reason: `Purchase Bill ${purchase.supplierInvoiceNo}`,
          createdBy: actor.username,
          createdAt: now
        });
      }

      supplier.currentBalance = round2(supplier.currentBalance + purchase.outstandingAmount);
      supplier.updatedAt = now;

      state.purchases.push(purchase);
      appendAuditLog(state, {
        action: "PURCHASE_POSTED",
        entityType: "purchase",
        entityId: purchase.id,
        referenceNumber: purchase.purchaseNumber,
        summary: `Posted Purchase ${purchase.purchaseNumber} (Supplier Inv: ${purchase.supplierInvoiceNo}) for ₹${purchase.totalPurchaseAmount.toFixed(2)}, ${purchase.totalBottles} Btl`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });

      deps.writeDb(db);
      res.status(201).json({ purchase });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.put("/purchases/:id", requirePerm("purchases", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const idx = state.purchases.findIndex(p => p.id === req.params.id);
      if (idx === -1) throw new LiquorValidationError("Purchase bill not found.", 404);

      const oldPurchase = state.purchases[idx];
      if (oldPurchase.status === "cancelled") {
        throw new LiquorValidationError("Cancelled purchase bills cannot be edited.", 409);
      }

      const b = req.body || {};
      const newPurchaseDate = String(b.purchaseDate || oldPurchase.purchaseDate).trim();
      assertDayNotClosed(state, oldPurchase.purchaseDate);
      assertDayNotClosed(state, newPurchaseDate);

      const supplierId = String(b.supplierId || oldPurchase.supplierId).trim();
      const supplier = state.suppliers.find(s => s.id === supplierId);
      if (!supplier) throw new LiquorValidationError("Valid supplier is required.");

      const supplierInvoiceNo = String(b.supplierInvoiceNo ?? oldPurchase.supplierInvoiceNo).trim();
      if (!supplierInvoiceNo) throw new LiquorValidationError("Supplier Invoice Number is required.");

      const dupInvoice = state.purchases.find(
        p =>
          p.id !== oldPurchase.id &&
          p.status === "posted" &&
          p.supplierId === supplier.id &&
          p.supplierInvoiceNo.trim().toLowerCase() === supplierInvoiceNo.toLowerCase()
      );
      if (dupInvoice) {
        throw new LiquorValidationError(
          `Duplicate supplier invoice '${supplierInvoiceNo}' already exists for ${supplier.name}.`,
          409
        );
      }

      // Verify reversing old purchase quantities will not drive stock negative
      for (const oldLine of oldPurchase.items) {
        const prod = state.products.find(p => p.id === oldLine.productId);
        if (!prod) continue;
        if (prod.stockBottles - oldLine.totalBottles < 0) {
          throw new LiquorValidationError(
            `Cannot edit purchase: ${prod.brandName} ${prod.productName} (${prod.sizeLabel}) already has partial stock sold.`,
            409
          );
        }
      }

      const computed = computePurchaseTotals(state, b.items, {
        tcsAmount: b.tcsAmount ?? oldPurchase.tcsAmount,
        freightAmount: b.freightAmount ?? oldPurchase.freightAmount,
        hamaliAmount: b.hamaliAmount ?? oldPurchase.hamaliAmount,
        otherExpenses: b.otherExpenses ?? oldPurchase.otherExpenses,
        additionalCharges: b.additionalCharges ?? oldPurchase.additionalCharges,
        allocationBasis: b.allocationBasis ?? oldPurchase.allocationBasis,
        tcsIncludedInLandedCost: b.tcsIncludedInLandedCost ?? oldPurchase.tcsIncludedInLandedCost
      });

      const paidAmount = round2(Math.max(0, Number(b.paidAmount ?? oldPurchase.paidAmount) || 0));
      if (paidAmount > computed.totalPurchaseAmount) {
        throw new LiquorValidationError("Paid amount cannot exceed Total Purchase Amount.");
      }
      const outstandingAmount = round2(computed.totalPurchaseAmount - paidAmount);
      const paymentStatus: LiquorPurchase["paymentStatus"] =
        outstandingAmount <= 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid";
      const paymentMode = ["cash", "upi", "bank", "card", "credit"].includes(String(b.paymentMode))
        ? (b.paymentMode as LiquorPurchase["paymentMode"])
        : oldPurchase.paymentMode;

      const now = nowIso();
      // 1. Reverse old stock & supplier balance
      const oldSupplier = state.suppliers.find(s => s.id === oldPurchase.supplierId);
      if (oldSupplier) {
        oldSupplier.currentBalance = round2(oldSupplier.currentBalance - oldPurchase.outstandingAmount);
      }
      for (const oldLine of oldPurchase.items) {
        const prod = state.products.find(p => p.id === oldLine.productId);
        if (prod) {
          prod.stockBottles -= oldLine.totalBottles;
          state.stockMovements.push({
            id: uid("lq_mov"),
            movementDate: oldPurchase.purchaseDate,
            productId: prod.id,
            brandName: prod.brandName,
            productName: prod.productName,
            sizeMl: prod.sizeMl,
            bottlesPerCase: prod.bottlesPerCase,
            movementType: "purchase_edit",
            quantityDeltaBottles: -oldLine.totalBottles,
            balanceAfterBottles: prod.stockBottles,
            unitCostPerBottle: oldLine.landedCostPerBottle,
            referenceType: "purchase_edit_reverse",
            referenceId: oldPurchase.id,
            referenceNumber: oldPurchase.purchaseNumber,
            partyName: oldPurchase.supplierName,
            reason: "Reversed previous line on purchase edit",
            createdBy: actor.username,
            createdAt: now
          });
        }
      }

      // 2. Apply updated purchase
      const updatedPurchase: LiquorPurchase = {
        ...oldPurchase,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierInvoiceNo,
        supplierInvoiceDate: String(b.supplierInvoiceDate || oldPurchase.supplierInvoiceDate).trim(),
        purchaseDate: newPurchaseDate,
        ...computed,
        paymentStatus,
        paymentMode,
        paidAmount,
        outstandingAmount,
        notes: String(b.notes ?? oldPurchase.notes).trim(),
        attachmentName: b.attachmentName !== undefined ? b.attachmentName : oldPurchase.attachmentName,
        attachmentDataUrl: b.attachmentDataUrl !== undefined ? b.attachmentDataUrl : oldPurchase.attachmentDataUrl,
        updatedBy: actor.username,
        updatedAt: now
      };

      for (const line of updatedPurchase.items) {
        const prod = state.products.find(p => p.id === line.productId)!;
        const prevStock = Math.max(0, prod.stockBottles);
        const prevCost = prod.landedCostPerBottle || prod.purchasePricePerBottle || 0;
        const nextStock = prod.stockBottles + line.totalBottles;
        const nextAvgCost =
          prevStock <= 0
            ? line.landedCostPerBottle
            : round2((prevStock * prevCost + line.landedCostTotal) / (prevStock + line.totalBottles));
        prod.stockBottles = nextStock;
        prod.purchasePricePerBottle = line.effectiveBottleRate;
        prod.landedCostPerBottle = nextAvgCost;
        prod.hasTransactions = true;
        prod.updatedAt = now;

        state.stockMovements.push({
          id: uid("lq_mov"),
          movementDate: updatedPurchase.purchaseDate,
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          bottlesPerCase: prod.bottlesPerCase,
          movementType: "purchase_edit",
          quantityDeltaBottles: line.totalBottles,
          balanceAfterBottles: nextStock,
          unitCostPerBottle: line.landedCostPerBottle,
          referenceType: "purchase_edit_apply",
          referenceId: updatedPurchase.id,
          referenceNumber: updatedPurchase.purchaseNumber,
          partyName: supplier.name,
          reason: "Applied updated line on purchase edit",
          createdBy: actor.username,
          createdAt: now
        });
      }
      supplier.currentBalance = round2(supplier.currentBalance + updatedPurchase.outstandingAmount);
      supplier.updatedAt = now;
      state.purchases[idx] = updatedPurchase;

      appendAuditLog(state, {
        action: "PURCHASE_EDITED",
        entityType: "purchase",
        entityId: updatedPurchase.id,
        referenceNumber: updatedPurchase.purchaseNumber,
        summary: `Edited Purchase ${updatedPurchase.purchaseNumber}: ₹${oldPurchase.totalPurchaseAmount.toFixed(2)} -> ₹${updatedPurchase.totalPurchaseAmount.toFixed(2)}`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ purchase: updatedPurchase });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/purchases/:id/cancel", requirePerm("purchases", "delete"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const purchase = state.purchases.find(p => p.id === req.params.id);
      if (!purchase) throw new LiquorValidationError("Purchase bill not found.", 404);
      if (purchase.status === "cancelled") {
        throw new LiquorValidationError("Purchase bill is already cancelled.", 409);
      }
      assertDayNotClosed(state, purchase.purchaseDate);

      const reason = String(req.body?.reason || "").trim();
      if (reason.length < 3) {
        throw new LiquorValidationError("Cancellation reason (at least 3 characters) is required.");
      }

      for (const line of purchase.items) {
        const prod = state.products.find(p => p.id === line.productId);
        if (prod && prod.stockBottles - line.totalBottles < 0) {
          throw new LiquorValidationError(
            `Cannot cancel purchase: ${prod.brandName} ${prod.productName} (${prod.sizeLabel}) stock would go negative (${prod.stockBottles - line.totalBottles} Btl).`,
            409
          );
        }
      }

      const now = nowIso();
      for (const line of purchase.items) {
        const prod = state.products.find(p => p.id === line.productId);
        if (prod) {
          prod.stockBottles -= line.totalBottles;
          prod.updatedAt = now;
          state.stockMovements.push({
            id: uid("lq_mov"),
            movementDate: purchase.purchaseDate,
            productId: prod.id,
            brandName: prod.brandName,
            productName: prod.productName,
            sizeMl: prod.sizeMl,
            bottlesPerCase: prod.bottlesPerCase,
            movementType: "purchase_cancel",
            quantityDeltaBottles: -line.totalBottles,
            balanceAfterBottles: prod.stockBottles,
            unitCostPerBottle: line.landedCostPerBottle,
            referenceType: "purchase_cancel",
            referenceId: purchase.id,
            referenceNumber: purchase.purchaseNumber,
            partyName: purchase.supplierName,
            reason,
            createdBy: actor.username,
            createdAt: now
          });
        }
      }

      const supplier = state.suppliers.find(s => s.id === purchase.supplierId);
      if (supplier) {
        supplier.currentBalance = round2(supplier.currentBalance - purchase.outstandingAmount);
        supplier.updatedAt = now;
      }

      purchase.status = "cancelled";
      purchase.cancelledBy = actor.username;
      purchase.cancelledAt = now;
      purchase.cancelReason = reason;

      appendAuditLog(state, {
        action: "PURCHASE_CANCELLED",
        entityType: "purchase",
        entityId: purchase.id,
        referenceNumber: purchase.purchaseNumber,
        summary: `Cancelled Purchase ${purchase.purchaseNumber}`,
        reason,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });

      deps.writeDb(db);
      res.json({ purchase });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 5. Stock Ledger & Adjustments
  router.get("/stock/ledger", requirePerm("items", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const productId = String(req.query.productId || "").trim();
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");
    const movementType = String(req.query.movementType || "").trim();

    const movements = state.stockMovements
      .filter(m => {
        if (productId && m.productId !== productId) return false;
        if (movementType && m.movementType !== movementType) return false;
        if (from && m.movementDate < from) return false;
        if (to && m.movementDate > to) return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ movements });
  });

  router.post("/stock/adjust", requirePerm("items", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const product = state.products.find(p => p.id === b.productId);
      if (!product) throw new LiquorValidationError("Product not found.", 404);

      const movementDate = String(b.movementDate || todayIsoDate()).trim();
      assertDayNotClosed(state, movementDate);

      const kind: "adjustment" | "breakage" = b.movementType === "breakage" ? "breakage" : "adjustment";
      const quantityDelta = Math.round(Number(b.quantityDeltaBottles) || 0);
      if (quantityDelta === 0) throw new LiquorValidationError("Adjustment bottle quantity must be non-zero.");
      if (kind === "breakage" && quantityDelta > 0) {
        throw new LiquorValidationError("Breakage/wastage adjustment must use a negative quantity.");
      }

      const reason = String(b.reason || "").trim();
      if (reason.length < 3) throw new LiquorValidationError("Adjustment reason (at least 3 characters) is required.");

      const nextStock = product.stockBottles + quantityDelta;
      if (nextStock < 0) {
        throw new LiquorValidationError(
          `Adjustment would reduce stock below zero (Current: ${product.stockBottles} Btl, Requested Delta: ${quantityDelta} Btl).`
        );
      }

      const now = nowIso();
      product.stockBottles = nextStock;
      product.hasTransactions = true;
      product.updatedAt = now;

      const movement = {
        id: uid("lq_mov"),
        movementDate,
        productId: product.id,
        brandName: product.brandName,
        productName: product.productName,
        sizeMl: product.sizeMl,
        bottlesPerCase: product.bottlesPerCase,
        movementType: kind,
        quantityDeltaBottles: quantityDelta,
        balanceAfterBottles: nextStock,
        unitCostPerBottle: product.landedCostPerBottle,
        referenceType: kind,
        referenceId: uid("lq_adj"),
        referenceNumber: nextDocNumber("ADJ", state.stockMovements.filter(m => m.referenceNumber.startsWith("ADJ-")).map(m => m.referenceNumber)),
        partyName: "Stock Adjustment",
        reason,
        createdBy: actor.username,
        createdAt: now
      };

      state.stockMovements.push(movement);
      appendAuditLog(state, {
        action: kind === "breakage" ? "STOCK_BREAKAGE" : "STOCK_ADJUSTED",
        entityType: "product",
        entityId: product.id,
        referenceNumber: movement.referenceNumber,
        summary: `${kind === "breakage" ? "Breakage" : "Stock adjustment"} ${quantityDelta > 0 ? "+" : ""}${quantityDelta} Btl for ${product.brandName} ${product.productName} (${product.sizeLabel})`,
        reason,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ product, movement });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 6. Wholesale Parties & Rate Cards
  router.get("/wholesale-parties", requirePerm("parties", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    res.json({ wholesaleParties: state.wholesaleParties });
  });

  router.post("/wholesale-parties", requirePerm("parties", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};
      const name = String(b.name || "").trim();
      if (!name) throw new LiquorValidationError("Wholesale Party Name is required.");

      const openingBalance = round2(Number(b.openingBalance) || 0);
      const now = nowIso();
      const party: LiquorWholesaleParty = {
        id: uid("lq_wp"),
        partyCode: String(b.partyCode || nextDocNumber("WP", state.wholesaleParties.map(w => w.partyCode))).trim(),
        name,
        contactPerson: String(b.contactPerson || "").trim(),
        mobile: String(b.mobile || "").trim(),
        address: String(b.address || "").trim(),
        state: String(b.state || db.business.state || "Maharashtra").trim(),
        gstin: String(b.gstin || "").trim().toUpperCase(),
        licenseNo: String(b.licenseNo || "").trim(),
        openingBalance,
        currentBalance: openingBalance,
        creditLimit: round2(Math.max(0, Number(b.creditLimit) || 0)),
        creditDays: Math.max(0, Math.round(Number(b.creditDays) || 0)),
        notes: String(b.notes || "").trim(),
        isActive: b.isActive !== false,
        createdAt: now,
        updatedAt: now
      };
      state.wholesaleParties.push(party);
      appendAuditLog(state, {
        action: "WHOLESALE_PARTY_CREATED",
        entityType: "wholesale_party",
        entityId: party.id,
        referenceNumber: party.partyCode,
        summary: `Added wholesale party ${party.name}`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ wholesaleParty: party });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.put("/wholesale-parties/:id", requirePerm("parties", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const idx = state.wholesaleParties.findIndex(w => w.id === req.params.id);
      if (idx === -1) throw new LiquorValidationError("Wholesale party not found.", 404);
      const existing = state.wholesaleParties[idx];
      const b = req.body || {};
      const name = String(b.name ?? existing.name).trim();
      if (!name) throw new LiquorValidationError("Wholesale Party Name is required.");

      const updated: LiquorWholesaleParty = {
        ...existing,
        partyCode: String(b.partyCode ?? existing.partyCode).trim(),
        name,
        contactPerson: String(b.contactPerson ?? existing.contactPerson).trim(),
        mobile: String(b.mobile ?? existing.mobile).trim(),
        address: String(b.address ?? existing.address).trim(),
        state: String(b.state ?? existing.state).trim(),
        gstin: String(b.gstin ?? existing.gstin).trim().toUpperCase(),
        licenseNo: String(b.licenseNo ?? existing.licenseNo ?? "").trim(),
        creditLimit: round2(Math.max(0, Number(b.creditLimit ?? existing.creditLimit) || 0)),
        creditDays: Math.max(0, Math.round(Number(b.creditDays ?? existing.creditDays) || 0)),
        notes: String(b.notes ?? existing.notes).trim(),
        isActive: b.isActive !== undefined ? Boolean(b.isActive) : existing.isActive,
        updatedAt: nowIso()
      };
      state.wholesaleParties[idx] = updated;
      deps.writeDb(db);
      res.json({ wholesaleParty: updated });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get("/wholesale-parties/:id/ledger", requirePerm("parties", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const party = state.wholesaleParties.find(w => w.id === req.params.id);
      if (!party) throw new LiquorValidationError("Wholesale party not found.", 404);
      const sales = state.wholesaleSales.filter(s => s.wholesalePartyId === party.id);
      const payments = state.payments.filter(p => p.partyId === party.id && p.direction === "receive_wholesale");
      const returns = state.returns.filter(r => r.partyId === party.id && r.returnType === "sale_return");
      res.json({ wholesaleParty: party, sales, payments, returns });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get("/rate-cards", requirePerm("sales", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const partyId = String(req.query.partyId || "").trim();
    const list = partyId
      ? state.rateCards.filter(r => r.wholesalePartyId === partyId)
      : state.rateCards;
    res.json({ rateCards: list, rateOverrides: state.rateOverrides });
  });

  router.get("/rate-cards/resolve", requirePerm("sales", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const partyId = String(req.query.partyId || "").trim();
      const productId = String(req.query.productId || "").trim();
      const product = state.products.find(p => p.id === productId);
      if (!product) throw new LiquorValidationError("Product not found.", 404);
      res.json(resolveWholesaleProductRate(state, partyId, product));
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/rate-cards", requirePerm("liquor_rate_cards", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};
      const party = state.wholesaleParties.find(w => w.id === b.wholesalePartyId);
      if (!party) throw new LiquorValidationError("Valid Wholesale Party is required.");
      const product = state.products.find(p => p.id === b.productId);
      if (!product) throw new LiquorValidationError("Valid Liquor Product is required.");

      const bottleRate = round2(Math.max(0, Number(b.bottleRate) || 0));
      const caseRate = round2(
        b.caseRate !== undefined && Number(b.caseRate) > 0
          ? Number(b.caseRate)
          : bottleRate * product.bottlesPerCase
      );
      if (bottleRate <= 0 && caseRate <= 0) {
        throw new LiquorValidationError("Bottle Rate or Case Rate must be greater than zero.");
      }
      const normalizedBottleRate = bottleRate > 0 ? bottleRate : round2(caseRate / product.bottlesPerCase);

      const now = nowIso();
      const existingIdx = state.rateCards.findIndex(
        rc => rc.wholesalePartyId === party.id && rc.productId === product.id
      );
      const rateCard: LiquorRateCard = {
        id: existingIdx > -1 ? state.rateCards[existingIdx].id : uid("lq_rc"),
        wholesalePartyId: party.id,
        wholesalePartyName: party.name,
        productId: product.id,
        brandName: product.brandName,
        productName: product.productName,
        sizeMl: product.sizeMl,
        bottlesPerCase: product.bottlesPerCase,
        bottleRate: normalizedBottleRate,
        caseRate,
        minQtyBottles: Math.max(1, Math.round(Number(b.minQtyBottles) || 1)),
        effectiveFrom: String(b.effectiveFrom || todayIsoDate()),
        notes: String(b.notes || "").trim(),
        updatedBy: actor.username,
        updatedAt: now
      };

      if (existingIdx > -1) state.rateCards[existingIdx] = rateCard;
      else state.rateCards.push(rateCard);

      appendAuditLog(state, {
        action: "RATE_CARD_SAVED",
        entityType: "rate_card",
        entityId: rateCard.id,
        referenceNumber: `${party.partyCode}/${product.sizeLabel}`,
        summary: `Set rate card for ${party.name} on ${product.brandName} ${product.productName} (${product.sizeLabel}): ₹${normalizedBottleRate}/Btl (₹${caseRate}/Cs)`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ rateCard });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.delete("/rate-cards/:id", requirePerm("liquor_rate_cards", "delete"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const before = state.rateCards.length;
      state.rateCards = state.rateCards.filter(r => r.id !== req.params.id);
      if (state.rateCards.length === before) throw new LiquorValidationError("Rate card not found.", 404);
      deps.writeDb(db);
      res.json({ deleted: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 7. Wholesale Sales
  router.get("/wholesale-sales", requirePerm("sales", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const partyId = String(req.query.partyId || "").trim();
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");
    const list = state.wholesaleSales
      .filter(s => {
        if (partyId && s.wholesalePartyId !== partyId) return false;
        if (from && s.saleDate < from) return false;
        if (to && s.saleDate > to) return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.saleDate.localeCompare(a.saleDate) || b.createdAt.localeCompare(a.createdAt));
    res.json({ wholesaleSales: list });
  });

  router.get("/wholesale-sales/:id", requirePerm("sales", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const wholesaleSale = state.wholesaleSales.find(s => s.id === req.params.id);
      if (!wholesaleSale) throw new LiquorValidationError("Wholesale bill not found.", 404);
      const stockMovements = state.stockMovements.filter(m => m.referenceId === wholesaleSale.id);
      const rateOverrides = state.rateOverrides.filter(r => r.saleId === wholesaleSale.id);
      const auditLogs = state.auditLogs.filter(a => a.entityId === wholesaleSale.id);
      res.json({ wholesaleSale, stockMovements, rateOverrides, auditLogs });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/wholesale-sales", requirePerm("sales", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const party = state.wholesaleParties.find(w => w.id === b.wholesalePartyId);
      if (!party) throw new LiquorValidationError("Valid Wholesale Party is required.");
      const saleDate = String(b.saleDate || todayIsoDate()).trim();
      assertDayNotClosed(state, saleDate);

      const rawItems = Array.isArray(b.items) ? b.items : [];
      if (rawItems.length === 0) throw new LiquorValidationError("At least one product line is required.");

      const billNumber = nextDocNumber("WHS", state.wholesaleSales.map(s => s.billNumber));
      const saleId = uid("lq_whs");
      const now = nowIso();
      const pendingOverrides: Array<any> = [];
      const saleItems: LiquorWholesaleSaleItem[] = [];

      // Validate stock across all lines (aggregate per product in case of duplicate lines)
      const requestedBottlesByProduct = new Map<string, number>();
      for (const row of rawItems) {
        const prod = state.products.find(p => p.id === row.productId);
        if (!prod) throw new LiquorValidationError("Product not found on wholesale line.");
        const cases = Math.max(0, Math.floor(Number(row.cases) || 0));
        const looseBottles = Math.max(0, Math.floor(Number(row.looseBottles) || 0));
        const totalBottles = cases * prod.bottlesPerCase + looseBottles;
        if (totalBottles <= 0) throw new LiquorValidationError(`Quantity must be > 0 for ${prod.productName} (${prod.sizeLabel}).`);
        requestedBottlesByProduct.set(prod.id, (requestedBottlesByProduct.get(prod.id) || 0) + totalBottles);
      }

      if (!state.settings.allowNegativeWholesaleStock) {
        for (const [prodId, qty] of requestedBottlesByProduct.entries()) {
          const prod = state.products.find(p => p.id === prodId)!;
          if (prod.stockBottles < qty) {
            throw new LiquorValidationError(
              `Insufficient stock for ${prod.brandName} ${prod.productName} (${prod.sizeLabel}): available ${prod.stockBottles} Btl, requested ${qty} Btl.`
            );
          }
        }
      }

      for (const row of rawItems) {
        const prod = state.products.find(p => p.id === row.productId)!;
        const cases = Math.max(0, Math.floor(Number(row.cases) || 0));
        const looseBottles = Math.max(0, Math.floor(Number(row.looseBottles) || 0));
        const totalBottles = cases * prod.bottlesPerCase + looseBottles;
        const rateUnit: "case" | "bottle" = row.rateUnit === "case" ? "case" : "bottle";

        const resolved = resolveWholesaleProductRate(state, party.id, prod);
        const standardRatePerBottle = resolved.bottleRate;

        let appliedRatePerBottle = standardRatePerBottle;
        if (row.appliedRate !== undefined && row.appliedRate !== null && Number(row.appliedRate) > 0) {
          appliedRatePerBottle = rateUnit === "case"
            ? round2(Number(row.appliedRate) / prod.bottlesPerCase)
            : round2(Number(row.appliedRate));
        } else if (row.appliedRatePerBottle !== undefined && Number(row.appliedRatePerBottle) > 0) {
          appliedRatePerBottle = round2(Number(row.appliedRatePerBottle));
        }

        const rateOverridden = Math.abs(appliedRatePerBottle - standardRatePerBottle) > 0.02;
        const overrideReason = String(row.overrideReason || "").trim();

        if (rateOverridden) {
          if (!hasModulePermission(actor, "liquor_rate_cards", "update", deps.getDefaultPermissionsFor)) {
            throw new LiquorValidationError(
              `Permission denied: You are not authorized to override wholesale rate for ${prod.brandName} ${prod.productName}.`,
              403
            );
          }
          if (state.settings.requireReasonForRateOverride && overrideReason.length < 3) {
            throw new LiquorValidationError(
              `Override reason (at least 3 characters) is required when changing rate for ${prod.brandName} ${prod.productName} (${prod.sizeLabel}).`
            );
          }
          pendingOverrides.push({
            id: uid("lq_ro"),
            saleId,
            billNumber,
            saleDate,
            wholesalePartyId: party.id,
            wholesalePartyName: party.name,
            productId: prod.id,
            productLabel: `${prod.brandName} ${prod.productName} (${prod.sizeLabel})`,
            expectedRatePerBottle: standardRatePerBottle,
            appliedRatePerBottle,
            overrideSource: resolved.source,
            reason: overrideReason || "Authorized rate override",
            authorizedBy: actor.username,
            createdAt: now
          });
        }

        const gross = round2(totalBottles * appliedRatePerBottle);
        const discountAmount = round2(Math.max(0, Math.min(gross, Number(row.discountAmount) || 0)));
        const taxable = round2(gross - discountAmount);
        const taxPercent = Math.max(0, Number(row.taxPercent) || 0);
        const taxAmount = round2((taxable * taxPercent) / 100);
        const lineTotal = round2(taxable + taxAmount);

        saleItems.push({
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          sizeLabel: prod.sizeLabel,
          bottlesPerCase: prod.bottlesPerCase,
          cases,
          looseBottles,
          totalBottles,
          rateUnit,
          standardRatePerBottle,
          appliedRatePerBottle,
          rateOverridden,
          overrideReason: rateOverridden ? overrideReason : undefined,
          discountAmount,
          taxPercent,
          taxAmount,
          costPerBottleSnapshot: prod.landedCostPerBottle,
          lineTotal
        });
      }

      const subtotal = round2(saleItems.reduce((s, i) => s + (i.lineTotal - i.taxAmount + i.discountAmount), 0));
      const discountTotal = round2(saleItems.reduce((s, i) => s + i.discountAmount, 0));
      const taxTotal = round2(saleItems.reduce((s, i) => s + i.taxAmount, 0));
      const otherCharges = round2(Math.max(0, Number(b.otherCharges) || 0));
      const totalAmount = round2(saleItems.reduce((s, i) => s + i.lineTotal, 0) + otherCharges);
      const totalBottles = saleItems.reduce((s, i) => s + i.totalBottles, 0);

      const paymentMode = ["cash", "upi", "bank", "card", "credit"].includes(String(b.paymentMode))
        ? (b.paymentMode as LiquorWholesaleSale["paymentMode"])
        : "credit";
      let paidAmount = round2(Math.max(0, Number(b.paidAmount) || 0));
      if (b.paymentStatus === "paid" && paidAmount === 0) paidAmount = totalAmount;
      if (paidAmount > totalAmount) throw new LiquorValidationError("Paid amount cannot exceed bill total.");
      const outstandingAmount = round2(totalAmount - paidAmount);
      const paymentStatus: LiquorWholesaleSale["paymentStatus"] =
        outstandingAmount <= 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid";

      const sale: LiquorWholesaleSale = {
        id: saleId,
        billNumber,
        saleDate,
        wholesalePartyId: party.id,
        wholesalePartyName: party.name,
        partyGstin: party.gstin || "",
        items: saleItems,
        totalBottles,
        subtotal,
        discountTotal,
        taxTotal,
        otherCharges,
        totalAmount,
        paymentStatus,
        paymentMode,
        paidAmount,
        outstandingAmount,
        notes: String(b.notes || "").trim(),
        status: "posted",
        createdBy: actor.username,
        createdAt: now
      };

      for (const line of sale.items) {
        const prod = state.products.find(p => p.id === line.productId)!;
        prod.stockBottles -= line.totalBottles;
        prod.hasTransactions = true;
        prod.updatedAt = now;
        state.stockMovements.push({
          id: uid("lq_mov"),
          movementDate: sale.saleDate,
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          bottlesPerCase: prod.bottlesPerCase,
          movementType: "wholesale_sale",
          quantityDeltaBottles: -line.totalBottles,
          balanceAfterBottles: prod.stockBottles,
          unitCostPerBottle: line.costPerBottleSnapshot,
          referenceType: "wholesale_sale",
          referenceId: sale.id,
          referenceNumber: sale.billNumber,
          partyName: party.name,
          reason: line.rateOverridden ? `Rate Override: ${line.overrideReason}` : "Wholesale Billing",
          createdBy: actor.username,
          createdAt: now
        });
      }

      party.currentBalance = round2(party.currentBalance + sale.outstandingAmount);
      party.updatedAt = now;

      state.wholesaleSales.push(sale);
      if (pendingOverrides.length > 0) {
        state.rateOverrides.push(...pendingOverrides);
      }
      appendAuditLog(state, {
        action: "WHOLESALE_SALE_POSTED",
        entityType: "wholesale_sale",
        entityId: sale.id,
        referenceNumber: sale.billNumber,
        summary: `Posted Wholesale Bill ${sale.billNumber} to ${party.name}: ₹${sale.totalAmount.toFixed(2)} (${sale.totalBottles} Btl)`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ wholesaleSale: sale, overridesLogged: pendingOverrides.length });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/wholesale-sales/:id/cancel", requirePerm("sales", "delete"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const sale = state.wholesaleSales.find(s => s.id === req.params.id);
      if (!sale) throw new LiquorValidationError("Wholesale bill not found.", 404);
      if (sale.status === "cancelled") throw new LiquorValidationError("Wholesale bill is already cancelled.", 409);
      assertDayNotClosed(state, sale.saleDate);

      const reason = String(req.body?.reason || "").trim();
      if (reason.length < 3) throw new LiquorValidationError("Cancellation reason (min 3 characters) is required.");

      const now = nowIso();
      for (const line of sale.items) {
        const prod = state.products.find(p => p.id === line.productId);
        if (prod) {
          prod.stockBottles += line.totalBottles;
          prod.updatedAt = now;
          state.stockMovements.push({
            id: uid("lq_mov"),
            movementDate: sale.saleDate,
            productId: prod.id,
            brandName: prod.brandName,
            productName: prod.productName,
            sizeMl: prod.sizeMl,
            bottlesPerCase: prod.bottlesPerCase,
            movementType: "wholesale_cancel",
            quantityDeltaBottles: line.totalBottles,
            balanceAfterBottles: prod.stockBottles,
            unitCostPerBottle: line.costPerBottleSnapshot,
            referenceType: "wholesale_cancel",
            referenceId: sale.id,
            referenceNumber: sale.billNumber,
            partyName: sale.wholesalePartyName,
            reason,
            createdBy: actor.username,
            createdAt: now
          });
        }
      }
      const party = state.wholesaleParties.find(w => w.id === sale.wholesalePartyId);
      if (party) {
        party.currentBalance = round2(party.currentBalance - sale.outstandingAmount);
        party.updatedAt = now;
      }

      sale.status = "cancelled";
      sale.cancelledBy = actor.username;
      sale.cancelledAt = now;
      sale.cancelReason = reason;
      appendAuditLog(state, {
        action: "WHOLESALE_SALE_CANCELLED",
        entityType: "wholesale_sale",
        entityId: sale.id,
        referenceNumber: sale.billNumber,
        summary: `Cancelled Wholesale Bill ${sale.billNumber}`,
        reason,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ wholesaleSale: sale });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 8. Counter Sales
  router.get("/counter-sales", requirePerm("sales", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");
    const list = state.counterSales
      .filter(s => (!from || s.saleDate >= from) && (!to || s.saleDate <= to))
      .slice()
      .sort((a, b) => b.saleDate.localeCompare(a.saleDate) || b.createdAt.localeCompare(a.createdAt));
    res.json({ counterSales: list });
  });

  router.get("/counter-sales/:id", requirePerm("sales", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const counterSale = state.counterSales.find(s => s.id === req.params.id);
      if (!counterSale) throw new LiquorValidationError("Counter sale not found.", 404);
      const stockMovements = state.stockMovements.filter(m => m.referenceId === counterSale.id);
      res.json({ counterSale, stockMovements });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/counter-sales", requirePerm("sales", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const saleDate = String(b.saleDate || todayIsoDate()).trim();
      assertDayNotClosed(state, saleDate);

      const rawItems = Array.isArray(b.items) ? b.items : [];
      if (rawItems.length === 0) throw new LiquorValidationError("At least one counter sale product line is required.");

      const requestedByProd = new Map<string, number>();
      for (const row of rawItems) {
        const prod = state.products.find(p => p.id === row.productId);
        if (!prod) throw new LiquorValidationError("Selected product not found.");
        const qty = Math.floor(Number(row.quantityBottles) || 0);
        if (qty <= 0) throw new LiquorValidationError(`Quantity must be positive for ${prod.brandName} ${prod.productName} (${prod.sizeLabel}).`);
        requestedByProd.set(prod.id, (requestedByProd.get(prod.id) || 0) + qty);
      }

      if (!state.settings.allowNegativeCounterStock) {
        for (const [prodId, qty] of requestedByProd.entries()) {
          const prod = state.products.find(p => p.id === prodId)!;
          if (prod.stockBottles < qty) {
            throw new LiquorValidationError(
              `Insufficient counter stock for ${prod.brandName} ${prod.productName} (${prod.sizeLabel}): available ${prod.stockBottles} Btl, requested ${qty} Btl.`
            );
          }
        }
      }

      const items: LiquorCounterSaleItem[] = rawItems.map((row: any) => {
        const prod = state.products.find(p => p.id === row.productId)!;
        const quantityBottles = Math.floor(Number(row.quantityBottles) || 0);
        const ratePerBottle = round2(
          row.ratePerBottle !== undefined && Number(row.ratePerBottle) > 0
            ? Number(row.ratePerBottle)
            : prod.counterRatePerBottle
        );
        const gross = round2(quantityBottles * ratePerBottle);
        const discountAmount = round2(Math.max(0, Math.min(gross, Number(row.discountAmount) || 0)));
        const lineTotal = round2(gross - discountAmount);
        return {
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          sizeLabel: prod.sizeLabel,
          bottlesPerCase: prod.bottlesPerCase,
          quantityBottles,
          ratePerBottle,
          discountAmount,
          costPerBottleSnapshot: prod.landedCostPerBottle,
          lineTotal
        };
      });

      const subtotal = round2(items.reduce((s, i) => s + i.quantityBottles * i.ratePerBottle, 0));
      const discountTotal = round2(items.reduce((s, i) => s + i.discountAmount, 0));
      const totalAmount = round2(items.reduce((s, i) => s + i.lineTotal, 0));
      const totalBottles = items.reduce((s, i) => s + i.quantityBottles, 0);

      let cashAmount = round2(Math.max(0, Number(b.cashAmount) || 0));
      const upiAmount = round2(Math.max(0, Number(b.upiAmount) || 0));
      const bankAmount = round2(Math.max(0, Number(b.bankAmount) || 0));
      const cardAmount = round2(Math.max(0, Number(b.cardAmount) || 0));
      const sumPay = round2(cashAmount + upiAmount + bankAmount + cardAmount);
      if (sumPay === 0) {
        cashAmount = totalAmount;
      } else if (Math.abs(sumPay - totalAmount) > 1) {
        throw new LiquorValidationError(
          `Payment mode split (₹${sumPay.toFixed(2)}) must equal Total Counter Sale (₹${totalAmount.toFixed(2)}).`
        );
      }

      const now = nowIso();
      const receiptNumber = nextDocNumber("CTR", state.counterSales.map(c => c.receiptNumber));
      const counterSale: LiquorCounterSale = {
        id: uid("lq_ctr"),
        receiptNumber,
        saleDate,
        shiftLabel: String(b.shiftLabel || "Day Counter").trim(),
        entryType: b.entryType === "formal_bill" ? "formal_bill" : "daily_aggregate",
        customerName: b.customerName ? String(b.customerName).trim() : undefined,
        customerMobile: b.customerMobile ? String(b.customerMobile).trim() : undefined,
        items,
        totalBottles,
        subtotal,
        discountTotal,
        totalAmount,
        cashAmount,
        upiAmount,
        bankAmount,
        cardAmount,
        notes: String(b.notes || "").trim(),
        status: "posted",
        createdBy: actor.username,
        createdAt: now
      };

      for (const line of counterSale.items) {
        const prod = state.products.find(p => p.id === line.productId)!;
        prod.stockBottles -= line.quantityBottles;
        prod.hasTransactions = true;
        prod.updatedAt = now;
        state.stockMovements.push({
          id: uid("lq_mov"),
          movementDate: counterSale.saleDate,
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          bottlesPerCase: prod.bottlesPerCase,
          movementType: "counter_sale",
          quantityDeltaBottles: -line.quantityBottles,
          balanceAfterBottles: prod.stockBottles,
          unitCostPerBottle: line.costPerBottleSnapshot,
          referenceType: "counter_sale",
          referenceId: counterSale.id,
          referenceNumber: counterSale.receiptNumber,
          partyName: counterSale.customerName || "Counter Customer",
          reason: counterSale.shiftLabel,
          createdBy: actor.username,
          createdAt: now
        });
      }

      state.counterSales.push(counterSale);
      appendAuditLog(state, {
        action: "COUNTER_SALE_POSTED",
        entityType: "counter_sale",
        entityId: counterSale.id,
        referenceNumber: counterSale.receiptNumber,
        summary: `Posted Counter Sale ${counterSale.receiptNumber}: ${counterSale.totalBottles} Btl, ₹${counterSale.totalAmount.toFixed(2)}`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ counterSale });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/counter-sales/:id/cancel", requirePerm("sales", "delete"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const sale = state.counterSales.find(s => s.id === req.params.id);
      if (!sale) throw new LiquorValidationError("Counter sale not found.", 404);
      if (sale.status === "cancelled") throw new LiquorValidationError("Counter sale already cancelled.", 409);
      assertDayNotClosed(state, sale.saleDate);

      const reason = String(req.body?.reason || "").trim();
      if (reason.length < 3) throw new LiquorValidationError("Cancellation reason (min 3 characters) is required.");

      const now = nowIso();
      for (const line of sale.items) {
        const prod = state.products.find(p => p.id === line.productId);
        if (prod) {
          prod.stockBottles += line.quantityBottles;
          prod.updatedAt = now;
          state.stockMovements.push({
            id: uid("lq_mov"),
            movementDate: sale.saleDate,
            productId: prod.id,
            brandName: prod.brandName,
            productName: prod.productName,
            sizeMl: prod.sizeMl,
            bottlesPerCase: prod.bottlesPerCase,
            movementType: "counter_cancel",
            quantityDeltaBottles: line.quantityBottles,
            balanceAfterBottles: prod.stockBottles,
            unitCostPerBottle: line.costPerBottleSnapshot,
            referenceType: "counter_cancel",
            referenceId: sale.id,
            referenceNumber: sale.receiptNumber,
            partyName: sale.customerName || "Counter Customer",
            reason,
            createdBy: actor.username,
            createdAt: now
          });
        }
      }

      sale.status = "cancelled";
      sale.cancelledBy = actor.username;
      sale.cancelledAt = now;
      sale.cancelReason = reason;
      appendAuditLog(state, {
        action: "COUNTER_SALE_CANCELLED",
        entityType: "counter_sale",
        entityId: sale.id,
        referenceNumber: sale.receiptNumber,
        summary: `Cancelled Counter Sale ${sale.receiptNumber}`,
        reason,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ counterSale: sale });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 9. Returns (Sales Returns & Purchase Returns)
  router.get("/returns", requirePerm("sales", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    res.json({ returns: state.returns });
  });

  router.post("/returns", requirePerm("sales", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const returnType: "sale_return" | "purchase_return" =
        b.returnType === "purchase_return" ? "purchase_return" : "sale_return";
      if (returnType === "purchase_return" && !hasModulePermission(actor, "purchases", "create", deps.getDefaultPermissionsFor)) {
        throw new LiquorValidationError("Permission denied: requires 'purchases.create' to log purchase returns.", 403);
      }

      const returnDate = String(b.returnDate || todayIsoDate()).trim();
      assertDayNotClosed(state, returnDate);

      const originalId = String(b.originalReferenceId || "").trim();
      const reason = String(b.reason || "").trim();
      if (reason.length < 3) throw new LiquorValidationError("Return reason (at least 3 characters) is required.");

      const rawItems = Array.isArray(b.items) ? b.items : [];
      if (rawItems.length === 0) throw new LiquorValidationError("At least one return item is required.");

      let originalNumber = String(b.originalReferenceNumber || "").trim();
      let partyId = String(b.partyId || "").trim();
      let partyName = String(b.partyName || "").trim();

      if (returnType === "purchase_return" && originalId) {
        const pur = state.purchases.find(p => p.id === originalId);
        if (!pur || pur.status === "cancelled") throw new LiquorValidationError("Original posted purchase bill not found.");
        originalNumber = pur.purchaseNumber;
        partyId = pur.supplierId;
        partyName = pur.supplierName;
      } else if (returnType === "sale_return" && originalId) {
        const ws = state.wholesaleSales.find(s => s.id === originalId);
        const cs = !ws ? state.counterSales.find(s => s.id === originalId) : undefined;
        if (ws) {
          originalNumber = ws.billNumber;
          partyId = ws.wholesalePartyId;
          partyName = ws.wholesalePartyName;
        } else if (cs) {
          originalNumber = cs.receiptNumber;
          partyName = cs.customerName || "Counter Customer";
        }
      }

      const items: LiquorReturnItem[] = rawItems.map((row: any) => {
        const prod = state.products.find(p => p.id === row.productId);
        if (!prod) throw new LiquorValidationError("Product on return line not found.");
        const quantityBottles = Math.floor(Number(row.quantityBottles) || 0);
        if (quantityBottles <= 0) throw new LiquorValidationError("Return bottle quantity must be positive.");
        if (returnType === "purchase_return" && prod.stockBottles < quantityBottles) {
          throw new LiquorValidationError(
            `Insufficient stock to return ${quantityBottles} Btl of ${prod.brandName} ${prod.productName} (available ${prod.stockBottles} Btl).`
          );
        }
        const ratePerBottle = round2(
          Math.max(
            0,
            Number(row.ratePerBottle) ||
              (returnType === "purchase_return" ? prod.landedCostPerBottle : prod.counterRatePerBottle)
          )
        );
        return {
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          bottlesPerCase: prod.bottlesPerCase,
          quantityBottles,
          ratePerBottle,
          lineTotal: round2(quantityBottles * ratePerBottle)
        };
      });

      const totalBottles = items.reduce((s, i) => s + i.quantityBottles, 0);
      const totalAmount = round2(items.reduce((s, i) => s + i.lineTotal, 0));
      const settlementMode = ["adjust_ledger", "cash", "upi", "bank"].includes(String(b.settlementMode))
        ? (b.settlementMode as LiquorReturn["settlementMode"])
        : "adjust_ledger";

      const returnNumber = nextDocNumber(
        returnType === "purchase_return" ? "LPR" : "LSR",
        state.returns.map(r => r.returnNumber)
      );
      const now = nowIso();
      const ret: LiquorReturn = {
        id: uid("lq_ret"),
        returnNumber,
        returnType,
        returnDate,
        originalReferenceId: originalId || "manual",
        originalReferenceNumber: originalNumber || "DIRECT",
        partyId: partyId || undefined,
        partyName: partyName || (returnType === "purchase_return" ? "Supplier" : "Counter Customer"),
        items,
        totalBottles,
        totalAmount,
        settlementMode,
        reason,
        status: "posted",
        createdBy: actor.username,
        createdAt: now
      };

      for (const line of ret.items) {
        const prod = state.products.find(p => p.id === line.productId)!;
        const delta = returnType === "sale_return" ? line.quantityBottles : -line.quantityBottles;
        prod.stockBottles += delta;
        prod.hasTransactions = true;
        prod.updatedAt = now;
        state.stockMovements.push({
          id: uid("lq_mov"),
          movementDate: ret.returnDate,
          productId: prod.id,
          brandName: prod.brandName,
          productName: prod.productName,
          sizeMl: prod.sizeMl,
          bottlesPerCase: prod.bottlesPerCase,
          movementType: returnType,
          quantityDeltaBottles: delta,
          balanceAfterBottles: prod.stockBottles,
          unitCostPerBottle: line.ratePerBottle,
          referenceType: returnType,
          referenceId: ret.id,
          referenceNumber: ret.returnNumber,
          partyName: ret.partyName,
          reason,
          createdBy: actor.username,
          createdAt: now
        });
      }

      if (settlementMode === "adjust_ledger" && partyId) {
        if (returnType === "purchase_return") {
          const sup = state.suppliers.find(s => s.id === partyId);
          if (sup) {
            sup.currentBalance = round2(sup.currentBalance - totalAmount);
            sup.updatedAt = now;
          }
        } else {
          const wp = state.wholesaleParties.find(w => w.id === partyId);
          if (wp) {
            wp.currentBalance = round2(wp.currentBalance - totalAmount);
            wp.updatedAt = now;
          }
        }
      }

      state.returns.push(ret);
      appendAuditLog(state, {
        action: returnType === "purchase_return" ? "PURCHASE_RETURN_POSTED" : "SALE_RETURN_POSTED",
        entityType: "return",
        entityId: ret.id,
        referenceNumber: ret.returnNumber,
        summary: `Posted ${returnType === "purchase_return" ? "Purchase Return" : "Sales Return"} ${ret.returnNumber}: ${ret.totalBottles} Btl, ₹${ret.totalAmount.toFixed(2)}`,
        reason,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ returnRecord: ret });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 10. Supplier & Wholesale Party Payments
  router.get("/payments", requirePerm("parties", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    res.json({ payments: state.payments });
  });

  router.post("/payments", requirePerm("parties", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const direction: "receive_wholesale" | "pay_supplier" =
        b.direction === "pay_supplier" ? "pay_supplier" : "receive_wholesale";
      const amount = round2(Number(b.amount) || 0);
      if (amount <= 0) throw new LiquorValidationError("Payment amount must be greater than zero.");

      const paymentDate = String(b.paymentDate || todayIsoDate()).trim();
      const paymentMode = ["cash", "upi", "bank", "card"].includes(String(b.paymentMode))
        ? (b.paymentMode as LiquorPayment["paymentMode"])
        : "cash";

      const now = nowIso();
      let partyName = "";
      let billNumber = String(b.billNumber || "").trim();

      if (direction === "pay_supplier") {
        const sup = state.suppliers.find(s => s.id === b.partyId);
        if (!sup) throw new LiquorValidationError("Valid supplier is required.");
        partyName = sup.name;
        sup.currentBalance = round2(sup.currentBalance - amount);
        sup.updatedAt = now;

        if (b.billId) {
          const pur = state.purchases.find(p => p.id === b.billId && p.status === "posted");
          if (pur) {
            billNumber = pur.purchaseNumber;
            pur.paidAmount = round2(pur.paidAmount + amount);
            pur.outstandingAmount = round2(Math.max(0, pur.totalPurchaseAmount - pur.paidAmount));
            pur.paymentStatus = pur.outstandingAmount <= 0 ? "paid" : "partial";
          }
        }
      } else {
        const wp = state.wholesaleParties.find(w => w.id === b.partyId);
        if (!wp) throw new LiquorValidationError("Valid wholesale party is required.");
        partyName = wp.name;
        wp.currentBalance = round2(wp.currentBalance - amount);
        wp.updatedAt = now;

        if (b.billId) {
          const ws = state.wholesaleSales.find(s => s.id === b.billId && s.status === "posted");
          if (ws) {
            billNumber = ws.billNumber;
            ws.paidAmount = round2(ws.paidAmount + amount);
            ws.outstandingAmount = round2(Math.max(0, ws.totalAmount - ws.paidAmount));
            ws.paymentStatus = ws.outstandingAmount <= 0 ? "paid" : "partial";
          }
        }
      }

      const paymentNumber = nextDocNumber("LPAY", state.payments.map(p => p.paymentNumber));
      const payment: LiquorPayment = {
        id: uid("lq_pay"),
        paymentNumber,
        direction,
        paymentDate,
        partyId: String(b.partyId),
        partyName,
        billId: b.billId ? String(b.billId) : undefined,
        billNumber: billNumber || undefined,
        amount,
        paymentMode,
        referenceNo: b.referenceNo ? String(b.referenceNo).trim() : undefined,
        notes: String(b.notes || "").trim(),
        createdBy: actor.username,
        createdAt: now
      };
      state.payments.push(payment);
      appendAuditLog(state, {
        action: direction === "pay_supplier" ? "SUPPLIER_PAYMENT" : "WHOLESALE_PAYMENT_RECEIVED",
        entityType: "payment",
        entityId: payment.id,
        referenceNumber: payment.paymentNumber,
        summary: `${direction === "pay_supplier" ? "Paid" : "Received"} ₹${payment.amount.toFixed(2)} (${payment.paymentMode.toUpperCase()}) - ${partyName}`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ payment });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 11. Daily Closing Workflow
  router.get("/closings", requirePerm("sales", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    const list = state.dailyClosings
      .slice()
      .sort((a, b) => b.closingDate.localeCompare(a.closingDate) || b.closedAt.localeCompare(a.closedAt));
    res.json({ closings: list });
  });

  router.get("/closings/preview", requirePerm("sales", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const closingDate = String(req.query.date || todayIsoDate()).trim();
      const preview = calculateClosingPreview(db, state, closingDate);
      const existingFinalized = state.dailyClosings.find(
        c => c.closingDate === closingDate && c.status === "finalized"
      );
      res.json({ preview, alreadyFinalized: Boolean(existingFinalized), existingClosing: existingFinalized || null });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/closings", requirePerm("liquor_daily_closing", "create"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const b = req.body || {};

      const closingDate = String(b.closingDate || todayIsoDate()).trim();
      const existing = state.dailyClosings.find(c => c.closingDate === closingDate && c.status === "finalized");
      if (existing) {
        throw new LiquorValidationError(
          `Daily closing for ${closingDate} is already finalized (${existing.closingNumber}). Duplicate closing is prevented.`,
          409
        );
      }

      const cutoffTime = String(b.cutoffTime || state.settings.defaultClosingTime || "22:00").trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cutoffTime)) {
        throw new LiquorValidationError("Closing cutoff time must use HH:mm format.");
      }

      const preview = calculateClosingPreview(db, state, closingDate, b.physicalCounts);
      const closing = {
        ...preview,
        id: uid("lq_cls"),
        cutoffTime,
        notes: String(b.notes || "").trim(),
        closedBy: actor.username,
        closedAt: nowIso(),
        status: "finalized" as const
      };

      state.dailyClosings.push(closing);
      appendAuditLog(state, {
        action: "DAILY_CLOSING_FINALIZED",
        entityType: "daily_closing",
        entityId: closing.id,
        referenceNumber: closing.closingNumber,
        summary: `Finalized Daily Closing ${closing.closingNumber} for ${closing.closingDate} (Cutoff ${closing.cutoffTime}) - Sales: ₹${closing.totalSales.toFixed(2)}, Variance: ${closing.varianceBottles} Btl`,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.status(201).json({ closing });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/closings/:id/reopen", requirePerm("liquor_daily_closing", "update"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const actor = res.locals.liquorActor as AuthedActor;
      const closing = state.dailyClosings.find(c => c.id === req.params.id);
      if (!closing) throw new LiquorValidationError("Daily closing record not found.", 404);
      if (closing.status === "reversed") {
        throw new LiquorValidationError("This daily closing has already been reopened/reversed.", 409);
      }

      const reason = String(req.body?.reason || "").trim();
      if (state.settings.requireReasonForClosingReopen && reason.length < 5) {
        throw new LiquorValidationError("Mandatory authorization reason (min 5 characters) is required to reopen a closed day.");
      }

      closing.status = "reversed";
      closing.reopenedBy = actor.username;
      closing.reopenedAt = nowIso();
      closing.reopenReason = reason || "Authorized reopen";

      appendAuditLog(state, {
        action: "DAILY_CLOSING_REOPENED",
        entityType: "daily_closing",
        entityId: closing.id,
        referenceNumber: closing.closingNumber,
        summary: `Reopened Daily Closing ${closing.closingNumber} (${closing.closingDate})`,
        reason: closing.reopenReason,
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role
      });
      deps.writeDb(db);
      res.json({ closing });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 12. Reports (All 19 Reports + CSV Export)
  router.get("/reports/catalog", requirePerm("reports", "view"), (_req, res) => {
    res.json({ catalog: LIQUOR_REPORT_CATALOG });
  });

  router.get("/reports/:reportKey", requirePerm("reports", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const report = buildLiquorReport(db, state, req.params.reportKey, {
        from: req.query.from ? String(req.query.from) : undefined,
        to: req.query.to ? String(req.query.to) : undefined,
        supplierId: req.query.supplierId ? String(req.query.supplierId) : undefined,
        partyId: req.query.partyId ? String(req.query.partyId) : undefined,
        category: req.query.category ? String(req.query.category) : undefined,
        brandName: req.query.brandName ? String(req.query.brandName) : undefined,
        sizeMl: req.query.sizeMl ? Number(req.query.sizeMl) : undefined,
        productId: req.query.productId ? String(req.query.productId) : undefined
      });
      res.json(report);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get("/reports/:reportKey/export", requirePerm("reports", "view"), (req, res) => {
    try {
      const db = deps.readDb();
      const state = getLiquorState(db);
      const report = buildLiquorReport(db, state, req.params.reportKey, {
        from: req.query.from ? String(req.query.from) : undefined,
        to: req.query.to ? String(req.query.to) : undefined,
        supplierId: req.query.supplierId ? String(req.query.supplierId) : undefined,
        partyId: req.query.partyId ? String(req.query.partyId) : undefined,
        category: req.query.category ? String(req.query.category) : undefined,
        brandName: req.query.brandName ? String(req.query.brandName) : undefined,
        sizeMl: req.query.sizeMl ? Number(req.query.sizeMl) : undefined,
        productId: req.query.productId ? String(req.query.productId) : undefined
      });
      const csv = reportToCsv(report);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${req.params.reportKey}_${todayIsoDate()}.csv"`);
      res.send(csv);
    } catch (err) {
      sendError(res, err);
    }
  });

  // 13. Audit Logs
  router.get("/audit-logs", requirePerm("reports", "view"), (req, res) => {
    const db = deps.readDb();
    const state = getLiquorState(db);
    res.json({ auditLogs: state.auditLogs.slice(0, 300) });
  });

  return router;
}
