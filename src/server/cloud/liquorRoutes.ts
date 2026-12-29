import { createHash, randomUUID } from "node:crypto";
import { getConfiguredGeminiApiKey } from "../geminiKey.ts";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";
import { hasShopCapability } from "./shopAuthorization.ts";
import { calculateLiquorSaleTax, prorateLiquorTaxBreakdown } from "./liquorSaleTax.ts";
import { applyLiquorPurchaseDiscount } from "./liquorPurchaseMath.ts";
import { calculateLiquorPurchaseTax, prorateLiquorPurchaseTaxSnapshot } from "./liquorPurchaseTax.ts";
import { LiquorInvoiceScannerError, parseLiquorPurchaseInvoice, validateLiquorInvoiceScanInput } from "./liquorInvoiceScanner.ts";
import { LiquorProductScanError, parseLiquorProductList, validateLiquorProductScanInput } from "./liquorProductScanner.ts";
import { readCloudLiquorTaxRules } from "./liquorTaxSettingsRoutes.ts";
import type { LiquorTaxBreakdown } from "../liquorTaxEngine.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const MONEY = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;

export function isValidLiquorDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

type ProductInput = {
  name: string;
  brand: string;
  volumeMl: number;
  bottlesPerCase: number;
  productCategory: string | null;
  packDescription: string | null;
  sku: string | null;
  purchasePrice: string;
  salePrice: string;
  mrp: string | null;
  wholesalePrice: string | null;
};

function amount(value: unknown, field: string, optional = false): string | null {
  if (optional && (value === undefined || value === null || value === "")) return null;
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!MONEY.test(raw)) throw new TypeError(field + " must be a non-negative amount with up to two decimals.");
  return raw;
}

function parseProduct(body: unknown, partial = false): ProductInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TypeError("A product object is required.");
  const b = body as Record<string, unknown>;
  const allowed = new Set(["name","brand","volumeMl","bottlesPerCase","productCategory","packDescription","sku","purchasePrice","salePrice","mrp","wholesalePrice"]);
  if (Object.keys(b).some(k => !allowed.has(k))) throw new TypeError("Product contains unsupported properties.");
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const brand = typeof b.brand === "string" ? b.brand.trim() : "";
  const volumeMl = Number(b.volumeMl);
  const bottlesPerCase = Number(b.bottlesPerCase);
  if ((!partial || b.name !== undefined) && (!name || name.length > 200)) throw new TypeError("Product name is required and must be at most 200 characters.");
  if ((!partial || b.brand !== undefined) && (!brand || brand.length > 100)) throw new TypeError("Brand is required and must be at most 100 characters.");
  if ((!partial || b.volumeMl !== undefined) && (!Number.isSafeInteger(volumeMl) || volumeMl < 1 || volumeMl > 100000)) throw new TypeError("Volume must be a positive integer in ml.");
  if ((!partial || b.bottlesPerCase !== undefined) && (!Number.isSafeInteger(bottlesPerCase) || bottlesPerCase < 1 || bottlesPerCase > 10000)) throw new TypeError("Bottles per case must be an integer from 1 to 10000.");
  const text = (key: string, max: number): string | null => {
    const v = b[key];
    if (v === undefined || v === null || v === "") return null;
    if (typeof v !== "string" || v.trim().length > max) throw new TypeError(key + " is invalid.");
    return v.trim();
  };
  return {
    name, brand, volumeMl, bottlesPerCase,
    productCategory: text("productCategory", 80),
    packDescription: text("packDescription", 120),
    sku: text("sku", 80),
    purchasePrice: amount(b.purchasePrice ?? "0", "Purchase price") ?? "0",
    salePrice: amount(b.salePrice ?? "0", "Sale price") ?? "0",
    mrp: amount(b.mrp, "MRP", true),
    wholesalePrice: amount(b.wholesalePrice, "Wholesale price", true)
  };
}

async function assertWineShop(client: { query<T>(sql: string, values?: readonly unknown[]): Promise<{ rows: T[] }> }, tenantId: string, shopId: string) {
  const result = await client.query<{ business_type: string; status: string }>(
    "SELECT business_type,status FROM public.shops WHERE tenant_id=$1 AND id=$2",
    [tenantId, shopId]
  );
  const bType = result.rows[0]?.business_type;
  if ((bType !== "wine_shop" && bType !== "liquor_shop") || result.rows[0]?.status !== "active") {
    const error = new Error("Liquor features are available only for an active Wine/Liquor Shop.");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
}

type LiquorDateLockClient = { query<T>(sql: string, values?: readonly unknown[]): Promise<{ rows: T[] }> };

async function acquireLiquorBusinessDateLock(
  client: LiquorDateLockClient, tenantId: string, shopId: string, businessDate: string, mode: "shared" | "exclusive"
) {
  const lockSql = mode === "exclusive"
    ? "SELECT pg_advisory_xact_lock(hashtextextended($1,0))"
    : "SELECT pg_advisory_xact_lock_shared(hashtextextended($1,0))";
  await client.query(lockSql, ["liquor-business-date:" + tenantId + ":" + shopId + ":" + businessDate]);
}

async function rejectClosedLiquorBusinessDate(
  client: LiquorDateLockClient, tenantId: string, shopId: string, businessDate: string, idempotencyKey: string
) {
  const closed = await client.query<{ id: string; shift_name: string }>(
    "SELECT id,shift_name FROM public.liquor_daily_closings WHERE tenant_id=$1 AND shop_id=$2 AND business_date=$3 AND status='finalized' ORDER BY finalized_at DESC LIMIT 1",
    [tenantId,shopId,businessDate]
  );
  const row = closed.rows[0];
  if (!row) return null;
  const body = {
    error: "Business date " + businessDate + " is already finalized under Daily Closing (" + row.shift_name + "). Reverse the close with authorization before posting or modifying transactions.",
    closingId: row.id
  };
  await client.query(
    "UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
    [tenantId,shopId,idempotencyKey,JSON.stringify(body)]
  );
  return { status: 409, body };
}

export function summarizeLiquorPurchaseCharges(charges: Array<{ amount: string | number; taxTreatment: string }>) {
  const sum = (rows: typeof charges) => Number(rows.reduce((total, row) => total + Number(row.amount), 0).toFixed(2));
  return {
    // Informational amounts are disclosure-only (for example, tax already embedded in supplier price).
    chargesTotal: sum(charges.filter(row => row.taxTreatment !== "informational")),
    taxTotal: sum(charges.filter(row => row.taxTreatment === "creditable" || row.taxTreatment === "withheld_receivable"))
  };
}

export function createLiquorRouter(pool: CloudPgPool, sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/liquor/purchase-tax-rules", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const rules = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "liquor.purchase.manage", async client => {
        await assertWineShop(client, tenantId, shopId);
        const saved = await client.query<{ setting_value: unknown }>("SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key=$3", [tenantId, shopId, "liquor_tax_rules"]);
        return readCloudLiquorTaxRules(saved.rows[0]?.setting_value).filter(rule => rule.enabled && rule.appliesTo.includes("purchase"));
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ rules });
    } catch (error) { next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/purchases/scan", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      let input;
      try { input = validateLiquorInvoiceScanInput(req.body); }
      catch (error) {
        res.status(error instanceof LiquorInvoiceScannerError ? error.status : 400)
          .json({ error: error instanceof Error ? error.message : "Invoice scan request is invalid." });
        return;
      }
      await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "liquor.purchase.manage",
        async client => { await assertWineShop(client, tenantId, shopId); }
      );
      const apiKey = getConfiguredGeminiApiKey() || "";
      const invoice = await parseLiquorPurchaseInvoice(input, apiKey);
      res.setHeader("Cache-Control", "no-store");
      res.json({ invoice, reviewRequired: true, posted: false });
    } catch (error) {
      if (error instanceof LiquorInvoiceScannerError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/products/scan", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      let input;
      try { input = validateLiquorProductScanInput(req.body); }
      catch (error) { res.status(error instanceof LiquorProductScanError ? error.status : 400).json({ error: error instanceof Error ? error.message : "Product scan request is invalid." }); return; }
      await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "liquor.purchase.manage", async client => { await assertWineShop(client, tenantId, shopId); });
      const items = await parseLiquorProductList(input, getConfiguredGeminiApiKey() || "");
      res.setHeader("Cache-Control", "no-store");
      res.json({ items: items.items, reviewRequired: true, created: false });
    } catch (error) {
      if (error instanceof LiquorProductScanError) { res.status(error.status).json({ error: error.message }); return; }
      next(error);
    }
  });

  router.get("/tenants/:tenantId/shops/:shopId/liquor/products", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (q.length > 100) { res.status(400).json({ error: "Search query is too long." }); return; }
      const result = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "catalog.read", async client => {
        await assertWineShop(client, tenantId, shopId);
        const rows = await client.query<Record<string, unknown>>(
          "SELECT i.id,i.name,i.sku,i.brand,i.purchase_price::text,i.sale_price::text,i.mrp::text,i.wholesale_price::text," +
          "i.is_active,p.volume_ml,p.bottles_per_case,p.pack_description,p.product_category,p.effective_from,p.effective_to " +
          "FROM public.items i JOIN public.liquor_item_profiles p ON p.tenant_id=i.tenant_id AND p.shop_id=i.shop_id AND p.item_id=i.id " +
          "WHERE i.tenant_id=$1 AND i.shop_id=$2 AND i.is_active=true AND ($3='' OR lower(i.name) LIKE '%'||lower($3)||'%' OR lower(i.brand) LIKE '%'||lower($3)||'%' OR lower(coalesce(i.sku,'')) LIKE '%'||lower($3)||'%') " +
          "ORDER BY lower(i.brand),p.volume_ml,lower(i.name) LIMIT 200",
          [tenantId, shopId, q]
        );
        return rows.rows;
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ items: result });
    } catch (error) { next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/products", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      const key = req.get("idempotency-key");
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      if (!key || !IDEMPOTENCY.test(key)) { res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return; }
      let input: ProductInput;
      try { input = parseProduct(req.body); } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Product is invalid." }); return; }
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "catalog.manage", async client => {
        await assertWineShop(client, tenantId, shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()", [tenantId,shopId,key]);
        const reserved = await client.query<{ id: string }>(
          "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT DO NOTHING RETURNING id",
          [tenantId,shopId,key,hash]
        );
        if (!reserved.rows[0]) {
          const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
            "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
            [tenantId,shopId,key]
          );
          const row = prior.rows[0];
          if (row?.request_hash === hash && row.response_status && row.response_body) return { status: row.response_status, body: row.response_body };
          return { status: 409, body: { error: "Idempotency key is already used or processing." } };
        }
        const inserted = await client.query<{ id: string }>(
          "INSERT INTO public.items(tenant_id,shop_id,name,sku,brand,base_unit,purchase_price,sale_price,mrp,wholesale_price,track_stock) " +
          "VALUES($1,$2,$3,$4,$5,'BTL',$6,$7,$8,$9,true) RETURNING id",
          [tenantId,shopId,input.name,input.sku,input.brand,input.purchasePrice,input.salePrice,input.mrp,input.wholesalePrice]
        );
        const itemId = inserted.rows[0]?.id;
        if (!itemId) throw new Error("Liquor product insert failed.");
        await client.query(
          "INSERT INTO public.liquor_item_profiles(tenant_id,shop_id,item_id,volume_ml,base_unit,bottles_per_case,pack_description,product_category,brand_key,product_name_key) " +
          "VALUES($1,$2,$3,$4,'BTL',$5,$6,$7,$8,$9)",
          [tenantId,shopId,itemId,input.volumeMl,input.bottlesPerCase,input.packDescription,input.productCategory,input.brand.toLowerCase(),input.name.toLowerCase()]
        );
        const product = { id: itemId, ...input, baseUnit: "BTL" };
        const body = { product };
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) " +
          "VALUES($1,$2,$3,'liquor.product.created','liquor_product',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,itemId,JSON.stringify(product),randomUUID()]
        );
        await client.query(
          "UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
          [tenantId,shopId,key,JSON.stringify(body)]
        );
        return { status: 201, body };
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") { res.status(409).json({ error: "A product with this SKU or brand/size already exists." }); return; }
      next(error);
    }
  });


  router.post("/tenants/:tenantId/shops/:shopId/liquor/purchases", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      const key = req.get("idempotency-key");
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      if (!key || !IDEMPOTENCY.test(key)) { res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return; }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) { res.status(400).json({ error: "A purchase receipt object is required." }); return; }
      const allowed = new Set(["receiptNumber","receiptDate","supplierPartyId","supplierName","supplierReference","godownId","notes","lines","charges"]);
      if (Object.keys(body).some(k => !allowed.has(k))) { res.status(400).json({ error: "Purchase receipt contains unsupported properties." }); return; }
      const receiptNumber = typeof body.receiptNumber === "string" ? body.receiptNumber.trim() : "";
      const receiptDate = typeof body.receiptDate === "string" ? body.receiptDate : "";
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!receiptNumber || receiptNumber.length > 80 || !isValidLiquorDate(receiptDate)) { res.status(400).json({ error: "Receipt number and valid receipt date are required." }); return; }
      if (!UUID.test(String(body.godownId ?? ""))) { res.status(400).json({ error: "A valid stock location is required." }); return; }
      const linesRaw = body.lines;
      if (!Array.isArray(linesRaw) || linesRaw.length < 1 || linesRaw.length > 100) { res.status(400).json({ error: "At least one and at most 100 purchase lines are required." }); return; }
      const chargesRaw = body.charges ?? [];
      if (!Array.isArray(chargesRaw) || chargesRaw.length > 50) { res.status(400).json({ error: "At most 50 purchase charges are allowed." }); return; }
      const money = (v: unknown, field: string, decimals = 2) => {
        const raw = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
        const re = decimals === 4 ? /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/ : /^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;
        if (!re.test(raw)) throw new TypeError(field + " is invalid.");
        return raw;
      };
      let lines: Array<{ itemId: string; caseQuantity: string; looseBottles: string; rateBasis: "bottle" | "case"; unitRate: string; discountAmount: string; taxComponents: Array<{ ruleId: string; ratePercent?: number; taxCreditable: boolean }> }>;
      let charges: Array<{ category: string; description: string | null; amount: string; allocationMethod: "quantity" | "value" | "equal"; taxTreatment: string; sourceReference: string | null; componentCode: string | null; taxableBase: string | null; ratePercent: string | null }>;
      try {
        lines = linesRaw.map((value, index) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Purchase line " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          const itemId = String(row.itemId ?? "");
          if (Object.keys(row).some(key => !["itemId","caseQuantity","looseBottles","rateBasis","unitRate","discountAmount","taxComponents"].includes(key))) throw new TypeError("Purchase line " + (index + 1) + " contains unsupported properties.");
          if (!UUID.test(itemId)) throw new TypeError("Purchase line " + (index + 1) + " needs a valid liquor product.");
          const caseQuantity = money(row.caseQuantity ?? "0", "Case quantity", 3);
          const looseBottles = money(row.looseBottles ?? "0", "Loose bottle quantity", 3);
          if (Number(caseQuantity) + Number(looseBottles) <= 0 || !Number.isInteger(Number(caseQuantity)) || !Number.isInteger(Number(looseBottles))) throw new TypeError("Case and loose bottle quantities must be whole numbers and total more than zero.");
          if (row.rateBasis !== "bottle" && row.rateBasis !== "case") throw new TypeError("Purchase rate basis must be bottle or case.");
          const rawTaxComponents = row.taxComponents ?? [];
          if (!Array.isArray(rawTaxComponents) || rawTaxComponents.length > 20) throw new TypeError("Purchase line tax selections are invalid.");
          const taxComponents = rawTaxComponents.map((component, componentIndex) => {
            if (!component || typeof component !== "object" || Array.isArray(component)) throw new TypeError("Purchase tax selection " + (componentIndex + 1) + " is invalid.");
            const selection = component as Record<string, unknown>;
            const ratePercent = selection.ratePercent;
            if (Object.keys(selection).some(key => !["ruleId","ratePercent","taxCreditable"].includes(key)) || typeof selection.ruleId !== "string" || (selection.taxCreditable !== undefined && typeof selection.taxCreditable !== "boolean") || (ratePercent !== undefined && (typeof ratePercent !== "number" || !Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 1000))) throw new TypeError("Purchase tax selection " + (componentIndex + 1) + " is invalid.");
            return { ruleId: selection.ruleId, ...(typeof ratePercent === "number" ? { ratePercent } : {}), taxCreditable: selection.taxCreditable === true };
          });
          return { itemId, caseQuantity, looseBottles, rateBasis: row.rateBasis, unitRate: money(row.unitRate, "Purchase rate", 4), discountAmount: money(row.discountAmount ?? "0", "Purchase line discount"), taxComponents };
        });
        charges = chargesRaw.map((value, index) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Purchase charge " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          const category = String(row.category ?? "");
          const allocationMethod = row.allocationMethod;
          const taxTreatment = String(row.taxTreatment ?? "review_required");
          if (!["freight","hamali","loading","unloading","other","tcs","tax"].includes(category)) throw new TypeError("Purchase charge category is invalid.");
          if (!["quantity","value","equal"].includes(String(allocationMethod))) throw new TypeError("Purchase charge allocation must be quantity, value or equal.");
          if (!["creditable","non_creditable","withheld_receivable","informational","review_required"].includes(taxTreatment)) throw new TypeError("Purchase charge tax treatment is invalid.");
          if (category === "tcs" && taxTreatment !== "withheld_receivable") throw new TypeError("TCS must use withheld_receivable tax treatment.");
          const description = row.description == null ? null : String(row.description).trim();
          if (description && description.length > 200) throw new TypeError("Purchase charge description is too long.");
          const sourceReference = row.sourceReference == null ? null : String(row.sourceReference).trim();
          if (sourceReference && sourceReference.length > 120) throw new TypeError("Purchase charge source reference is too long.");
          const componentCode = row.componentCode == null || row.componentCode === "" ? (category === "tcs" ? "TCS" : null) : String(row.componentCode).trim();
          if (componentCode && componentCode.length > 40) throw new TypeError("Tax component code is too long.");
          const taxableBase = row.taxableBase == null || row.taxableBase === "" ? null : money(row.taxableBase, "Taxable base");
          const rateRaw = row.ratePercent == null || row.ratePercent === "" ? null : String(row.ratePercent).trim();
          if (rateRaw !== null && !/^(?:0|[1-9]\d{0,2})(?:\.\d{1,4})?$/.test(rateRaw)) throw new TypeError("Tax rate percentage is invalid.");
          return { category, description, amount: money(row.amount, "Purchase charge"), allocationMethod: allocationMethod as "quantity" | "value" | "equal", taxTreatment, sourceReference, componentCode, taxableBase, ratePercent: rateRaw };
        });
      } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Purchase receipt values are invalid." }); return; }
      const supplierPartyId = body.supplierPartyId == null || body.supplierPartyId === "" ? null : String(body.supplierPartyId);
      if (supplierPartyId && !UUID.test(supplierPartyId)) { res.status(400).json({ error: "Supplier party ID is invalid." }); return; }
      const supplierName = typeof body.supplierName === "string" ? body.supplierName.trim() : "";
      if (supplierName.length > 200) { res.status(400).json({ error: "Supplier name is too long." }); return; }
      const supplierReference = typeof body.supplierReference === "string" ? body.supplierReference.trim() : "";
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      if (supplierReference.length > 120 || notes.length > 2000) { res.status(400).json({ error: "Supplier reference or notes are too long." }); return; }
      const canonical = { receiptNumber, receiptDate, supplierPartyId, supplierName, supplierReference, godownId: body.godownId, notes, lines, charges };
      const hash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "liquor.purchase.manage", async client => {
        await assertWineShop(client, tenantId, shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()", [tenantId,shopId,key]);
        const existingKey = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at>clock_timestamp() FOR UPDATE",
          [tenantId,shopId,key]
        );
        if (existingKey.rows[0]) {
          const row = existingKey.rows[0];
          if (row.request_hash === hash && row.response_status && row.response_body) return { status: row.response_status, body: row.response_body };
          return { status: 409, body: { error: "Idempotency key is already used or processing." } };
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')", [tenantId,shopId,key,hash]);
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,receiptDate,"shared");
        const dateClosed=await rejectClosedLiquorBusinessDate(client,tenantId,shopId,receiptDate,key);
        if(dateClosed)return dateClosed;
        const godown = await client.query<{ id: string }>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId,shopId,body.godownId]);
        if (!godown.rows[0]) return { status: 400, body: { error: "Stock location was not found for this shop." } };
        let supplierSnapshot = supplierName;
        if (supplierPartyId) {
          const supplier = await client.query<{ name: string; party_type: string }>("SELECT name,party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true", [tenantId,shopId,supplierPartyId]);
          if (!supplier.rows[0] || !["supplier","both"].includes(supplier.rows[0].party_type)) return { status: 400, body: { error: "Selected party is not an active supplier." } };
          supplierSnapshot = supplier.rows[0].name;
        }
        const profiles = await client.query<{ item_id: string; bottles_per_case: number; brand: string; name: string; product_category: string | null }>(
          "SELECT p.item_id,p.bottles_per_case,p.product_category,i.brand,i.name FROM public.liquor_item_profiles p JOIN public.items i ON i.tenant_id=p.tenant_id AND i.shop_id=p.shop_id AND i.id=p.item_id WHERE p.tenant_id=$1 AND p.shop_id=$2 AND p.item_id=ANY($3::uuid[]) AND i.is_active=true",
          [tenantId,shopId,lines.map(x=>x.itemId)]
        );
        const profileMap = new Map(profiles.rows.map(x=>[x.item_id,x]));
        if (profileMap.size !== new Set(lines.map(x=>x.itemId)).size) return { status: 400, body: { error: "Every purchase line must reference an active Wine Shop product." } };
        const taxSettings = await client.query<{ setting_value: unknown }>("SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key=$3", [tenantId,shopId,"liquor_tax_rules"]);
        const purchaseRules = readCloudLiquorTaxRules(taxSettings.rows[0]?.setting_value);
        const prepared = lines.map(line => {
          const profile = profileMap.get(line.itemId)!;
          const received = Number(line.caseQuantity) * Number(profile.bottles_per_case) + Number(line.looseBottles);
          const grossLineCost = line.rateBasis === "case"
            ? Number(line.caseQuantity) * Number(line.unitRate) + Number(line.looseBottles) * Number(line.unitRate) / Number(profile.bottles_per_case)
            : received * Number(line.unitRate);
          const roundedGross = Number(grossLineCost.toFixed(2));
          const discountAmount = Number(line.discountAmount);
          const discounted = applyLiquorPurchaseDiscount(roundedGross, discountAmount);
          const lineCost = discounted.lineCost;
          const taxSnapshot = calculateLiquorPurchaseTax(lineCost, line.taxComponents, purchaseRules, profile.product_category || "liquor", receiptDate);
          return { ...line, profile, received, grossLineCost: roundedGross, discountAmount, lineCost, taxSnapshot };
        });
        const grossSubtotal = Number(prepared.reduce((sum,line)=>sum+line.grossLineCost,0).toFixed(2));
        const discountTotal = Number(prepared.reduce((sum,line)=>sum+line.discountAmount,0).toFixed(2));
        const subtotal = Number(prepared.reduce((sum,line)=>sum+line.lineCost,0).toFixed(2));
        const lineTaxTotal = Number(prepared.reduce((sum,line)=>sum+line.taxSnapshot.taxTotal,0).toFixed(2));
        const embeddedTaxTotal = Number(prepared.reduce((sum,line)=>sum+line.taxSnapshot.embeddedTaxTotal,0).toFixed(2));
        const separatelyCollectedTaxTotal = Number(prepared.reduce((sum,line)=>sum+line.taxSnapshot.separatelyCollectedTaxTotal,0).toFixed(2));
        const lineTcsTotal = Number(prepared.reduce((sum,line)=>sum+line.taxSnapshot.tcsTotal,0).toFixed(2));
        const nonCreditableTaxTotal = Number(prepared.reduce((sum,line)=>sum+line.taxSnapshot.nonCreditableTaxTotal,0).toFixed(2));
        const totalQuantity = prepared.reduce((sum,line)=>sum+line.received,0);
        const totalValue = prepared.reduce((sum,line)=>sum+line.lineCost,0);
        const allocated = charges.map(charge => {
          const amountValue = Number(charge.amount);
          const eligible = charge.taxTreatment === "non_creditable";
          const allocations = prepared.map(line => {
            const share = charge.allocationMethod === "equal"
              ? amountValue / prepared.length
              : charge.allocationMethod === "quantity"
                ? amountValue * line.received / totalQuantity
                : totalValue > 0 ? amountValue * line.lineCost / totalValue : amountValue / prepared.length;
            return Number(share.toFixed(2));
          });
          const drift = Number((amountValue - allocations.reduce((a,b)=>a+b,0)).toFixed(2));
          allocations[0] = Number((allocations[0] + drift).toFixed(2));
          return { ...charge, allocations, includeInLandedCost: eligible };
        });
        const { chargesTotal, taxTotal } = summarizeLiquorPurchaseCharges(charges);
        const grandTotal = Number((subtotal+separatelyCollectedTaxTotal+chargesTotal).toFixed(2));
        const receiptInsert = await client.query<{ id: string }>(
          "INSERT INTO public.liquor_purchase_receipts(tenant_id,shop_id,receipt_number,receipt_date,supplier_party_id,supplier_name_snapshot,supplier_reference,status,subtotal,charges_total,tax_total,line_tax_total,embedded_tax_total,separately_collected_tax_total,line_tcs_total,non_creditable_tax_total,grand_total,notes,created_by,posted_at) " +
          "VALUES($1,$2,$3,$4,$5,$6,$7,'posted',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,now()) RETURNING id",
          [tenantId,shopId,receiptNumber,receiptDate,supplierPartyId,supplierSnapshot,supplierReference||null,subtotal.toFixed(2),chargesTotal.toFixed(2),taxTotal.toFixed(2),lineTaxTotal.toFixed(2),embeddedTaxTotal.toFixed(2),separatelyCollectedTaxTotal.toFixed(2),lineTcsTotal.toFixed(2),nonCreditableTaxTotal.toFixed(2),grandTotal.toFixed(2),notes||null,userId]
        );
        const receiptId = receiptInsert.rows[0]?.id;
        if (!receiptId) throw new Error("Purchase receipt could not be created.");
        if (supplierPartyId) {
          await client.query(
            "INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,'purchase_invoice',0,$5,$6,'liquor_purchase_receipt',$7,$8,$9)",
            [tenantId,shopId,supplierPartyId,receiptDate,grandTotal.toFixed(2),(-grandTotal).toFixed(2),receiptId,"Liquor purchase receipt "+receiptNumber,userId]
          );
        }
        for (const charge of allocated) {
          await client.query(
            "INSERT INTO public.liquor_purchase_charges(tenant_id,shop_id,receipt_id,charge_category,description,amount,allocation_method,tax_treatment,source_reference,component_code,taxable_base,rate_percent) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
            [tenantId,shopId,receiptId,charge.category,charge.description,charge.amount,charge.allocationMethod,charge.taxTreatment,charge.sourceReference,charge.componentCode,charge.taxableBase,charge.ratePercent]
          );
        }
        const lineResults = [];
        for (let index=0; index<prepared.length; index++) {
          const line = prepared[index]!;
          const chargeAllocation = allocated.map(charge=>({ category:charge.category, amount:charge.allocations[index], taxTreatment:charge.taxTreatment, includeInLandedCost:charge.includeInLandedCost }));
          const landedCharge = allocated.filter(x=>x.includeInLandedCost).reduce((sum,x)=>sum+x.allocations[index],0);
          const landed = Number(((line.lineCost+line.taxSnapshot.nonCreditableTaxTotal+landedCharge)/line.received).toFixed(4));
          const lineInsert = await client.query<{ id: string }>(
            "INSERT INTO public.liquor_purchase_lines(tenant_id,shop_id,receipt_id,item_id,case_quantity,loose_bottles,bottles_per_case_snapshot,received_bottles,rate_basis,unit_rate,discount_amount,line_cost,landed_cost_per_bottle,allocation_snapshot,tax_snapshot) " +
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb) RETURNING id",
            [tenantId,shopId,receiptId,line.itemId,line.caseQuantity,line.looseBottles,line.profile.bottles_per_case,line.received,line.rateBasis,line.unitRate,line.discountAmount.toFixed(2),line.lineCost.toFixed(2),landed.toFixed(4),JSON.stringify(chargeAllocation),JSON.stringify(line.taxSnapshot)]
          );
          const lineId = lineInsert.rows[0]?.id;
          if (!lineId) throw new Error("Purchase line could not be created.");
          await client.query(
            "INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,$5) " +
            "ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO UPDATE SET quantity=public.stock_balances.quantity+EXCLUDED.quantity,updated_at=now()",
            [tenantId,shopId,line.itemId,body.godownId,line.received]
          );
          await client.query(
            "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) " +
            "VALUES($1,$2,$3,$4,NULL,'purchase',$5,'BTL','liquor_purchase_receipt',$6,$7,$8,($10::date::timestamp AT TIME ZONE (SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2)),$9,'Liquor purchase inward')",
            [tenantId,shopId,line.itemId,body.godownId,line.received,receiptId,lineId,landed.toFixed(4),userId,receiptDate]
          );
          lineResults.push({ id:lineId,itemId:line.itemId,receivedBottles:line.received,grossLineCost:line.grossLineCost,discountAmount:line.discountAmount,lineCost:line.lineCost,landedCostPerBottle:landed,taxSnapshot:line.taxSnapshot });
        }
        const responseBody = { receipt: { id:receiptId,receiptNumber,receiptDate,status:"posted",grossSubtotal:grossSubtotal.toFixed(2),discountTotal:discountTotal.toFixed(2),subtotal:subtotal.toFixed(2),chargesTotal:chargesTotal.toFixed(2),taxTotal:taxTotal.toFixed(2),lineTaxTotal:lineTaxTotal.toFixed(2),embeddedTaxTotal:embeddedTaxTotal.toFixed(2),separatelyCollectedTaxTotal:separatelyCollectedTaxTotal.toFixed(2),lineTcsTotal:lineTcsTotal.toFixed(2),nonCreditableTaxTotal:nonCreditableTaxTotal.toFixed(2),grandTotal:grandTotal.toFixed(2),lines:lineResults } };
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.purchase.posted','liquor_purchase_receipt',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,receiptId,JSON.stringify(responseBody),randomUUID()]
        );
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3", [tenantId,shopId,key,JSON.stringify(responseBody)]);
        return { status:201,body:responseBody };
      });
      res.setHeader("Cache-Control","no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") { res.status(409).json({ error: "Receipt number or idempotency key already exists." }); return; }
      next(error);
    }
  });

  router.patch("/tenants/:tenantId/shops/:shopId/liquor/products/:itemId", async (req, res, next) => {
    try {
      const { tenantId, shopId, itemId } = req.params;
      const key = req.get("idempotency-key");
      if (!UUID.test(tenantId) || !UUID.test(shopId) || !UUID.test(itemId)) { res.status(400).json({ error: "Valid tenant, shop and item IDs are required." }); return; }
      if (!key || !IDEMPOTENCY.test(key)) { res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return; }
      let input: ProductInput;
      try { input = parseProduct(req.body, true); } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Product is invalid." }); return; }
      if (!Object.keys(req.body as object).length) { res.status(400).json({ error: "At least one product field is required." }); return; }
      const userId = String(res.locals.cloudUserId);
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "catalog.manage", async client => {
        await assertWineShop(client, tenantId, shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()", [tenantId,shopId,key]);
        const reserved = await client.query<{ id: string }>(
          "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT DO NOTHING RETURNING id",
          [tenantId,shopId,key,hash]
        );
        if (!reserved.rows[0]) {
          const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
            "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
            [tenantId,shopId,key]
          );
          const row = prior.rows[0];
          if (row?.request_hash === hash && row.response_status && row.response_body) return { status: row.response_status, body: row.response_body };
          return { status: 409, body: { error: "Idempotency key is already used or processing." } };
        }
        const existing = await client.query<Record<string, unknown>>(
          "SELECT i.id,i.name,i.brand,i.sku,i.purchase_price::text,i.sale_price::text,i.mrp::text,i.wholesale_price::text,p.volume_ml,p.bottles_per_case,p.pack_description,p.product_category " +
          "FROM public.items i JOIN public.liquor_item_profiles p ON p.tenant_id=i.tenant_id AND p.shop_id=i.shop_id AND p.item_id=i.id " +
          "WHERE i.tenant_id=$1 AND i.shop_id=$2 AND i.id=$3 AND i.is_active=true FOR UPDATE OF i,p",
          [tenantId,shopId,itemId]
        );
        const before = existing.rows[0];
        if (!before) return { status: 404, body: { error: "Liquor product was not found." } };
        const current = {
          name: String(before.name), brand: String(before.brand), volumeMl: Number(before.volume_ml),
          bottlesPerCase: Number(before.bottles_per_case), productCategory: before.product_category as string | null,
          packDescription: before.pack_description as string | null, sku: before.sku as string | null,
          purchasePrice: String(before.purchase_price), salePrice: String(before.sale_price),
          mrp: before.mrp === null ? null : String(before.mrp), wholesalePrice: before.wholesale_price === null ? null : String(before.wholesale_price)
        };
        const merged = { ...current, ...Object.fromEntries(Object.entries(req.body as Record<string, unknown>).filter(([k]) => k in current)) };
        const updated = parseProduct(merged);
        const conversionChanged = updated.volumeMl !== current.volumeMl || updated.bottlesPerCase !== current.bottlesPerCase;
        if (conversionChanged) {
          const history = await client.query<{ exists: boolean }>(
            "SELECT (EXISTS(SELECT 1 FROM public.liquor_purchase_lines WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3) OR " +
            "EXISTS(SELECT 1 FROM public.liquor_rate_card_lines WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3) OR " +
            "EXISTS(SELECT 1 FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3)) AS exists",
            [tenantId,shopId,itemId]
          );
          if (history.rows[0]?.exists) return { status: 409, body: { error: "Bottle volume and case conversion cannot change after stock or transaction history exists. Create a new product variant." } };
        }
        await client.query(
          "UPDATE public.items SET name=$4,sku=$5,brand=$6,purchase_price=$7,sale_price=$8,mrp=$9,wholesale_price=$10,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",
          [tenantId,shopId,itemId,updated.name,updated.sku,updated.brand,updated.purchasePrice,updated.salePrice,updated.mrp,updated.wholesalePrice]
        );
        await client.query(
          "UPDATE public.liquor_item_profiles SET volume_ml=$4,bottles_per_case=$5,pack_description=$6,product_category=$7,brand_key=$8,product_name_key=$9 WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3",
          [tenantId,shopId,itemId,updated.volumeMl,updated.bottlesPerCase,updated.packDescription,updated.productCategory,updated.brand.toLowerCase(),updated.name.toLowerCase()]
        );
        const product = { id: itemId, ...updated, baseUnit: "BTL" };
        const responseBody = { product };
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.product.updated','liquor_product',$4,$5::jsonb,$6::jsonb,$7)",
          [tenantId,shopId,userId,itemId,JSON.stringify(current),JSON.stringify(product),randomUUID()]
        );
        await client.query(
          "UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
          [tenantId,shopId,key,JSON.stringify(responseBody)]
        );
        return { status: 200, body: responseBody };
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") { res.status(409).json({ error: "Another Wine Shop product already uses this brand, name and volume." }); return; }
      next(error);
    }
  });


  router.get("/tenants/:tenantId/shops/:shopId/liquor/rate-cards", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const partyId = typeof req.query.partyId === "string" ? req.query.partyId : "";
      if (partyId && !UUID.test(partyId)) { res.status(400).json({ error: "Party ID is invalid." }); return; }
      const result = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "catalog.read", async client => {
        await assertWineShop(client, tenantId, shopId);
        const cards = await client.query<Record<string, unknown>>(
          "SELECT c.id,c.party_id,c.name,c.effective_from,c.effective_to,c.is_active,c.created_at,p.name AS party_name," +
          "l.id AS line_id,l.item_id,i.name AS product_name,l.rate_basis,l.unit_rate::text AS unit_rate,l.bottles_per_case_snapshot " +
          "FROM public.liquor_rate_cards c LEFT JOIN public.parties p ON p.tenant_id=c.tenant_id AND p.shop_id=c.shop_id AND p.id=c.party_id " +
          "LEFT JOIN public.liquor_rate_card_lines l ON l.tenant_id=c.tenant_id AND l.shop_id=c.shop_id AND l.rate_card_id=c.id " +
          "LEFT JOIN public.items i ON i.tenant_id=l.tenant_id AND i.shop_id=l.shop_id AND i.id=l.item_id " +
          "WHERE c.tenant_id=$1 AND c.shop_id=$2 AND ($3='' OR c.party_id=$3::uuid) " +
          "ORDER BY c.effective_from DESC,c.created_at DESC,l.id ASC LIMIT 2000",
          [tenantId,shopId,partyId]
        );
        const grouped = new Map<string, Record<string, unknown>>();
        for (const row of cards.rows) {
          const id = String(row.id);
          let card = grouped.get(id);
          if (!card) {
            card = { id, party_id: row.party_id, party_name: row.party_name, name: row.name, effective_from: row.effective_from,
              effective_to: row.effective_to, is_active: row.is_active, created_at: row.created_at, lines: [] as Array<Record<string, unknown>> };
            grouped.set(id, card);
          }
          if (row.line_id) (card.lines as Array<Record<string, unknown>>).push({
            id: row.line_id, item_id: row.item_id, product_name: row.product_name, rate_basis: row.rate_basis,
            unit_rate: row.unit_rate, bottles_per_case_snapshot: row.bottles_per_case_snapshot
          });
        }
        return Array.from(grouped.values());
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ items: result });
    } catch (error) { next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/rate-cards/:rateCardId/deactivate", async (req,res,next) => {
    try {
      const {tenantId,shopId,rateCardId}=req.params;
      const body=req.body as Record<string,unknown>|null;
      const reason=typeof body?.reason==="string"?body.reason.trim():"";
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(rateCardId)){res.status(400).json({error:"Valid tenant, shop and rate card IDs are required."});return;}
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>k!=="reason")||reason.length<5||reason.length>500){res.status(400).json({error:"A deactivation reason of 5 to 500 characters is required."});return;}
      const userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"liquor.rate_card.manage",async client=>{
        await assertWineShop(client,tenantId,shopId);
        const current=await client.query<Record<string,unknown>>("SELECT id,name,party_id,effective_from,effective_to,is_active FROM public.liquor_rate_cards WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,rateCardId]);
        const card=current.rows[0];
        if(!card)return{status:404,body:{error:"Rate card was not found in this shop."}};
        if(card.is_active!==true)return{status:200,body:{rateCard:{id:rateCardId,isActive:false,alreadyInactive:true}}};
        await client.query("UPDATE public.liquor_rate_cards SET is_active=false WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,rateCardId]);
        const after={...card,is_active:false,deactivation_reason:reason};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9)",[tenantId,shopId,userId,"liquor.rate_card.deactivated","liquor_rate_card",rateCardId,JSON.stringify(card),JSON.stringify(after),randomUUID()]);
        return{status:200,body:{rateCard:{id:rateCardId,isActive:false}}};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/rate-cards", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      const key = req.get("idempotency-key");
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      if (!key || !IDEMPOTENCY.test(key)) { res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return; }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) { res.status(400).json({ error: "A rate card object is required." }); return; }
      const allowed = new Set(["name","partyId","effectiveFrom","effectiveTo","lines"]);
      if (Object.keys(body).some(k=>!allowed.has(k))) { res.status(400).json({ error: "Rate card contains unsupported properties." }); return; }
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const effectiveFrom = typeof body.effectiveFrom === "string" ? body.effectiveFrom : "";
      const effectiveTo = body.effectiveTo == null || body.effectiveTo === "" ? null : typeof body.effectiveTo === "string" ? body.effectiveTo : "invalid";
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!name || name.length>120 || !isValidLiquorDate(effectiveFrom) ||
          (effectiveTo !== null && (!isValidLiquorDate(effectiveTo) || effectiveTo<effectiveFrom))) {
        res.status(400).json({ error: "Rate card name and effective dates are invalid." }); return;
      }
      const partyId = body.partyId == null || body.partyId === "" ? null : String(body.partyId);
      if (partyId && !UUID.test(partyId)) { res.status(400).json({ error: "Party ID is invalid." }); return; }
      if (!Array.isArray(body.lines) || body.lines.length<1 || body.lines.length>200) { res.status(400).json({ error: "At least one and at most 200 rate lines are required." }); return; }
      let lines: Array<{itemId:string;rateBasis:"bottle"|"case";unitRate:string}>;
      try {
        lines = body.lines.map((value,index)=>{
          if (!value || typeof value!=="object" || Array.isArray(value)) throw new TypeError("Rate line "+(index+1)+" is invalid.");
          const row=value as Record<string,unknown>, itemId=String(row.itemId??"");
          if (!UUID.test(itemId)) throw new TypeError("Rate line "+(index+1)+" needs a valid liquor product.");
          if (row.rateBasis!=="bottle" && row.rateBasis!=="case") throw new TypeError("Rate basis must be bottle or case.");
          const raw=typeof row.unitRate==="number"?String(row.unitRate):typeof row.unitRate==="string"?row.unitRate.trim():"";
          if (!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(raw)) throw new TypeError("Rate line "+(index+1)+" has an invalid rate.");
          return {itemId,rateBasis:row.rateBasis,unitRate:raw};
        });
      } catch(error) { res.status(400).json({error:error instanceof Error?error.message:"Rate lines are invalid."});return; }
      const canonical={name,partyId,effectiveFrom,effectiveTo,lines};
      const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
      const userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"liquor.rate_card.manage",async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
        if(prior.rows[0]){
          const row=prior.rows[0];
          if(row.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')",[tenantId,shopId,key,hash]);
        if(partyId){
          const party=await client.query<{party_type:string}>("SELECT party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",[tenantId,shopId,partyId]);
          if(!party.rows[0]||!["customer","both"].includes(party.rows[0].party_type))return{status:400,body:{error:"Rate card party must be an active customer or wholesale party."}};
        }
        const profiles=await client.query<{item_id:string;bottles_per_case:number}>(
          "SELECT item_id,bottles_per_case FROM public.liquor_item_profiles WHERE tenant_id=$1 AND shop_id=$2 AND item_id=ANY($3::uuid[])",[tenantId,shopId,lines.map(x=>x.itemId)]);
        const map=new Map(profiles.rows.map(x=>[x.item_id,x.bottles_per_case]));
        if(map.size!==new Set(lines.map(x=>x.itemId)).size)return{status:400,body:{error:"Every rate line must reference a Wine Shop product."}};
        const card=await client.query<{id:string}>(
          "INSERT INTO public.liquor_rate_cards(tenant_id,shop_id,party_id,name,effective_from,effective_to,is_active) VALUES($1,$2,$3,$4,$5,$6,true) RETURNING id",
          [tenantId,shopId,partyId,name,effectiveFrom,effectiveTo]);
        const cardId=card.rows[0]?.id;if(!cardId)throw new Error("Rate card could not be created.");
        const saved=[];
        for(const line of lines){
          const snapshot=line.rateBasis==="case"?map.get(line.itemId)!:null;
          const row=await client.query<{id:string}>(
            "INSERT INTO public.liquor_rate_card_lines(tenant_id,shop_id,rate_card_id,item_id,rate_basis,unit_rate,bottles_per_case_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
            [tenantId,shopId,cardId,line.itemId,line.rateBasis,line.unitRate,snapshot]);
          saved.push({...line,id:row.rows[0]?.id,bottlesPerCaseSnapshot:snapshot});
        }
        const responseBody={rateCard:{id:cardId,name,partyId,effectiveFrom,effectiveTo,lines:saved}};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.rate_card.created','liquor_rate_card',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,cardId,JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:201,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if((error as {code?:string}).code==="23505"){res.status(409).json({error:"Rate card or product rate already exists."});return;}next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/counter-sales", async (req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params,key=req.get("idempotency-key");
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const body=req.body as Record<string,unknown>|null;
      if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A counter sale object is required."});return;}
      const allowed=new Set(["saleNumber","businessDate","shiftName","godownId","lines"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Counter sale contains unsupported properties."});return;}
      const saleNumber=typeof body.saleNumber==="string"?body.saleNumber.trim():"";
      const businessDate=typeof body.businessDate==="string"?body.businessDate:"";
      const datePattern=/^\d{4}-\d{2}-\d{2}$/;
      if(!saleNumber||saleNumber.length>80||!isValidLiquorDate(businessDate)){res.status(400).json({error:"Sale number and business date are required."});return;}
      if(!UUID.test(String(body.godownId??""))){res.status(400).json({error:"A valid stock location is required."});return;}
      const shiftName=typeof body.shiftName==="string"?body.shiftName.trim():"DAY";
      if(!shiftName||shiftName.length>60){res.status(400).json({error:"Shift name is invalid."});return;}
      if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>200){res.status(400).json({error:"At least one and at most 200 counter sale lines are required."});return;}
      let lines:Array<{itemId:string;bottleQuantity:string;unitRate:string;paymentMode:"cash"|"upi"|"card"|"other"}>;
      try{
        lines=body.lines.map((value,index)=>{
          if(!value||typeof value!=="object"||Array.isArray(value))throw new TypeError("Counter sale line "+(index+1)+" is invalid.");
          const row=value as Record<string,unknown>,itemId=String(row.itemId??"");
          if(!UUID.test(itemId))throw new TypeError("Counter sale line "+(index+1)+" needs a valid product.");
          const qty=typeof row.bottleQuantity==="number"?String(row.bottleQuantity):typeof row.bottleQuantity==="string"?row.bottleQuantity.trim():"";
          const rate=typeof row.unitRate==="number"?String(row.unitRate):typeof row.unitRate==="string"?row.unitRate.trim():"";
          if(!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/.test(qty)||Number(qty)<=0)throw new TypeError("Bottle quantity must be greater than zero.");
          if(!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(rate))throw new TypeError("Counter sale rate is invalid.");
          if(!["cash","upi","card","other"].includes(String(row.paymentMode)))throw new TypeError("Payment mode must be cash, UPI, card or other.");
          return{itemId,bottleQuantity:qty,unitRate:rate,paymentMode:row.paymentMode as "cash"|"upi"|"card"|"other"};
        });
      }catch(error){res.status(400).json({error:error instanceof Error?error.message:"Counter sale lines are invalid."});return;}
      const canonical={saleNumber,businessDate,shiftName,godownId:body.godownId,lines};
      const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"liquor.counter_sale.create",async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
        if(prior.rows[0]){
          const row=prior.rows[0];if(row.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')",[tenantId,shopId,key,hash]);
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,businessDate,"shared");
        const dateClosed=await rejectClosedLiquorBusinessDate(client,tenantId,shopId,businessDate,key);
        if(dateClosed)return dateClosed;
        const godown=await client.query<{id:string}>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,body.godownId]);
        if(!godown.rows[0])return{status:400,body:{error:"Stock location was not found for this shop."}};
        const profiles=await client.query<{item_id:string;product_type:string}>(
          "SELECT p.item_id,COALESCE(NULLIF(p.product_category,''),NULLIF(i.category,''),'') AS product_type FROM public.liquor_item_profiles p JOIN public.items i ON i.tenant_id=p.tenant_id AND i.shop_id=p.shop_id AND i.id=p.item_id WHERE p.tenant_id=$1 AND p.shop_id=$2 AND p.item_id=ANY($3::uuid[])",
          [tenantId,shopId,lines.map(x=>x.itemId)]);
        const profileMap=new Map(profiles.rows.map(x=>[x.item_id,x]));
        if(profileMap.size!==new Set(lines.map(x=>x.itemId)).size)return{status:400,body:{error:"Every counter sale line must reference a Wine Shop product."}};
        const taxSettings=await client.query<{setting_value:unknown}>(
          "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key='liquor_tax_rules'",
          [tenantId,shopId]);
        const taxRules=readCloudLiquorTaxRules(taxSettings.rows[0]?.setting_value);
        const preparedLines=lines.map(line=>{
          const baseAmount=Number((Number(line.bottleQuantity)*Number(line.unitRate)).toFixed(2));
          const tax=calculateLiquorSaleTax(baseAmount,taxRules,{
            transaction:"counter_sale",productType:profileMap.get(line.itemId)?.product_type??"",
            date:businessDate,buyerUse:"personal_retail"
          });
          return{...line,baseAmount,tax,totalAmount:tax.totalAmount};
        });
        const required=new Map<string,number>();for(const line of lines)required.set(line.itemId,(required.get(line.itemId)??0)+Number(line.bottleQuantity));
        const balances=new Map<string,number>();
        for(const [itemId,qty] of required){
          const stock=await client.query<{quantity:string}>(
            "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",
            [tenantId,shopId,itemId,body.godownId]);
          const available=Number(stock.rows[0]?.quantity??0);balances.set(itemId,available);
          if(available<qty)return{status:409,body:{error:"Insufficient bottle stock for one or more counter sale items.",itemId,available:available.toFixed(3),required:qty.toFixed(3)}};
        }
        const cash=Number(preparedLines.filter(x=>x.paymentMode==="cash").reduce((s,x)=>s+x.totalAmount,0).toFixed(2));
        const upi=Number(preparedLines.filter(x=>x.paymentMode==="upi").reduce((s,x)=>s+x.totalAmount,0).toFixed(2));
        const card=Number(preparedLines.filter(x=>x.paymentMode==="card").reduce((s,x)=>s+x.totalAmount,0).toFixed(2));
        const other=Number(preparedLines.filter(x=>x.paymentMode==="other").reduce((s,x)=>s+x.totalAmount,0).toFixed(2));
        const taxTotal=Number(preparedLines.reduce((s,x)=>s+x.tax.breakdown.totalTax,0).toFixed(2));
        const embeddedTaxTotal=Number(preparedLines.reduce((s,x)=>s+x.tax.breakdown.embeddedTax,0).toFixed(2));
        const taxToCollectTotal=Number(preparedLines.reduce((s,x)=>s+x.tax.taxToCollect,0).toFixed(2));
        const total=Number((cash+upi+card+other).toFixed(2));
        const sale=await client.query<{id:string}>(
          "INSERT INTO public.liquor_counter_sales(tenant_id,shop_id,sale_number,business_date,shift_name,status,cash_total,upi_total,card_total,other_total,grand_total,tax_total,embedded_tax_total,created_by) VALUES($1,$2,$3,$4,$5,'posted',$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id",
          [tenantId,shopId,saleNumber,businessDate,shiftName,cash.toFixed(2),upi.toFixed(2),card.toFixed(2),other.toFixed(2),total.toFixed(2),taxTotal.toFixed(2),embeddedTaxTotal.toFixed(2),userId]);
        const saleId=sale.rows[0]?.id;if(!saleId)throw new Error("Counter sale could not be posted.");
        const saved=[];
        for(const line of preparedLines){
          const lineTotal=line.totalAmount;
          const inserted=await client.query<{id:string}>(
            "INSERT INTO public.liquor_counter_sale_lines(tenant_id,shop_id,counter_sale_id,item_id,bottle_quantity,unit_rate,line_total,payment_mode,tax_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING id",
            [tenantId,shopId,saleId,line.itemId,line.bottleQuantity,line.unitRate,lineTotal.toFixed(2),line.paymentMode,JSON.stringify(line.tax.breakdown)]);
          const lineId=inserted.rows[0]?.id;if(!lineId)throw new Error("Counter sale line could not be created.");
          await client.query(
            "UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
            [tenantId,shopId,line.itemId,body.godownId,line.bottleQuantity]);
          const cost = await client.query<{ unit_cost: string }>(
            "SELECT COALESCE((SELECT landed_cost_per_bottle FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id WHERE pl.tenant_id=$1 AND pl.shop_id=$2 AND pl.item_id=$3 AND pr.status='posted' ORDER BY pr.receipt_date DESC,pr.created_at DESC LIMIT 1),0)::numeric(18,4)::text AS unit_cost",
            [tenantId,shopId,line.itemId]);
          await client.query(
            "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,'sale',$5,'BTL','liquor_counter_sale',$6,$7,$8,($10::date::timestamp AT TIME ZONE (SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2)),$9,'Liquor counter sale')",
            [tenantId,shopId,line.itemId,body.godownId,(-Number(line.bottleQuantity)).toFixed(3),saleId,lineId,cost.rows[0]?.unit_cost??"0",userId,businessDate]);
          saved.push({id:lineId,itemId:line.itemId,bottleQuantity:line.bottleQuantity,unitRate:line.unitRate,baseAmount:line.baseAmount.toFixed(2),taxTotal:line.tax.breakdown.totalTax.toFixed(2),taxToCollect:line.tax.taxToCollect.toFixed(2),lineTotal:lineTotal.toFixed(2),paymentMode:line.paymentMode,taxSnapshot:line.tax.breakdown});
        }
        const responseBody={sale:{id:saleId,saleNumber,businessDate,shiftName,cashTotal:cash.toFixed(2),upiTotal:upi.toFixed(2),cardTotal:card.toFixed(2),otherTotal:other.toFixed(2),taxTotal:taxTotal.toFixed(2),taxToCollectTotal:taxToCollectTotal.toFixed(2),embeddedTaxTotal:embeddedTaxTotal.toFixed(2),grandTotal:total.toFixed(2),lines:saved}};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.counter_sale.posted','liquor_counter_sale',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,saleId,JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:201,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if((error as {code?:string}).code==="23505"){res.status(409).json({error:"Counter sale number or idempotency key already exists."});return;}next(error);}
  });



  router.post("/tenants/:tenantId/shops/:shopId/liquor/wholesale-sales",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params,key=req.get("idempotency-key");
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const body=req.body as Record<string,unknown>|null;
      if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A wholesale sale object is required."});return;}
      const allowed=new Set(["invoiceNumber","invoiceDate","partyId","rateCardId","godownId","notes","lines"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Wholesale sale contains unsupported properties."});return;}
      const invoiceNumber=typeof body.invoiceNumber==="string"?body.invoiceNumber.trim():"";
      const invoiceDate=typeof body.invoiceDate==="string"?body.invoiceDate:"";
      if(!invoiceNumber||invoiceNumber.length>80||!isValidLiquorDate(invoiceDate)){res.status(400).json({error:"Invoice number and date are required."});return;}
      const partyId=String(body.partyId??"");
      if(!UUID.test(partyId)||!UUID.test(String(body.godownId??""))){res.status(400).json({error:"A valid wholesale party and stock location are required."});return;}
      const rateCardId=body.rateCardId==null||body.rateCardId===""?null:String(body.rateCardId);
      if(rateCardId&&!UUID.test(rateCardId)){res.status(400).json({error:"Rate card ID is invalid."});return;}
      const notes=typeof body.notes==="string"?body.notes.trim():"";
      if(notes.length>2000){res.status(400).json({error:"Invoice notes are too long."});return;}
      if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>200){res.status(400).json({error:"At least one and at most 200 wholesale lines are required."});return;}
      let lines:Array<{itemId:string;caseQuantity:string;looseBottles:string;rateBasis:"bottle"|"case";unitRate:string|null;overrideReason:string|null}>;
      try{
        lines=body.lines.map((value,index)=>{
          if(!value||typeof value!=="object"||Array.isArray(value))throw new TypeError("Wholesale line "+(index+1)+" is invalid.");
          const row=value as Record<string,unknown>,itemId=String(row.itemId??"");
          if(!UUID.test(itemId))throw new TypeError("Wholesale line "+(index+1)+" needs a valid product.");
          const qty=(v:unknown)=>typeof v==="number"?String(v):typeof v==="string"?v.trim():"";
          const cases=qty(row.caseQuantity??"0"),loose=qty(row.looseBottles??"0");
          if(!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/.test(cases)||!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/.test(loose)||Number(cases)+Number(loose)<=0||!Number.isInteger(Number(cases))||!Number.isInteger(Number(loose)))throw new TypeError("Wholesale case and loose bottle quantities must be whole numbers and total more than zero.");
          if(row.rateBasis!=="bottle"&&row.rateBasis!=="case")throw new TypeError("Wholesale rate basis must be bottle or case.");
          let unitRate:string|null=null;
          if(row.unitRate!==undefined&&row.unitRate!==null&&row.unitRate!==""){
            unitRate=qty(row.unitRate);if(!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(unitRate))throw new TypeError("Wholesale unit rate is invalid.");
          }
          const overrideReason=row.overrideReason==null?null:String(row.overrideReason).trim();
          if(overrideReason&&overrideReason.length>300)throw new TypeError("Rate override reason is too long.");
          return{itemId,caseQuantity:cases,looseBottles:loose,rateBasis:row.rateBasis,unitRate,overrideReason};
        });
      }catch(error){res.status(400).json({error:error instanceof Error?error.message:"Wholesale lines are invalid."});return;}
      const canonical={invoiceNumber,invoiceDate,partyId,rateCardId,godownId:body.godownId,notes,lines};
      const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"sales.create",async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
        if(prior.rows[0]){
          const row=prior.rows[0];if(row.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')",[tenantId,shopId,key,hash]);
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,invoiceDate,"shared");
        const dateClosed=await rejectClosedLiquorBusinessDate(client,tenantId,shopId,invoiceDate,key);
        if(dateClosed)return dateClosed;
        const party=await client.query<{name:string;party_type:string;gstin:string}>(
          "SELECT name,party_type,gstin FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",[tenantId,shopId,partyId]);
        if(!party.rows[0]||!["customer","both"].includes(party.rows[0].party_type))return{status:400,body:{error:"Selected party is not an active customer/wholesale party."}};
        const godown=await client.query<{id:string}>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,body.godownId]);
        if(!godown.rows[0])return{status:400,body:{error:"Stock location was not found for this shop."}};
        let selectedCardId=rateCardId;
        if(selectedCardId){
          const card=await client.query<{id:string;party_id:string|null}>(
            "SELECT id,party_id FROM public.liquor_rate_cards WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true AND effective_from<=$4::date AND (effective_to IS NULL OR effective_to>=$4::date)",
            [tenantId,shopId,selectedCardId,invoiceDate]);
          if(!card.rows[0]||(card.rows[0].party_id!==null&&card.rows[0].party_id!==partyId))return{status:400,body:{error:"Selected rate card is not active for this party and invoice date."}};
        }else{
          const card=await client.query<{id:string}>(
            "SELECT id FROM public.liquor_rate_cards WHERE tenant_id=$1 AND shop_id=$2 AND is_active=true AND effective_from<=$3::date AND (effective_to IS NULL OR effective_to>=$3::date) AND (party_id=$4 OR party_id IS NULL) ORDER BY (party_id=$4) DESC,effective_from DESC,created_at DESC LIMIT 1",
            [tenantId,shopId,invoiceDate,partyId]);
          selectedCardId=card.rows[0]?.id??null;
        }
        const profiles=await client.query<{item_id:string;bottles_per_case:number;name:string;hsn:string;purchase_price:string;product_type:string}>(
          "SELECT p.item_id,p.bottles_per_case,i.name,i.hsn,i.purchase_price::text,COALESCE(NULLIF(p.product_category,''),NULLIF(i.category,''),'') AS product_type FROM public.liquor_item_profiles p JOIN public.items i ON i.tenant_id=p.tenant_id AND i.shop_id=p.shop_id AND i.id=p.item_id WHERE p.tenant_id=$1 AND p.shop_id=$2 AND p.item_id=ANY($3::uuid[]) AND i.is_active=true",
          [tenantId,shopId,lines.map(x=>x.itemId)]);
        const profileMap=new Map(profiles.rows.map(x=>[x.item_id,x]));
        if(profileMap.size!==new Set(lines.map(x=>x.itemId)).size)return{status:400,body:{error:"Every wholesale line must reference an active Wine Shop product."}};
        const taxSettings=await client.query<{setting_value:unknown}>(
          "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key='liquor_tax_rules'",
          [tenantId,shopId]);
        const taxRules=readCloudLiquorTaxRules(taxSettings.rows[0]?.setting_value);
        const rateRows=selectedCardId?await client.query<{item_id:string;rate_basis:string;unit_rate:string;bottles_per_case_snapshot:number|null}>(
          "SELECT item_id,rate_basis,unit_rate::text,bottles_per_case_snapshot FROM public.liquor_rate_card_lines WHERE tenant_id=$1 AND shop_id=$2 AND rate_card_id=$3",
          [tenantId,shopId,selectedCardId]):{rows:[] as Array<{item_id:string;rate_basis:string;unit_rate:string;bottles_per_case_snapshot:number|null}>};
        const rateMap=new Map(rateRows.rows.map(x=>[x.item_id+":"+x.rate_basis,x]));
        const member=await client.query<{role:string;permissions:unknown}>(
          "SELECT role,permissions FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3 AND status='active' LIMIT 1",
          [tenantId,shopId,userId]);
        const canOverride=!!member.rows[0]&&hasShopCapability(member.rows[0].role,member.rows[0].permissions,"liquor.rate_card.manage");
        const prepared=lines.map(line=>{
          const profile=profileMap.get(line.itemId)!;
          const rate=rateMap.get(line.itemId+":"+line.rateBasis);
          const effectiveRate=line.unitRate??rate?.unit_rate??null;
          if(effectiveRate===null)throw new TypeError("A saved rate or explicit rate is required for each product and rate basis.");
          const isOverride=!!rate&&Number(effectiveRate)!==Number(rate.unit_rate);
          if(isOverride&&(!canOverride||!line.overrideReason))throw new TypeError("A rate override requires manager/owner permission and a reason.");
          if(!rate&&line.unitRate!==null&&(!canOverride||!line.overrideReason))throw new TypeError("Manual rates without a saved rate require manager/owner permission and a reason.");
          const bottles=Number(line.caseQuantity)*Number(profile.bottles_per_case)+Number(line.looseBottles);
          const amount=line.rateBasis==="case"
            ?Number(line.caseQuantity)*Number(effectiveRate)+Number(line.looseBottles)*Number(effectiveRate)/Number(profile.bottles_per_case)
            :bottles*Number(effectiveRate);
          const perBottle=line.rateBasis==="case"?Number(effectiveRate)/Number(profile.bottles_per_case):Number(effectiveRate);
          const baseAmount=Number(amount.toFixed(2));
          const tax=calculateLiquorSaleTax(baseAmount,taxRules,{
            transaction:"wholesale_sale",productType:profile.product_type,date:invoiceDate,buyerUse:"business"
          });
          return{...line,profile,rate:effectiveRate,bottles,amount:baseAmount,perBottle,caseSnapshot:profile.bottles_per_case,override:isOverride||!rate,tax,totalAmount:tax.totalAmount};
        });
        const required=new Map<string,number>();for(const line of prepared)required.set(line.itemId,(required.get(line.itemId)??0)+line.bottles);
        for(const [itemId,qty] of required){
          const stock=await client.query<{quantity:string}>(
            "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",
            [tenantId,shopId,itemId,body.godownId]);
          const available=Number(stock.rows[0]?.quantity??0);
          if(available<qty)return{status:409,body:{error:"Insufficient bottle stock for wholesale sale.",itemId,available:available.toFixed(3),required:qty.toFixed(3)}};
        }
        const subtotal=Number(prepared.reduce((s,x)=>s+x.amount,0).toFixed(2));
        const taxTotal=Number(prepared.reduce((s,x)=>s+x.tax.taxToCollect,0).toFixed(2));
        const taxComponentTotal=Number(prepared.reduce((s,x)=>s+x.tax.breakdown.totalTax,0).toFixed(2));
        const embeddedTaxTotal=Number(prepared.reduce((s,x)=>s+x.tax.breakdown.embeddedTax,0).toFixed(2));
        const totalAmount=Number(prepared.reduce((s,x)=>s+x.totalAmount,0).toFixed(2));
        const invoice=await client.query<{id:string}>(
          "INSERT INTO public.invoices(tenant_id,shop_id,invoice_number,document_type,document_date,party_id,party_name_snapshot,party_gstin_snapshot,subtotal,tax_total,total_amount,paid_amount,remaining_amount,status,payment_type,notes,created_by,posted_at) " +
          "VALUES($1,$2,$3,'sale',$4,$5,$6,$7,$8,$9,$10,0,$10,'posted','unpaid',$11,$12,now()) RETURNING id",
          [tenantId,shopId,invoiceNumber,invoiceDate,partyId,party.rows[0].name,party.rows[0].gstin,subtotal.toFixed(2),taxTotal.toFixed(2),totalAmount.toFixed(2),notes,userId]);
        const invoiceId=invoice.rows[0]?.id;if(!invoiceId)throw new Error("Wholesale invoice could not be posted.");
        const saved=[];
        for(let index=0;index<prepared.length;index++){
          const line=prepared[index]!,lineIdResult=await client.query<{id:string}>(
            "INSERT INTO public.invoice_lines(tenant_id,shop_id,invoice_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,amount_before_tax,tax_amount,total_amount,extra_snapshot) " +
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,'BTL',$9,$10,$11,$12,$13::jsonb) RETURNING id",
            [tenantId,shopId,invoiceId,index+1,line.itemId,line.profile.name,line.profile.hsn,line.bottles,line.perBottle.toFixed(4),line.amount.toFixed(2),line.tax.taxToCollect.toFixed(2),line.totalAmount.toFixed(2),JSON.stringify({rateBasis:line.rateBasis,unitRate:line.rate,bottlesPerCaseSnapshot:line.caseSnapshot,overrideReason:line.overrideReason,liquorTaxBreakdown:line.tax.breakdown})]);
          const lineId=lineIdResult.rows[0]?.id;if(!lineId)throw new Error("Wholesale invoice line could not be created.");
          await client.query("UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",[tenantId,shopId,line.itemId,body.godownId,line.bottles]);
          const cost=await client.query<{unit_cost:string}>(
            "SELECT COALESCE((SELECT landed_cost_per_bottle FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id WHERE pl.tenant_id=$1 AND pl.shop_id=$2 AND pl.item_id=$3 AND pr.status='posted' ORDER BY pr.receipt_date DESC,pr.created_at DESC LIMIT 1),0)::numeric(18,4)::text AS unit_cost",
            [tenantId,shopId,line.itemId]);
          await client.query(
            "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,'sale',$5,'BTL','liquor_wholesale_sale',$6,$7,$8,($10::date::timestamp AT TIME ZONE (SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2)),$9,'Liquor wholesale invoice')",
            [tenantId,shopId,line.itemId,body.godownId,(-line.bottles).toFixed(3),invoiceId,lineId,cost.rows[0]?.unit_cost??"0",userId,invoiceDate]);
          saved.push({id:lineId,itemId:line.itemId,bottleQuantity:line.bottles,rateBasis:line.rateBasis,unitRate:line.rate,baseAmount:line.amount.toFixed(2),taxTotal:line.tax.breakdown.totalTax.toFixed(2),taxToCollect:line.tax.taxToCollect.toFixed(2),lineTotal:line.totalAmount.toFixed(2),taxSnapshot:line.tax.breakdown,override:line.override});
        }
        await client.query(
          "INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,'sale_invoice',$5,0,$5,'liquor_wholesale_invoice',$6,$7,$8)",
          [tenantId,shopId,partyId,invoiceDate,totalAmount.toFixed(2),invoiceId,"Liquor wholesale invoice "+invoiceNumber,userId]);
        const responseBody={invoice:{id:invoiceId,invoiceNumber,invoiceDate,partyId,partyName:party.rows[0].name,rateCardId:selectedCardId,status:"posted",subtotal:subtotal.toFixed(2),taxTotal:taxTotal.toFixed(2),taxComponentTotal:taxComponentTotal.toFixed(2),embeddedTaxTotal:embeddedTaxTotal.toFixed(2),totalAmount:totalAmount.toFixed(2),paidAmount:"0.00",remainingAmount:totalAmount.toFixed(2),lines:saved}};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.wholesale_sale.posted','invoice',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,invoiceId,JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:201,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){
      if((error as {code?:string}).code==="23505"){res.status(409).json({error:"Invoice number or idempotency key already exists."});return;}
      if(error instanceof TypeError){res.status(400).json({error:error.message});return;}
      next(error);
    }
  });




  router.get("/tenants/:tenantId/shops/:shopId/liquor/return-sources",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params,returnType=typeof req.query.returnType==="string"?req.query.returnType:"";
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(returnType!=="sale_return"&&returnType!=="purchase_return"){res.status(400).json({error:"Return type must be sale_return or purchase_return."});return;}
      const capability=returnType==="sale_return"?"sales.create":"liquor.purchase.manage";
      const items=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},capability,async client=>{
        await assertWineShop(client,tenantId,shopId);
        if(returnType==="sale_return"){
          const docs=await client.query<Record<string,unknown>>(
            "SELECT inv.id,'wholesale_invoice'::text AS source_type,inv.invoice_number AS document_number,inv.document_date,inv.party_name_snapshot AS party_name,inv.total_amount::text AS total_amount "+
            "FROM public.invoices inv WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status IN ('posted','part_paid','paid') "+
            "AND EXISTS(SELECT 1 FROM public.party_ledger_entries e WHERE e.tenant_id=inv.tenant_id AND e.shop_id=inv.shop_id AND e.source_id=inv.id AND e.source_type='liquor_wholesale_invoice') "+
            "AND EXISTS(SELECT 1 FROM public.invoice_lines l WHERE l.tenant_id=inv.tenant_id AND l.shop_id=inv.shop_id AND l.invoice_id=inv.id AND l.item_id IS NOT NULL AND l.quantity>COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.document_type='sale_return' AND ri.status='posted' AND ri.original_document_id=inv.id AND rl.extra_snapshot->>'originalLineId'=l.id::text),0)) "+
            "ORDER BY inv.document_date DESC,inv.created_at DESC LIMIT 100",[tenantId,shopId]);
          const result=[];
          for(const doc of docs.rows){
            const lines=await client.query<Record<string,unknown>>(
              "SELECT l.id,l.item_id,l.item_name_snapshot AS item_name,l.quantity::text AS quantity,l.unit_price::text AS unit_price,l.total_amount::text AS total_amount,"+
              "COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.document_type='sale_return' AND ri.status='posted' AND ri.original_document_id=$3 AND rl.extra_snapshot->>'originalLineId'=l.id::text),0)::text AS returned "+
              "FROM public.invoice_lines l WHERE l.tenant_id=$1 AND l.shop_id=$2 AND l.invoice_id=$3 AND l.item_id IS NOT NULL ORDER BY l.line_number",[tenantId,shopId,doc.id]);
            result.push({...doc,lines:lines.rows.map(line=>({...line,remaining:(Number(line.quantity)-Number(line.returned)).toFixed(3)})).filter(line=>Number(line.remaining)>0)});
          }
          const counterDocs=await client.query<Record<string,unknown>>(
            "SELECT cs.id,'counter_sale'::text AS source_type,cs.sale_number AS document_number,cs.business_date AS document_date,'Counter Customer'::text AS party_name,cs.grand_total::text AS total_amount "+
            "FROM public.liquor_counter_sales cs WHERE cs.tenant_id=$1 AND cs.shop_id=$2 AND cs.status='posted' "+
            "AND EXISTS(SELECT 1 FROM public.liquor_counter_sale_lines cl WHERE cl.tenant_id=cs.tenant_id AND cl.shop_id=cs.shop_id AND cl.counter_sale_id=cs.id AND cl.bottle_quantity>COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.document_type='sale_return' AND ri.status='posted' AND ri.original_counter_sale_id=cs.id AND rl.extra_snapshot->>'originalLineId'=cl.id::text),0)) "+
            "ORDER BY cs.business_date DESC,cs.created_at DESC LIMIT 100",[tenantId,shopId]);
          for(const doc of counterDocs.rows){
            const lines=await client.query<Record<string,unknown>>(
              "SELECT l.id,l.item_id,i.name AS item_name,l.bottle_quantity::text AS quantity,l.unit_rate::text AS unit_price,l.line_total::text AS total_amount,l.tax_snapshot,"+
              "COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.document_type='sale_return' AND ri.status='posted' AND ri.original_counter_sale_id=$3 AND rl.extra_snapshot->>'originalLineId'=l.id::text),0)::text AS returned "+
              "FROM public.liquor_counter_sale_lines l JOIN public.items i ON i.tenant_id=l.tenant_id AND i.shop_id=l.shop_id AND i.id=l.item_id WHERE l.tenant_id=$1 AND l.shop_id=$2 AND l.counter_sale_id=$3 ORDER BY l.id",[tenantId,shopId,doc.id]);
            result.push({...doc,lines:lines.rows.map(line=>({...line,remaining:(Number(line.quantity)-Number(line.returned)).toFixed(3)})).filter(line=>Number(line.remaining)>0)});
          }
          return result;
        }
        const docs=await client.query<Record<string,unknown>>(
          "SELECT r.id,'purchase_receipt'::text AS source_type,r.receipt_number AS document_number,r.receipt_date AS document_date,r.supplier_name_snapshot AS party_name,r.grand_total::text AS total_amount "+
          "FROM public.liquor_purchase_receipts r WHERE r.tenant_id=$1 AND r.shop_id=$2 AND r.status='posted' AND r.supplier_party_id IS NOT NULL "+
          "AND EXISTS(SELECT 1 FROM public.liquor_purchase_lines pl WHERE pl.tenant_id=r.tenant_id AND pl.shop_id=r.shop_id AND pl.receipt_id=r.id AND pl.received_bottles>COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.document_type='purchase_return' AND ri.status='posted' AND ri.original_purchase_receipt_id=r.id AND rl.extra_snapshot->>'originalLineId'=pl.id::text),0)) "+
          "ORDER BY r.receipt_date DESC,r.created_at DESC LIMIT 100",[tenantId,shopId]);
        const result=[];
        for(const doc of docs.rows){
          const lines=await client.query<Record<string,unknown>>(
            "SELECT pl.id,pl.item_id,i.name AS item_name,pl.received_bottles::text AS quantity,pl.line_cost::text AS total_amount,(pl.line_cost/pl.received_bottles)::numeric(18,4)::text AS unit_price,"+
            "COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.document_type='purchase_return' AND ri.status='posted' AND ri.original_purchase_receipt_id=$3 AND rl.extra_snapshot->>'originalLineId'=pl.id::text),0)::text AS returned "+
            "FROM public.liquor_purchase_lines pl JOIN public.items i ON i.tenant_id=pl.tenant_id AND i.shop_id=pl.shop_id AND i.id=pl.item_id WHERE pl.tenant_id=$1 AND pl.shop_id=$2 AND pl.receipt_id=$3 ORDER BY pl.id",[tenantId,shopId,doc.id]);
          result.push({...doc,lines:lines.rows.map(line=>({...line,remaining:(Number(line.quantity)-Number(line.returned)).toFixed(3)})).filter(line=>Number(line.remaining)>0)});
        }
        return result.filter((doc:any)=>doc.lines.length>0);
      });
      res.setHeader("Cache-Control","no-store");res.json({items});
    }catch(error){next(error);}
  });

  // Formal return documents. Stock Events remain reserved for non-document adjustments.
  router.post("/tenants/:tenantId/shops/:shopId/liquor/returns",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params,key=req.get("idempotency-key");
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const body=req.body as Record<string,unknown>|null;
      if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A return document is required."});return;}
      const allowed=new Set(["returnType","returnNumber","returnDate","originalDocumentId","originalSourceType","settlementMode","godownId","reason","notes","lines"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Return document contains unsupported properties."});return;}
      const returnType=String(body.returnType??"");
      if(returnType!=="sale_return"&&returnType!=="purchase_return"){res.status(400).json({error:"Return type must be sale_return or purchase_return."});return;}
      const returnNumber=typeof body.returnNumber==="string"?body.returnNumber.trim():"";
      const returnDate=typeof body.returnDate==="string"?body.returnDate:"";
      const originalDocumentId=String(body.originalDocumentId??"");
      if(body.originalSourceType!==undefined&&typeof body.originalSourceType!=="string"){res.status(400).json({error:"Return source type must be text."});return;}
      if(body.settlementMode!==undefined&&typeof body.settlementMode!=="string"){res.status(400).json({error:"Return settlement mode must be text."});return;}
      const originalSourceType=typeof body.originalSourceType==="string"?body.originalSourceType:(returnType==="purchase_return"?"purchase_receipt":"wholesale_invoice");
      const settlementMode=typeof body.settlementMode==="string"?body.settlementMode:(originalSourceType==="counter_sale"?"cash":"adjust_ledger");
      const validSource=returnType==="purchase_return"?originalSourceType==="purchase_receipt":originalSourceType==="wholesale_invoice"||originalSourceType==="counter_sale";
      const validSettlement=originalSourceType==="counter_sale"?["cash","upi","bank"].includes(settlementMode):settlementMode==="adjust_ledger";
      const godownId=String(body.godownId??"");
      const reason=typeof body.reason==="string"?body.reason.trim():"";
      const notes=typeof body.notes==="string"?body.notes.trim():"";
      if(!validSource||!validSettlement){res.status(400).json({error:"Return source or settlement mode is invalid."});return;}
      if(!returnNumber||returnNumber.length>80||!isValidLiquorDate(returnDate)||!UUID.test(originalDocumentId)||!UUID.test(godownId)||reason.length<5||reason.length>300||notes.length>2000){res.status(400).json({error:"Return number, date, original document, stock location and a reason of 5 to 300 characters are required."});return;}
      if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>100){res.status(400).json({error:"At least one and at most 100 return lines are required."});return;}
      let lines:Array<{originalLineId:string;quantity:string}>;
      try{
        lines=body.lines.map((v,index)=>{
          if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Return line "+(index+1)+" is invalid.");
          const row=v as Record<string,unknown>,originalLineId=String(row.originalLineId??"");
          const quantity=typeof row.bottleQuantity==="number"?String(row.bottleQuantity):typeof row.bottleQuantity==="string"?row.bottleQuantity.trim():"";
          if(!UUID.test(originalLineId)||!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/.test(quantity)||Number(quantity)<=0)throw new TypeError("Each return line needs an original line and a positive bottle quantity.");
          return{originalLineId,quantity};
        });
        if(new Set(lines.map(x=>x.originalLineId)).size!==lines.length)throw new TypeError("An original document line can appear only once per return.");
      }catch(error){res.status(400).json({error:error instanceof Error?error.message:"Return lines are invalid."});return;}
      const canonical={returnType,returnNumber,returnDate,originalDocumentId,originalSourceType,settlementMode,godownId,reason,notes,lines};
      const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
      const capability=returnType==="sale_return"?"sales.create":"liquor.purchase.manage";
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},capability,async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const reserved=await client.query<{id:string}>(
          "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT DO NOTHING RETURNING id",
          [tenantId,shopId,key,hash]);
        if(!reserved.rows[0]){
          const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
            "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
          const row=prior.rows[0];
          if(row?.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,returnDate,"shared");
        const dateClosed=await rejectClosedLiquorBusinessDate(client,tenantId,shopId,returnDate,key);
        if(dateClosed)return dateClosed;
        const godown=await client.query<{id:string}>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,godownId]);
        if(!godown.rows[0])return{status:400,body:{error:"Stock location was not found for this shop."}};
        let partyId:string|null,partyName:string,partyGstin:string,originalNumber:string;
        let originalCounterSaleId:string|null=null;
        let prepared:Array<{originalLineId:string;itemId:string;itemName:string;hsn:string;quantity:number;unitPrice:number;amount:number;baseAmount:number;taxAmount:number;taxSnapshot:any;unitCost:number}>=[];

        if(returnType==="sale_return"&&originalSourceType==="counter_sale"){
          const original=await client.query<{id:string;sale_number:string;status:string}>(
            "SELECT id,sale_number,status FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND status='posted' FOR UPDATE",
            [tenantId,shopId,originalDocumentId]);
          const originalDoc=original.rows[0];
          if(!originalDoc)return{status:404,body:{error:"Original posted Wine Shop counter receipt was not found."}};
          originalCounterSaleId=originalDoc.id;partyId=null;partyName="Counter Customer";partyGstin="";originalNumber=originalDoc.sale_number;
          const sourceLines=await client.query<{id:string;item_id:string;item_name:string;hsn_snapshot:string;quantity:string;total_amount:string;unit_price:string;tax_snapshot:unknown;returned:string;unit_cost:string}>(
            "SELECT l.id,l.item_id,i.name AS item_name,COALESCE(i.hsn,'') AS hsn_snapshot,l.bottle_quantity::text AS quantity,l.line_total::text AS total_amount,l.unit_rate::text AS unit_price,l.tax_snapshot,"+
            "COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.tenant_id=l.tenant_id AND ri.shop_id=l.shop_id AND ri.document_type='sale_return' AND ri.status='posted' AND ri.original_counter_sale_id=$3 AND rl.extra_snapshot->>'originalLineId'=l.id::text),0)::text AS returned,"+
            "COALESCE((SELECT sm.unit_cost::text FROM public.stock_movements sm WHERE sm.tenant_id=l.tenant_id AND sm.shop_id=l.shop_id AND sm.source_id=$3 AND sm.source_line_id=l.id AND sm.source_type='liquor_counter_sale' LIMIT 1),'0') AS unit_cost "+
            "FROM public.liquor_counter_sale_lines l JOIN public.items i ON i.tenant_id=l.tenant_id AND i.shop_id=l.shop_id AND i.id=l.item_id WHERE l.tenant_id=$1 AND l.shop_id=$2 AND l.counter_sale_id=$3 ORDER BY l.id FOR UPDATE OF l",
            [tenantId,shopId,originalDocumentId]);
          const map=new Map(sourceLines.rows.map(x=>[x.id,x]));
          for(const line of lines){
            const source=map.get(line.originalLineId);
            if(!source)return{status:400,body:{error:"A return line does not belong to the selected original counter receipt."}};
            const remaining=Number(source.quantity)-Number(source.returned);
            if(Number(line.quantity)>remaining+0.000001)return{status:409,body:{error:"Return quantity exceeds the unreturned quantity on the original counter receipt.",originalLineId:line.originalLineId,remaining:remaining.toFixed(3)}};
            const fraction=Number(line.quantity)/Number(source.quantity);
            const baseAmount=Number((Number(source.unit_price)*Number(line.quantity)).toFixed(2));
            const taxSnapshot=prorateLiquorTaxBreakdown(source.tax_snapshot,fraction);
            const taxAmount=Number(Number(taxSnapshot.amountToCollect||0).toFixed(2));
            const amount=Number((baseAmount+taxAmount).toFixed(2));
            prepared.push({originalLineId:line.originalLineId,itemId:source.item_id,itemName:source.item_name,hsn:source.hsn_snapshot,quantity:Number(line.quantity),unitPrice:Number(source.unit_price),amount,baseAmount,taxAmount,taxSnapshot,unitCost:Number(source.unit_cost)});
          }
        }else if(returnType==="sale_return"){
          const original=await client.query<{id:string;invoice_number:string;party_id:string;party_name_snapshot:string;party_gstin_snapshot:string;status:string}>(
            "SELECT id,invoice_number,party_id,party_name_snapshot,party_gstin_snapshot,status FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND document_type='sale' AND status IN ('posted','part_paid','paid') AND EXISTS(SELECT 1 FROM public.party_ledger_entries e WHERE e.tenant_id=invoices.tenant_id AND e.shop_id=invoices.shop_id AND e.source_id=invoices.id AND e.source_type='liquor_wholesale_invoice') FOR UPDATE",
            [tenantId,shopId,originalDocumentId]);
          const originalDoc=original.rows[0];
          if(!originalDoc)return{status:404,body:{error:"Original posted Wine Shop wholesale invoice was not found."}};
          partyId=originalDoc.party_id;partyName=originalDoc.party_name_snapshot;partyGstin=originalDoc.party_gstin_snapshot;originalNumber=originalDoc.invoice_number;
          const sourceLines=await client.query<{id:string;item_id:string;item_name_snapshot:string;hsn_snapshot:string;quantity:string;total_amount:string;amount_before_tax:string;tax_amount:string;unit_price:string;extra_snapshot:Record<string,unknown>;returned:string;unit_cost:string}>(
            "SELECT l.id,l.item_id,l.item_name_snapshot,l.hsn_snapshot,l.quantity::text,l.total_amount::text,l.amount_before_tax::text,l.tax_amount::text,l.unit_price::text,l.extra_snapshot,"+
            "COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.tenant_id=l.tenant_id AND ri.shop_id=l.shop_id AND ri.document_type='sale_return' AND ri.status='posted' AND ri.original_document_id=$3 AND rl.extra_snapshot->>'originalLineId'=l.id::text),0)::text AS returned,"+
            "COALESCE((SELECT sm.unit_cost::text FROM public.stock_movements sm WHERE sm.tenant_id=l.tenant_id AND sm.shop_id=l.shop_id AND sm.source_id=$3 AND sm.source_line_id=l.id AND sm.source_type='liquor_wholesale_sale' LIMIT 1),'0') AS unit_cost "+
            "FROM public.invoice_lines l WHERE l.tenant_id=$1 AND l.shop_id=$2 AND l.invoice_id=$3 AND l.item_id IS NOT NULL ORDER BY l.line_number FOR UPDATE",
            [tenantId,shopId,originalDocumentId]);
          const map=new Map(sourceLines.rows.map(x=>[x.id,x]));
          for(const line of lines){
            const source=map.get(line.originalLineId);
            if(!source)return{status:400,body:{error:"A return line does not belong to the selected original invoice."}};
            const remaining=Number(source.quantity)-Number(source.returned);
            if(Number(line.quantity)>remaining+0.000001)return{status:409,body:{error:"Return quantity exceeds the unreturned quantity on the original invoice.",originalLineId:line.originalLineId,remaining:remaining.toFixed(3)}};
            const fraction=Number(line.quantity)/Number(source.quantity);
            const baseAmount=Number((Number(source.amount_before_tax)*fraction).toFixed(2));
            const taxAmount=Number((Number(source.tax_amount)*fraction).toFixed(2));
            const taxSnapshot=prorateLiquorTaxBreakdown(source.extra_snapshot?.liquorTaxBreakdown,fraction);
            const amount=Number((baseAmount+taxAmount).toFixed(2));
            prepared.push({originalLineId:line.originalLineId,itemId:source.item_id,itemName:source.item_name_snapshot,hsn:source.hsn_snapshot,quantity:Number(line.quantity),unitPrice:Number(source.unit_price),amount,baseAmount,taxAmount,taxSnapshot,unitCost:Number(source.unit_cost)});
          }
        }else{
          const original=await client.query<{id:string;receipt_number:string;supplier_party_id:string;supplier_name_snapshot:string;status:string}>(
            "SELECT id,receipt_number,supplier_party_id,supplier_name_snapshot,status FROM public.liquor_purchase_receipts WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND status='posted' FOR UPDATE",
            [tenantId,shopId,originalDocumentId]);
          const originalDoc=original.rows[0];
          if(!originalDoc)return{status:404,body:{error:"Original posted Wine Shop purchase receipt was not found."}};
          if(!originalDoc.supplier_party_id)return{status:409,body:{error:"A formal purchase return requires the original receipt to have a supplier party. Walk-in receipts without a supplier ledger cannot be returned as a supplier document."}};
          const supplier=await client.query<{id:string;name:string;gstin:string;party_type:string}>(
            "SELECT id,name,gstin,party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",
            [tenantId,shopId,originalDoc.supplier_party_id]);
          if(!supplier.rows[0]||!["supplier","both"].includes(supplier.rows[0].party_type))return{status:409,body:{error:"Original supplier is no longer an active supplier party."}};
          partyId=supplier.rows[0].id;partyName=supplier.rows[0].name;partyGstin=supplier.rows[0].gstin;originalNumber=originalDoc.receipt_number;
          const sourceLines=await client.query<{id:string;item_id:string;received_bottles:string;line_cost:string;landed_cost_per_bottle:string;item_name:string;hsn:string;tax_snapshot:unknown;returned:string}>(
            "SELECT pl.id,pl.item_id,pl.received_bottles::text,pl.line_cost::text,COALESCE(pl.landed_cost_per_bottle,0)::text AS landed_cost_per_bottle,pl.tax_snapshot,i.name AS item_name,i.hsn,"+
            "COALESCE((SELECT sum((rl.extra_snapshot->>'returnQuantity')::numeric) FROM public.invoice_lines rl JOIN public.invoices ri ON ri.tenant_id=rl.tenant_id AND ri.shop_id=rl.shop_id AND ri.id=rl.invoice_id WHERE ri.tenant_id=pl.tenant_id AND ri.shop_id=pl.shop_id AND ri.document_type='purchase_return' AND ri.status='posted' AND ri.original_purchase_receipt_id=$3 AND rl.extra_snapshot->>'originalLineId'=pl.id::text),0)::text AS returned "+
            "FROM public.liquor_purchase_lines pl JOIN public.items i ON i.tenant_id=pl.tenant_id AND i.shop_id=pl.shop_id AND i.id=pl.item_id WHERE pl.tenant_id=$1 AND pl.shop_id=$2 AND pl.receipt_id=$3 ORDER BY pl.id FOR UPDATE OF pl",
            [tenantId,shopId,originalDocumentId]);
          const map=new Map(sourceLines.rows.map(x=>[x.id,x]));
          for(const line of lines){
            const source=map.get(line.originalLineId);
            if(!source)return{status:400,body:{error:"A return line does not belong to the selected original purchase receipt."}};
            const remaining=Number(source.received_bottles)-Number(source.returned);
            if(Number(line.quantity)>remaining+0.000001)return{status:409,body:{error:"Return quantity exceeds the unreturned quantity on the original receipt.",originalLineId:line.originalLineId,remaining:remaining.toFixed(3)}};
            const fraction=Number(line.quantity)/Number(source.received_bottles);
            const unitPrice=Number(source.line_cost)/Number(source.received_bottles),baseAmount=Number((unitPrice*Number(line.quantity)).toFixed(2));
            const taxSnapshot=prorateLiquorPurchaseTaxSnapshot(source.tax_snapshot,fraction);
            const taxAmount=taxSnapshot.separatelyCollectedTaxTotal;
            const amount=Number((baseAmount+taxAmount).toFixed(2));
            prepared.push({originalLineId:line.originalLineId,itemId:source.item_id,itemName:source.item_name,hsn:source.hsn,quantity:Number(line.quantity),unitPrice,amount,baseAmount,taxAmount,taxSnapshot,unitCost:Number(source.landed_cost_per_bottle)});
          }
        }
        if(returnType==="purchase_return"){
          const required=new Map<string,number>();
          for(const line of prepared)required.set(line.itemId,(required.get(line.itemId)??0)+line.quantity);
          for(const [itemId,quantity] of required){
            const balance=await client.query<{quantity:string}>("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",[tenantId,shopId,itemId,godownId]);
            if(Number(balance.rows[0]?.quantity??0)<quantity)return{status:409,body:{error:"Insufficient stock to post this purchase return.",itemId,available:Number(balance.rows[0]?.quantity??0).toFixed(3),required:quantity.toFixed(3)}};
          }
        }
        const subtotal=Number(prepared.reduce((sum,x)=>sum+x.baseAmount,0).toFixed(2));
        const taxTotal=Number(prepared.reduce((sum,x)=>sum+x.taxAmount,0).toFixed(2));
        const total=Number(prepared.reduce((sum,x)=>sum+x.amount,0).toFixed(2));
        const invoice=await client.query<{id:string}>(
          "INSERT INTO public.invoices(tenant_id,shop_id,invoice_number,document_type,document_date,party_id,party_name_snapshot,party_gstin_snapshot,subtotal,tax_total,total_amount,paid_amount,remaining_amount,status,payment_type,notes,original_invoice_number,original_document_id,original_purchase_receipt_id,original_counter_sale_id,liquor_return_settlement_mode,created_by,posted_at) "+
          "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,$11,'posted','unpaid',$12,$13,$14,$15,$16,$17,$18,now()) RETURNING id",
          [tenantId,shopId,returnNumber,returnType,returnDate,partyId,partyName,partyGstin,subtotal.toFixed(2),taxTotal.toFixed(2),total.toFixed(2),notes,originalNumber,returnType==="sale_return"&&originalSourceType==="wholesale_invoice"?originalDocumentId:null,returnType==="purchase_return"?originalDocumentId:null,originalCounterSaleId,settlementMode,userId]);
        const returnId=invoice.rows[0]?.id;if(!returnId)throw new Error("Return document could not be created.");
        const saved=[];
        for(let index=0;index<prepared.length;index++){
          const line=prepared[index]!,quantity=line.quantity.toFixed(3),lineAmount=line.amount.toFixed(2);
          const inserted=await client.query<{id:string}>(
            "INSERT INTO public.invoice_lines(tenant_id,shop_id,invoice_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,amount_before_tax,tax_amount,total_amount,extra_snapshot) "+
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,'BTL',$9,$10,$11,$12,$13::jsonb) RETURNING id",
            [tenantId,shopId,returnId,index+1,line.itemId,line.itemName,line.hsn,quantity,line.unitPrice.toFixed(4),line.baseAmount.toFixed(2),line.taxAmount.toFixed(2),lineAmount,JSON.stringify({originalLineId:line.originalLineId,returnQuantity:quantity,reason,...(returnType==="purchase_return"?{liquorPurchaseTaxSnapshot:line.taxSnapshot}:{liquorTaxBreakdown:line.taxSnapshot})})]);
          const lineId=inserted.rows[0]?.id;if(!lineId)throw new Error("Return document line could not be created.");
          const delta=returnType==="sale_return"?line.quantity:-line.quantity;
          if(returnType==="sale_return"){
            await client.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,$5) ON CONFLICT (tenant_id,shop_id,item_id,godown_id,batch_id) DO UPDATE SET quantity=public.stock_balances.quantity+EXCLUDED.quantity,updated_at=now()",
              [tenantId,shopId,line.itemId,godownId,quantity]);
          }else{
            await client.query("UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",[tenantId,shopId,line.itemId,godownId,quantity]);
          }
          await client.query(
            "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,$5,$6,'BTL','liquor_return_document',$7,$8,$9,($10::date::timestamp AT TIME ZONE (SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2)),$11,$12)",
            [tenantId,shopId,line.itemId,godownId,returnType,delta.toFixed(3),returnId,lineId,line.unitCost.toFixed(4),returnDate,userId,reason]);
          saved.push({id:lineId,originalLineId:line.originalLineId,itemId:line.itemId,bottleQuantity:quantity,amount:lineAmount,taxReversed:line.taxAmount.toFixed(2),taxSnapshot:line.taxSnapshot});
        }
        const entryType=returnType==="sale_return"?"sale_return":"purchase_return";
        const signed=returnType==="sale_return"?-total:total;
        if(partyId&&settlementMode==="adjust_ledger")await client.query(
          "INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'liquor_return_document',$9,$10,$11)",
          [tenantId,shopId,partyId,returnDate,entryType,returnType==="purchase_return"?total.toFixed(2):"0",returnType==="sale_return"?total.toFixed(2):"0",signed.toFixed(2),returnId,returnType==="sale_return"?"Sale return "+returnNumber:"Purchase return "+returnNumber,userId]);
        const taxReversedTotal=Number(prepared.reduce((sum,line)=>sum+(returnType==="purchase_return"?Number(line.taxSnapshot?.taxTotal||0)+Number(line.taxSnapshot?.tcsTotal||0):Number(line.taxSnapshot?.totalTax??line.taxAmount)),0).toFixed(2));
        const responseBody={returnDocument:{id:returnId,returnNumber,returnType,returnDate,originalDocumentId,originalSourceType,originalDocumentNumber:originalNumber,partyId,partyName,settlementMode,status:"posted",subtotal:subtotal.toFixed(2),taxTotal:taxTotal.toFixed(2),totalAmount:total.toFixed(2),taxReversed:taxReversedTotal.toFixed(2),separatelyCollectedTaxReversed:taxTotal.toFixed(2),reason,lines:saved}};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,reason,after_snapshot,request_id) VALUES($1,$2,$3,$4,'invoice',$5,$6,$7::jsonb,$8)",
          [tenantId,shopId,userId,"liquor."+returnType+".posted",returnId,reason,JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:201,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){
      if((error as {code?:string}).code==="23505"){res.status(409).json({error:"Return number or idempotency key already exists."});return;}
      if(error instanceof TypeError){res.status(400).json({error:error.message});return;}
      next(error);
    }
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/stock-events",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params,key=req.get("idempotency-key");
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const body=req.body as Record<string,unknown>|null;
      if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A stock event object is required."});return;}
      const allowed=new Set(["eventType","eventDate","godownId","partyId","reference","reason","lines"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Stock event contains unsupported properties."});return;}
      const eventType=String(body.eventType??"");
      if(!["breakage","wastage","adjustment_in","adjustment_out"].includes(eventType)){res.status(400).json({error:"Stock event type is invalid."});return;}
      const eventDate=typeof body.eventDate==="string"?body.eventDate:"";
      if(!isValidLiquorDate(eventDate)){res.status(400).json({error:"Stock event date is invalid."});return;}
      if(!UUID.test(String(body.godownId??""))){res.status(400).json({error:"A valid stock location is required."});return;}
      const reason=typeof body.reason==="string"?body.reason.trim():"";
      const reference=typeof body.reference==="string"?body.reference.trim():"";
      if(reason.length<5||reason.length>300||reference.length>120){res.status(400).json({error:"A reason of 5 to 300 characters and a valid reference are required."});return;}
      const partyId=body.partyId==null||body.partyId===""?null:String(body.partyId);
      if(partyId&&!UUID.test(partyId)){res.status(400).json({error:"Party ID is invalid."});return;}
      if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>100){res.status(400).json({error:"At least one and at most 100 stock event lines are required."});return;}
      let lines:Array<{itemId:string;quantity:string}>;
      try{
        lines=body.lines.map((value,index)=>{
          if(!value||typeof value!=="object"||Array.isArray(value))throw new TypeError("Stock event line "+(index+1)+" is invalid.");
          const row=value as Record<string,unknown>,itemId=String(row.itemId??"");
          const quantity=typeof row.bottleQuantity==="number"?String(row.bottleQuantity):typeof row.bottleQuantity==="string"?row.bottleQuantity.trim():"";
          if(!UUID.test(itemId)||!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/.test(quantity)||Number(quantity)<=0)throw new TypeError("Stock event lines need a product and positive bottle quantity.");
          return{itemId,quantity};
        });
        if(new Set(lines.map(x=>x.itemId)).size!==lines.length)throw new TypeError("A product can appear only once in a stock event.");
      }catch(error){res.status(400).json({error:error instanceof Error?error.message:"Stock event lines are invalid."});return;}
      const canonical={eventType,eventDate,godownId:body.godownId,partyId,reference,reason,lines};
      const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"stock.adjust",async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
        if(prior.rows[0]){
          const row=prior.rows[0];if(row.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')",[tenantId,shopId,key,hash]);
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,eventDate,"shared");
        const dateClosed=await rejectClosedLiquorBusinessDate(client,tenantId,shopId,eventDate,key);
        if(dateClosed)return dateClosed;
        const godown=await client.query<{id:string}>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,body.godownId]);
        if(!godown.rows[0])return{status:400,body:{error:"Stock location was not found for this shop."}};
        if(partyId){
          const party=await client.query<{party_type:string}>("SELECT party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",[tenantId,shopId,partyId]);
          const allowedParty=eventType==="sale_return"?["customer","both"]:eventType==="purchase_return"?["supplier","both"]:["customer","supplier","both"];
          if(!party.rows[0]||!allowedParty.includes(party.rows[0].party_type))return{status:400,body:{error:"Party type does not match this stock event."}};
        }
        const profiles=await client.query<{item_id:string}>("SELECT item_id FROM public.liquor_item_profiles WHERE tenant_id=$1 AND shop_id=$2 AND item_id=ANY($3::uuid[])",[tenantId,shopId,lines.map(x=>x.itemId)]);
        if(profiles.rows.length!==lines.length)return{status:400,body:{error:"Every stock event line must reference a Wine Shop product."}};
        const positive=eventType==="sale_return"||eventType==="adjustment_in";
        if(!positive){
          for(const line of lines){
            const stock=await client.query<{quantity:string}>("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",[tenantId,shopId,line.itemId,body.godownId]);
            if(Number(stock.rows[0]?.quantity??0)<Number(line.quantity))return{status:409,body:{error:"Insufficient stock for this stock event.",itemId:line.itemId}};
          }
        }
        const shop=await client.query<{timezone:string}>("SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]);
        const timezone=shop.rows[0]?.timezone??"Asia/Kolkata",eventId=randomUUID(),saved=[];
        for(const line of lines){
          const cost=await client.query<{unit_cost:string}>(
            "SELECT COALESCE((SELECT landed_cost_per_bottle FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id WHERE pl.tenant_id=$1 AND pl.shop_id=$2 AND pl.item_id=$3 AND pr.status='posted' ORDER BY pr.receipt_date DESC,pr.created_at DESC LIMIT 1),0)::numeric(18,4)::text AS unit_cost",
            [tenantId,shopId,line.itemId]);
          const delta=(positive?1:-1)*Number(line.quantity),lineId=randomUUID();
          if(positive){
            await client.query(
              "INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,$5) ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO UPDATE SET quantity=public.stock_balances.quantity+EXCLUDED.quantity,updated_at=now()",
              [tenantId,shopId,line.itemId,body.godownId,line.quantity]);
          }else{
            await client.query(
              "UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
              [tenantId,shopId,line.itemId,body.godownId,line.quantity]);
          }
          await client.query(
            "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,$5,$6,'BTL','liquor_stock_event',$7,$8,$9,($10::date::timestamp AT TIME ZONE $11),$12,$13)",
            [tenantId,shopId,line.itemId,body.godownId,eventType,delta.toFixed(3),eventId,lineId,cost.rows[0]?.unit_cost??"0",eventDate,timezone,userId,reason]);
          saved.push({id:lineId,itemId:line.itemId,bottleQuantity:line.quantity,quantityDelta:delta.toFixed(3),unitCost:cost.rows[0]?.unit_cost??"0"});
        }
        const responseBody={event:{id:eventId,eventType,eventDate,godownId:body.godownId,partyId,reference,reason,lines:saved}};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.stock_event.posted','liquor_stock_event',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,eventId,JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:201,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/liquor/closings",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params,key=req.get("idempotency-key");
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const body=req.body as Record<string,unknown>|null;
      if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A daily closing object is required."});return;}
      const allowed=new Set(["businessDate","shiftName","godownId","physicalCounts","notes"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Daily closing contains unsupported properties."});return;}
      const businessDate=typeof body.businessDate==="string"?body.businessDate:"";
      if(!isValidLiquorDate(businessDate)){res.status(400).json({error:"Business date is invalid."});return;}
      const shiftName="FULL_DAY";
      if(!UUID.test(String(body.godownId??""))){res.status(400).json({error:"A valid stock location is required."});return;}
      const notes=typeof body.notes==="string"?body.notes.trim():"";
      if(notes.length>2000){res.status(400).json({error:"Closing notes are too long."});return;}
      if(!Array.isArray(body.physicalCounts)||body.physicalCounts.length>500){res.status(400).json({error:"Physical counts must be an array of at most 500 products."});return;}
      let counts:Array<{itemId:string;physical:string}>;
      try{
        counts=body.physicalCounts.map((v,index)=>{
          if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Physical count "+(index+1)+" is invalid.");
          const row=v as Record<string,unknown>,itemId=String(row.itemId??"");
          const physical=typeof row.physicalBottles==="number"?String(row.physicalBottles):typeof row.physicalBottles==="string"?row.physicalBottles.trim():"";
          if(!UUID.test(itemId)||! /^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/.test(physical))throw new TypeError("Physical counts need a valid product and non-negative bottle quantity.");
          return{itemId,physical};
        });
        if(new Set(counts.map(x=>x.itemId)).size!==counts.length)throw new TypeError("A product can appear only once in physical counts.");
      }catch(error){res.status(400).json({error:error instanceof Error?error.message:"Physical counts are invalid."});return;}
      const canonical={businessDate,shiftName,godownId:body.godownId,physicalCounts:counts,notes};
      const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"liquor.day_close.finalize",async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
        if(prior.rows[0]){
          const row=prior.rows[0];if(row.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')",[tenantId,shopId,key,hash]);
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,businessDate,"exclusive");
        const dateClosed=await rejectClosedLiquorBusinessDate(client,tenantId,shopId,businessDate,key);
        if(dateClosed)return dateClosed;
        const shop=await client.query<{timezone:string}>("SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2 AND business_type IN ('wine_shop','liquor_shop')",[tenantId,shopId]);
        const timezone=shop.rows[0]?.timezone??"Asia/Kolkata";
        const godown=await client.query<{id:string}>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,body.godownId]);
        if(!godown.rows[0])return{status:400,body:{error:"Stock location was not found for this shop."}};
        const movementRows=await client.query<Record<string,unknown>>(
          "SELECT i.id AS item_id, " +
          "COALESCE(sum(sm.quantity_delta) FILTER(WHERE sm.occurred_at < ($4::date::timestamp AT TIME ZONE $5)),0)::numeric(18,3)::text AS opening_bottles, " +
          "COALESCE(sum(sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.source_type='liquor_purchase_receipt'),0)::numeric(18,3)::text AS received_bottles, " +
          "COALESCE(sum(-sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.source_type='liquor_wholesale_sale'),0)::numeric(18,3)::text AS wholesale_bottles, " +
          "COALESCE(sum(-sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.source_type='liquor_counter_sale'),0)::numeric(18,3)::text AS counter_bottles, " +
          "COALESCE(sum(sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.movement_type='sale_return'),0)::numeric(18,3)::text AS returns_in_bottles, " +
          "COALESCE(sum(-sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.movement_type='purchase_return'),0)::numeric(18,3)::text AS returns_out_bottles, " +
          "COALESCE(sum(-sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.movement_type IN ('breakage','wastage')),0)::numeric(18,3)::text AS breakage_bottles, " +
          "COALESCE(sum(sm.quantity_delta) FILTER(WHERE sm.occurred_at >= ($4::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE $5) AND sm.movement_type IN ('adjustment_in','adjustment_out')),0)::numeric(18,3)::text AS adjustment_bottles, " +
          "COALESCE((SELECT pl.landed_cost_per_bottle FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id WHERE pl.tenant_id=$1 AND pl.shop_id=$2 AND pl.item_id=i.id AND pr.status='posted' AND pr.receipt_date<=$4::date ORDER BY pr.receipt_date DESC,pr.created_at DESC LIMIT 1),0)::numeric(18,4)::text AS unit_cost " +
          "FROM public.liquor_item_profiles lp JOIN public.items i ON i.tenant_id=lp.tenant_id AND i.shop_id=lp.shop_id AND i.id=lp.item_id " +
          "LEFT JOIN public.stock_movements sm ON sm.tenant_id=i.tenant_id AND sm.shop_id=i.shop_id AND sm.item_id=i.id AND sm.godown_id=$3 AND sm.batch_id IS NULL " +
          "WHERE lp.tenant_id=$1 AND lp.shop_id=$2 AND i.is_active=true GROUP BY i.id ORDER BY lower(i.brand),lower(i.name),i.id",
          [tenantId,shopId,body.godownId,businessDate,timezone]);
        const countMap=new Map(counts.map(x=>[x.itemId,x.physical]));
        if(counts.some(x=>!movementRows.rows.some(r=>r.item_id===x.itemId)))return{status:400,body:{error:"Physical count includes a product outside this Wine Shop."}};
        const lines=movementRows.rows.map(row=>{
          const opening=Number(row.opening_bottles),received=Number(row.received_bottles),wholesale=Number(row.wholesale_bottles),counter=Number(row.counter_bottles);
          const returnsIn=Number(row.returns_in_bottles),returnsOut=Number(row.returns_out_bottles),breakage=Number(row.breakage_bottles),adjustment=Number(row.adjustment_bottles);
          const calculated=Number((opening+received+returnsIn-wholesale-counter-returnsOut-breakage+adjustment).toFixed(3));
          const physicalRaw=countMap.get(String(row.item_id)),physical=physicalRaw===undefined?null:Number(physicalRaw);
          return{itemId:String(row.item_id),opening,received,wholesale,counter,returnsIn,returnsOut,breakage,adjustment,calculated,physical,variance:physical===null?null:Number((physical-calculated).toFixed(3)),unitCost:Number(row.unit_cost)};
        });
        const counterTotals=await client.query<{cash_total:string;upi_total:string;card_total:string}>(
          "SELECT COALESCE(sum(cash_total),0)::text AS cash_total,COALESCE(sum(upi_total),0)::text AS upi_total,COALESCE(sum(card_total),0)::text AS card_total FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND business_date=$3 AND status='posted'",
          [tenantId,shopId,businessDate]);
        const cash=Number(counterTotals.rows[0]?.cash_total??0),upi=Number(counterTotals.rows[0]?.upi_total??0),card=Number(counterTotals.rows[0]?.card_total??0);
        const openingValue=lines.reduce((s,x)=>s+x.opening*x.unitCost,0);
        const calculatedValue=lines.reduce((s,x)=>s+x.calculated*x.unitCost,0);
        const physicalValue=lines.reduce((s,x)=>s+(x.physical??x.calculated)*x.unitCost,0);
        const varianceValue=physicalValue-calculatedValue;
        const reversedPrior = await client.query<{ id: string }>(
          "SELECT id FROM public.liquor_daily_closings WHERE tenant_id=$1 AND shop_id=$2 AND business_date=$3 AND shift_name=$4 AND status='reversed' ORDER BY reversed_at DESC LIMIT 1 FOR UPDATE",
          [tenantId,shopId,businessDate,shiftName]);
        const reversalOf = reversedPrior.rows[0]?.id ?? null;
        const closing=await client.query<{id:string}>(
          "INSERT INTO public.liquor_daily_closings(tenant_id,shop_id,business_date,shift_name,status,opening_total_value,calculated_closing_value,physical_closing_value,variance_value,cash_total,upi_total,card_total,notes,finalized_by,finalized_at,reversal_of) " +
          "VALUES($1,$2,$3,$4,'finalized',$5,$6,$7,$8,$9,$10,$11,$12,$13,now(),$14) RETURNING id",
          [tenantId,shopId,businessDate,shiftName,openingValue.toFixed(2),calculatedValue.toFixed(2),physicalValue.toFixed(2),varianceValue.toFixed(2),cash.toFixed(2),upi.toFixed(2),card.toFixed(2),notes||null,userId,reversalOf]);
        const closingId=closing.rows[0]?.id;if(!closingId)throw new Error("Daily closing could not be finalized.");
        for(const line of lines){
          await client.query(
            "INSERT INTO public.liquor_daily_closing_lines(tenant_id,shop_id,closing_id,item_id,opening_bottles,received_bottles,wholesale_bottles,counter_bottles,returns_in_bottles,returns_out_bottles,breakage_bottles,adjustment_bottles,calculated_closing_bottles,physical_closing_bottles,variance_bottles,unit_cost_snapshot) " +
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",
            [tenantId,shopId,closingId,line.itemId,line.opening,line.received,line.wholesale,line.counter,line.returnsIn,line.returnsOut,line.breakage,line.adjustment,line.calculated,line.physical,line.variance,line.unitCost]);
        }
        const responseBody={closing:{id:closingId,businessDate,shiftName,status:"finalized",reversalOf,openingTotalValue:openingValue.toFixed(2),calculatedClosingValue:calculatedValue.toFixed(2),physicalClosingValue:physicalValue.toFixed(2),varianceValue:varianceValue.toFixed(2),cashTotal:cash.toFixed(2),upiTotal:upi.toFixed(2),cardTotal:card.toFixed(2),items:lines}};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.daily_close.finalized','liquor_daily_closing',$4,$5::jsonb,$6)",
          [tenantId,shopId,userId,closingId,JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:201,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if((error as {code?:string}).code==="23505"){res.status(409).json({error:"A closing already exists for this date and shift."});return;}next(error);}
  });


  router.post("/tenants/:tenantId/shops/:shopId/liquor/closings/:closingId/reverse",async(req,res,next)=>{
    try{
      const {tenantId,shopId,closingId}=req.params,key=req.get("idempotency-key");
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(closingId)){res.status(400).json({error:"Valid tenant, shop and closing IDs are required."});return;}
      if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const body=req.body as Record<string,unknown>|null;
      const reason=body&&typeof body.reason==="string"?body.reason.trim():"";
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>k!=="reason")||reason.length<5||reason.length>500){res.status(400).json({error:"A reversal reason of 5 to 500 characters is required."});return;}
      const hash=createHash("sha256").update(JSON.stringify({closingId,reason})).digest("hex"),userId=String(res.locals.cloudUserId);
      const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"liquor.day_close.finalize",async client=>{
        await assertWineShop(client,tenantId,shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
        const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
          "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
        if(prior.rows[0]){
          const row=prior.rows[0];if(row.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
          return{status:409,body:{error:"Idempotency key is already used or processing."}};
        }
        await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours')",[tenantId,shopId,key,hash]);
        const selected=await client.query<{id:string;business_date:string;shift_name:string;status:string}>(
          "SELECT id,business_date,shift_name,status FROM public.liquor_daily_closings WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",
          [tenantId,shopId,closingId]);
        const current=selected.rows[0];
        if(!current)return{status:404,body:{error:"Daily closing was not found."}};
        await acquireLiquorBusinessDateLock(client,tenantId,shopId,current.business_date,"exclusive");
        if(current.status!=="finalized")return{status:409,body:{error:"Only a finalized daily closing can be reversed."}};
        await client.query(
          "UPDATE public.liquor_daily_closings SET status='reversed',reversed_by=$4,reversed_at=now(),reversal_reason=$5 WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",
          [tenantId,shopId,closingId,userId,reason]);
        const responseBody={closing:{id:closingId,businessDate:current.business_date,shiftName:current.shift_name,status:"reversed",reversalReason:reason}};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'liquor.daily_close.reversed','liquor_daily_closing',$4,$5::jsonb,$6::jsonb,$7)",
          [tenantId,shopId,userId,closingId,JSON.stringify(current),JSON.stringify(responseBody),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
        return{status:200,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){next(error);}
  });

  
  router.get("/tenants/:tenantId/shops/:shopId/liquor/documents",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      const kind=typeof req.query.kind==="string"?req.query.kind:"";
      const from=typeof req.query.from==="string"?req.query.from:"";
      const to=typeof req.query.to==="string"?req.query.to:"";
      if(!["purchase_bills","purchase_expenses","sales_bills"].includes(kind)||!isValidLiquorDate(from)||!isValidLiquorDate(to)||to<from){res.status(400).json({error:"A valid document kind and date range are required."});return;}
      const capability=kind==="sales_bills"?"liquor.counter_sale.create":"liquor.purchase.manage";
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},capability,async client=>{
        await assertWineShop(client,tenantId,shopId);
        if(kind==="purchase_bills"||kind==="purchase_expenses"){
          const rows=await client.query<Record<string,unknown>>(
            "SELECT r.id,r.receipt_number AS document_number,r.receipt_date::text AS document_date,r.supplier_name_snapshot AS party_name,r.supplier_reference,r.status,r.subtotal::text AS subtotal,r.charges_total::text AS charges_total,r.tax_total::text AS tax_total,r.line_tax_total::text AS line_tax_total,r.embedded_tax_total::text AS embedded_tax_total,r.separately_collected_tax_total::text AS separately_collected_tax_total,r.line_tcs_total::text AS line_tcs_total,r.non_creditable_tax_total::text AS non_creditable_tax_total,r.grand_total::text AS grand_total,r.notes,"+
            "COALESCE((SELECT jsonb_agg(jsonb_build_object('id',pl.id,'itemId',pl.item_id,'productName',trim(concat(i.brand,' ',i.name)),'cases',pl.case_quantity::text,'looseBottles',pl.loose_bottles::text,'bottlesPerCase',pl.bottles_per_case_snapshot,'receivedBottles',pl.received_bottles::text,'rateBasis',pl.rate_basis,'unitRate',pl.unit_rate::text,'discountAmount',pl.discount_amount::text,'lineCost',pl.line_cost::text,'landedCostPerBottle',pl.landed_cost_per_bottle::text,'taxSnapshot',pl.tax_snapshot) ORDER BY pl.id) FROM public.liquor_purchase_lines pl JOIN public.items i ON i.tenant_id=pl.tenant_id AND i.shop_id=pl.shop_id AND i.id=pl.item_id WHERE pl.tenant_id=r.tenant_id AND pl.shop_id=r.shop_id AND pl.receipt_id=r.id),'[]'::jsonb) AS lines,"+
            "COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'category',c.charge_category,'description',c.description,'amount',c.amount::text,'allocationMethod',c.allocation_method,'taxTreatment',c.tax_treatment,'sourceReference',c.source_reference,'componentCode',c.component_code,'taxableBase',c.taxable_base::text,'ratePercent',c.rate_percent::text) ORDER BY c.id) FROM public.liquor_purchase_charges c WHERE c.tenant_id=r.tenant_id AND c.shop_id=r.shop_id AND c.receipt_id=r.id),'[]'::jsonb) AS charges "+
            "FROM public.liquor_purchase_receipts r WHERE r.tenant_id=$1 AND r.shop_id=$2 AND r.receipt_date BETWEEN $3::date AND $4::date AND ($5::text<>'purchase_expenses' OR r.charges_total<>0 OR r.tax_total<>0 OR r.line_tax_total<>0 OR r.line_tcs_total<>0) ORDER BY r.receipt_date DESC,r.created_at DESC LIMIT 500",
            [tenantId,shopId,from,to,kind]);
          return {items:rows.rows,counterSales:[]};
        }
        const [wholesale,counter]=await Promise.all([
          client.query<Record<string,unknown>>(
            "SELECT inv.id,'wholesale'::text AS source_type,inv.invoice_number AS document_number,inv.document_date::text AS document_date,inv.party_name_snapshot AS party_name,inv.subtotal::text AS subtotal,inv.tax_total::text AS tax_total,inv.total_amount::text AS grand_total,inv.paid_amount::text AS paid_amount,inv.remaining_amount::text AS outstanding,inv.status,inv.notes,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id,'itemId',l.item_id,'productName',l.item_name_snapshot,'quantity',l.quantity::text,'unit',l.unit,'unitPrice',l.unit_price::text,'amountBeforeTax',l.amount_before_tax::text,'taxAmount',l.tax_amount::text,'totalAmount',l.total_amount::text,'snapshot',l.extra_snapshot) ORDER BY l.line_number) FROM public.invoice_lines l WHERE l.tenant_id=inv.tenant_id AND l.shop_id=inv.shop_id AND l.invoice_id=inv.id),'[]'::jsonb) AS lines FROM public.invoices inv WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status IN ('posted','part_paid','paid') AND inv.document_date BETWEEN $3::date AND $4::date AND EXISTS(SELECT 1 FROM public.party_ledger_entries ple WHERE ple.tenant_id=inv.tenant_id AND ple.shop_id=inv.shop_id AND ple.source_id=inv.id AND ple.source_type='liquor_wholesale_invoice') ORDER BY inv.document_date DESC,inv.created_at DESC LIMIT 500",
            [tenantId,shopId,from,to]),
          client.query<Record<string,unknown>>(
            "SELECT cs.id,'counter_sale'::text AS source_type,cs.sale_number AS document_number,cs.business_date::text AS document_date,'Counter Sale'::text AS party_name,'0.00'::text AS subtotal,cs.tax_total::text AS tax_total,cs.grand_total::text AS grand_total,cs.grand_total::text AS paid_amount,'0.00'::text AS outstanding,cs.status,cs.shift_name,cs.cash_total::text AS cash_total,cs.upi_total::text AS upi_total,cs.card_total::text AS card_total,cs.other_total::text AS other_total,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id,'itemId',l.item_id,'productName',trim(concat(i.brand,' ',i.name)),'quantity',l.bottle_quantity::text,'unit','BTL','unitPrice',l.unit_rate::text,'totalAmount',l.line_total::text,'paymentMode',l.payment_mode,'taxSnapshot',l.tax_snapshot) ORDER BY l.id) FROM public.liquor_counter_sale_lines l JOIN public.items i ON i.tenant_id=l.tenant_id AND i.shop_id=l.shop_id AND i.id=l.item_id WHERE l.tenant_id=cs.tenant_id AND l.shop_id=cs.shop_id AND l.counter_sale_id=cs.id),'[]'::jsonb) AS lines FROM public.liquor_counter_sales cs WHERE cs.tenant_id=$1 AND cs.shop_id=$2 AND cs.status='posted' AND cs.business_date BETWEEN $3::date AND $4::date ORDER BY cs.business_date DESC,cs.created_at DESC LIMIT 500",
            [tenantId,shopId,from,to])
        ]);
        return {items:wholesale.rows,counterSales:counter.rows};
      });
      res.setHeader("Cache-Control","no-store");res.json(result);
    }catch(error){next(error);}
  });

router.get("/tenants/:tenantId/shops/:shopId/liquor/reports/summary",async(req,res,next)=>{
    try{
      const {tenantId,shopId}=req.params;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      const from=typeof req.query.from==="string"?req.query.from:"",to=typeof req.query.to==="string"?req.query.to:"";
      const datePattern=/^\d{4}-\d{2}-\d{2}$/;
      if(!isValidLiquorDate(from)||!isValidLiquorDate(to)||to<from){res.status(400).json({error:"A valid from/to date range is required."});return;}
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"reports.operational.read",async client=>{
        await assertWineShop(client,tenantId,shopId);
                const purchases = await client.query<Record<string,unknown>>("SELECT receipt_date,count(*)::int AS receipt_count,sum(subtotal)::numeric(18,2)::text AS subtotal,sum(charges_total)::numeric(18,2)::text AS charges_total,sum(tax_total)::numeric(18,2)::text AS tax_total,sum(line_tax_total)::numeric(18,2)::text AS line_tax_total,sum(embedded_tax_total)::numeric(18,2)::text AS embedded_tax_total,sum(separately_collected_tax_total)::numeric(18,2)::text AS separately_collected_tax_total,sum(line_tcs_total)::numeric(18,2)::text AS line_tcs_total,sum(non_creditable_tax_total)::numeric(18,2)::text AS non_creditable_tax_total,sum(grand_total)::numeric(18,2)::text AS grand_total FROM public.liquor_purchase_receipts WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' AND receipt_date BETWEEN $3::date AND $4::date GROUP BY receipt_date ORDER BY receipt_date",[tenantId,shopId,from,to]);
        const sales = await client.query<Record<string,unknown>>("SELECT business_date,count(*)::int AS sale_count,sum(cash_total)::numeric(18,2)::text AS cash_total,sum(upi_total)::numeric(18,2)::text AS upi_total,sum(card_total)::numeric(18,2)::text AS card_total,sum(other_total)::numeric(18,2)::text AS other_total,sum(grand_total)::numeric(18,2)::text AS grand_total FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' AND business_date BETWEEN $3::date AND $4::date GROUP BY business_date ORDER BY business_date",[tenantId,shopId,from,to]);
        const wholesaleSales = await client.query<Record<string,unknown>>("SELECT inv.document_date,inv.invoice_number,p.id AS party_id,p.name AS party_name,inv.total_amount::numeric(18,2)::text AS total_amount FROM public.invoices inv JOIN public.parties p ON p.tenant_id=inv.tenant_id AND p.shop_id=inv.shop_id AND p.id=inv.party_id WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status='posted' AND inv.document_date BETWEEN $3::date AND $4::date AND EXISTS(SELECT 1 FROM public.party_ledger_entries ple WHERE ple.tenant_id=inv.tenant_id AND ple.shop_id=inv.shop_id AND ple.source_id=inv.id AND ple.source_type='liquor_wholesale_invoice') ORDER BY inv.document_date,inv.invoice_number",[tenantId,shopId,from,to]);
        const partySales = await client.query<Record<string,unknown>>("SELECT p.id AS party_id,p.name AS party_name,count(*)::int AS invoice_count,sum(inv.total_amount)::numeric(18,2)::text AS sales_total,sum(inv.remaining_amount)::numeric(18,2)::text AS outstanding_total FROM public.invoices inv JOIN public.parties p ON p.tenant_id=inv.tenant_id AND p.shop_id=inv.shop_id AND p.id=inv.party_id WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status IN ('posted','part_paid','paid') AND inv.document_date BETWEEN $3::date AND $4::date AND EXISTS(SELECT 1 FROM public.party_ledger_entries ple WHERE ple.tenant_id=inv.tenant_id AND ple.shop_id=inv.shop_id AND ple.source_id=inv.id AND ple.source_type='liquor_wholesale_invoice') GROUP BY p.id,p.name ORDER BY sum(inv.total_amount) DESC",[tenantId,shopId,from,to]);
        const returns = await client.query<Record<string,unknown>>(
          "SELECT id,invoice_number,document_type,document_date,party_name_snapshot,original_invoice_number,CASE WHEN original_counter_sale_id IS NOT NULL THEN 'counter_sale' WHEN original_document_id IS NOT NULL THEN 'wholesale_invoice' ELSE 'purchase_receipt' END AS original_source_type,liquor_return_settlement_mode,total_amount::numeric(18,2)::text AS total_amount,notes FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type IN ('sale_return','purchase_return') AND status='posted' AND document_date BETWEEN $3::date AND $4::date ORDER BY document_date DESC,created_at DESC",
          [tenantId,shopId,from,to]);
        const stock = await client.query<Record<string,unknown>>("SELECT i.id AS item_id,i.brand,i.name,p.volume_ml,p.bottles_per_case,COALESCE(sum(sb.quantity),0)::numeric(18,3)::text AS stock_bottles,COALESCE((SELECT pl.landed_cost_per_bottle FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id WHERE pl.tenant_id=p.tenant_id AND pl.shop_id=p.shop_id AND pl.item_id=p.item_id AND pr.status='posted' ORDER BY pr.receipt_date DESC,pr.created_at DESC LIMIT 1),0)::numeric(18,4)::text AS unit_cost,(COALESCE(sum(sb.quantity),0)*COALESCE((SELECT pl.landed_cost_per_bottle FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id WHERE pl.tenant_id=p.tenant_id AND pl.shop_id=p.shop_id AND pl.item_id=p.item_id AND pr.status='posted' ORDER BY pr.receipt_date DESC,pr.created_at DESC LIMIT 1),0))::numeric(18,2)::text AS stock_value FROM public.liquor_item_profiles p JOIN public.items i ON i.tenant_id=p.tenant_id AND i.shop_id=p.shop_id AND i.id=p.item_id LEFT JOIN public.stock_balances sb ON sb.tenant_id=p.tenant_id AND sb.shop_id=p.shop_id AND sb.item_id=p.item_id AND sb.batch_id IS NULL WHERE p.tenant_id=$1 AND p.shop_id=$2 AND i.is_active=true GROUP BY i.id,p.volume_ml,p.bottles_per_case,p.tenant_id,p.shop_id,p.item_id ORDER BY lower(i.brand),p.volume_ml",[tenantId,shopId]);
        const closings = await client.query<Record<string,unknown>>("SELECT id,business_date,shift_name,status,calculated_closing_value,physical_closing_value,variance_value,cash_total,upi_total,card_total FROM public.liquor_daily_closings WHERE tenant_id=$1 AND shop_id=$2 AND business_date BETWEEN $3::date AND $4::date ORDER BY business_date,shift_name",[tenantId,shopId,from,to]);
        const taxComponents = await client.query<Record<string,unknown>>("SELECT r.receipt_date,c.component_code,c.charge_category,c.tax_treatment,sum(c.taxable_base)::numeric(18,2)::text AS taxable_base,sum(c.amount)::numeric(18,2)::text AS tax_amount,max(c.rate_percent)::numeric(7,4)::text AS rate_percent,'purchase'::text AS source FROM public.liquor_purchase_charges c JOIN public.liquor_purchase_receipts r ON r.tenant_id=c.tenant_id AND r.shop_id=c.shop_id AND r.id=c.receipt_id WHERE c.tenant_id=$1 AND c.shop_id=$2 AND r.status='posted' AND r.receipt_date BETWEEN $3::date AND $4::date AND c.charge_category IN ('tcs','tax') GROUP BY r.receipt_date,c.component_code,c.charge_category,c.tax_treatment ORDER BY r.receipt_date,c.charge_category,c.component_code",[tenantId,shopId,from,to]);
        const salesTaxComponents = await client.query<Record<string,unknown>>(
          "WITH sale_tax AS ("+
          "SELECT pr.receipt_date AS receipt_date,t->>'name' AS component_code,t->>'kind' AS charge_category,CASE WHEN COALESCE((t->>'priceInclusive')::boolean,false) THEN 'informational' ELSE 'collected' END AS tax_treatment,"+
          "COALESCE((t->>'taxableBase')::numeric,0) AS taxable_base,COALESCE((t->>'amount')::numeric,0) AS tax_amount,COALESCE((t->>'ratePercent')::numeric,0) AS rate_percent,'purchase_line'::text AS source "+
          "FROM public.liquor_purchase_lines pl JOIN public.liquor_purchase_receipts pr ON pr.tenant_id=pl.tenant_id AND pr.shop_id=pl.shop_id AND pr.id=pl.receipt_id CROSS JOIN LATERAL jsonb_array_elements(COALESCE(pl.tax_snapshot->'components','[]'::jsonb)) t "+
          "WHERE pr.tenant_id=$1 AND pr.shop_id=$2 AND pr.status='posted' AND pr.receipt_date BETWEEN $3::date AND $4::date "+
          "UNION ALL "+
          "SELECT cs.business_date AS receipt_date,t->>'name' AS component_code,t->>'kind' AS charge_category,CASE WHEN COALESCE((t->>'includedInPrice')::boolean,false) THEN 'informational' ELSE 'collected' END AS tax_treatment,"+
          "COALESCE((t->>'taxableBase')::numeric,0) AS taxable_base,COALESCE((t->>'amount')::numeric,0) AS tax_amount,COALESCE((t->>'ratePercent')::numeric,0) AS rate_percent,'counter_sale'::text AS source "+
          "FROM public.liquor_counter_sale_lines l JOIN public.liquor_counter_sales cs ON cs.tenant_id=l.tenant_id AND cs.shop_id=l.shop_id AND cs.id=l.counter_sale_id CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.tax_snapshot->'lines','[]'::jsonb)) t "+
          "WHERE cs.tenant_id=$1 AND cs.shop_id=$2 AND cs.status='posted' AND cs.business_date BETWEEN $3::date AND $4::date "+
          "UNION ALL "+
          "SELECT inv.document_date,t->>'name',t->>'kind',CASE WHEN COALESCE((t->>'includedInPrice')::boolean,false) THEN 'informational' ELSE 'collected' END,"+
          "COALESCE((t->>'taxableBase')::numeric,0),COALESCE((t->>'amount')::numeric,0),COALESCE((t->>'ratePercent')::numeric,0),'wholesale_sale'::text "+
          "FROM public.invoice_lines l JOIN public.invoices inv ON inv.tenant_id=l.tenant_id AND inv.shop_id=l.shop_id AND inv.id=l.invoice_id CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.extra_snapshot->'liquorTaxBreakdown'->'lines','[]'::jsonb)) t "+
          "WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status='posted' AND inv.document_date BETWEEN $3::date AND $4::date "+
          "AND EXISTS(SELECT 1 FROM public.party_ledger_entries ple WHERE ple.tenant_id=inv.tenant_id AND ple.shop_id=inv.shop_id AND ple.source_id=inv.id AND ple.source_type='liquor_wholesale_invoice') "+
          "UNION ALL "+
          "SELECT inv.document_date,t->>'name',t->>'kind',CASE WHEN COALESCE((t->>'includedInPrice')::boolean,false) THEN 'informational' ELSE 'collected' END,"+
          "-COALESCE((t->>'taxableBase')::numeric,0),-COALESCE((t->>'amount')::numeric,0),COALESCE((t->>'ratePercent')::numeric,0),'sale_return'::text "+
          "FROM public.invoice_lines l JOIN public.invoices inv ON inv.tenant_id=l.tenant_id AND inv.shop_id=l.shop_id AND inv.id=l.invoice_id CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.extra_snapshot->'liquorTaxBreakdown'->'lines','[]'::jsonb)) t "+
          "WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale_return' AND inv.status='posted' AND inv.document_date BETWEEN $3::date AND $4::date "+
          "UNION ALL "+
          "SELECT inv.document_date,t->>'name',t->>'kind',CASE WHEN COALESCE((t->>'priceInclusive')::boolean,false) THEN 'informational' ELSE 'collected' END,"+
          "-COALESCE((t->>'taxableBase')::numeric,0),-COALESCE((t->>'amount')::numeric,0),COALESCE((t->>'ratePercent')::numeric,0),'purchase_return'::text "+
          "FROM public.invoice_lines l JOIN public.invoices inv ON inv.tenant_id=l.tenant_id AND inv.shop_id=l.shop_id AND inv.id=l.invoice_id CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.extra_snapshot->'liquorPurchaseTaxSnapshot'->'components','[]'::jsonb)) t "+
          "WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='purchase_return' AND inv.status='posted' AND inv.document_date BETWEEN $3::date AND $4::date) "+
          "SELECT receipt_date,component_code,charge_category,tax_treatment,sum(taxable_base)::numeric(18,2)::text AS taxable_base,sum(tax_amount)::numeric(18,2)::text AS tax_amount,max(rate_percent)::numeric(7,4)::text AS rate_percent,source "+
          "FROM sale_tax GROUP BY receipt_date,component_code,charge_category,tax_treatment,source ORDER BY receipt_date,source,charge_category,component_code",
          [tenantId,shopId,from,to]);
        const monthly = await client.query<Record<string,unknown>>("WITH monthly_rows AS (SELECT date_trunc('month',receipt_date)::date AS month,sum(grand_total) AS purchases,0::numeric AS counter_sales,0::numeric AS wholesale_sales FROM public.liquor_purchase_receipts WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' AND receipt_date BETWEEN $3::date AND $4::date GROUP BY 1 UNION ALL SELECT date_trunc('month',business_date)::date,sum(0::numeric),sum(grand_total),sum(0::numeric) FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' AND business_date BETWEEN $3::date AND $4::date GROUP BY 1 UNION ALL SELECT date_trunc('month',document_date)::date,sum(0::numeric),sum(0::numeric),sum(total_amount) FROM public.invoices inv WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status='posted' AND inv.document_date BETWEEN $3::date AND $4::date AND EXISTS(SELECT 1 FROM public.party_ledger_entries ple WHERE ple.tenant_id=inv.tenant_id AND ple.shop_id=inv.shop_id AND ple.source_id=inv.id AND ple.source_type='liquor_wholesale_invoice') GROUP BY 1) SELECT to_char(month,'YYYY-MM') AS month,sum(purchases)::numeric(18,2)::text AS purchases,sum(counter_sales)::numeric(18,2)::text AS counter_sales,sum(wholesale_sales)::numeric(18,2)::text AS wholesale_sales,(sum(counter_sales)+sum(wholesale_sales))::numeric(18,2)::text AS total_sales FROM monthly_rows GROUP BY month ORDER BY month",[tenantId,shopId,from,to]);
        const profitAndLoss = await client.query<Record<string,unknown>>("WITH counter_revenue AS (SELECT COALESCE(sum(grand_total),0) AS amount FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' AND business_date BETWEEN $3::date AND $4::date), wholesale_revenue AS (SELECT COALESCE(sum(total_amount),0) AS amount FROM public.invoices inv WHERE inv.tenant_id=$1 AND inv.shop_id=$2 AND inv.document_type='sale' AND inv.status IN ('posted','part_paid','paid') AND inv.document_date BETWEEN $3::date AND $4::date AND EXISTS(SELECT 1 FROM public.party_ledger_entries ple WHERE ple.tenant_id=inv.tenant_id AND ple.shop_id=inv.shop_id AND ple.source_id=inv.id AND ple.source_type='liquor_wholesale_invoice')), sale_return_revenue AS (SELECT COALESCE(sum(total_amount),0) AS amount FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type='sale_return' AND status='posted' AND document_date BETWEEN $3::date AND $4::date), counter_cost AS (SELECT COALESCE(sum(abs(sm.quantity_delta)*COALESCE(sm.unit_cost,0)),0) AS amount FROM public.stock_movements sm JOIN public.liquor_counter_sales cs ON cs.tenant_id=sm.tenant_id AND cs.shop_id=sm.shop_id AND cs.id=sm.source_id WHERE sm.tenant_id=$1 AND sm.shop_id=$2 AND sm.source_type='liquor_counter_sale' AND cs.business_date BETWEEN $3::date AND $4::date), wholesale_cost AS (SELECT COALESCE(sum(abs(sm.quantity_delta)*COALESCE(sm.unit_cost,0)),0) AS amount FROM public.stock_movements sm JOIN public.invoices inv ON inv.tenant_id=sm.tenant_id AND inv.shop_id=sm.shop_id AND inv.id=sm.source_id WHERE sm.tenant_id=$1 AND sm.shop_id=$2 AND sm.source_type='liquor_wholesale_sale' AND inv.document_date BETWEEN $3::date AND $4::date), sale_return_cost AS (SELECT COALESCE(sum(abs(sm.quantity_delta)*COALESCE(sm.unit_cost,0)),0) AS amount FROM public.stock_movements sm JOIN public.invoices ri ON ri.tenant_id=sm.tenant_id AND ri.shop_id=sm.shop_id AND ri.id=sm.source_id WHERE sm.tenant_id=$1 AND sm.shop_id=$2 AND sm.source_type='liquor_return_document' AND sm.movement_type='sale_return' AND ri.document_date BETWEEN $3::date AND $4::date), breakage_cost AS (SELECT COALESCE(sum(abs(sm.quantity_delta)*COALESCE(sm.unit_cost,0)),0) AS amount FROM public.stock_movements sm WHERE sm.tenant_id=$1 AND sm.shop_id=$2 AND sm.source_type='liquor_stock_event' AND sm.movement_type IN ('breakage','wastage') AND sm.occurred_at >= ($3::date::timestamp AT TIME ZONE (SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2)) AND sm.occurred_at < (($4::date+1)::timestamp AT TIME ZONE (SELECT timezone FROM public.shops WHERE tenant_id=$1 AND id=$2))) SELECT (cr.amount+wr.amount-sr.amount)::numeric(18,2)::text AS sales_revenue,(cc.amount+wc.amount-src.amount)::numeric(18,2)::text AS cost_of_goods_sold,bc.amount::numeric(18,2)::text AS breakage_expense,(cr.amount+wr.amount-sr.amount-cc.amount-wc.amount+src.amount)::numeric(18,2)::text AS gross_profit,(cr.amount+wr.amount-sr.amount-cc.amount-wc.amount+src.amount-bc.amount)::numeric(18,2)::text AS net_after_breakage FROM counter_revenue cr,wholesale_revenue wr,sale_return_revenue sr,counter_cost cc,wholesale_cost wc,sale_return_cost src,breakage_cost bc",[tenantId,shopId,from,to])
        return{purchases:purchases.rows,counterSales:sales.rows,wholesaleSales:wholesaleSales.rows,returns:returns.rows,partySales:partySales.rows,stock:stock.rows,closings:closings.rows,taxComponents:[...taxComponents.rows,...salesTaxComponents.rows],monthly:monthly.rows,profitAndLoss:profitAndLoss.rows[0]??{sales_revenue:"0.00",cost_of_goods_sold:"0.00",breakage_expense:"0.00",gross_profit:"0.00",net_after_breakage:"0.00"}};
      });
      res.setHeader("Cache-Control","no-store");res.json(result);
    }catch(error){next(error);}
  });

  router.use((error: unknown, _req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    const status = (error as { status?: number })?.status;
    if (status === 404) {
      res.status(404).json({ error: error instanceof Error ? error.message : "Liquor resource was not found." });
      return;
    }
    next(error);
  });

  return router;
}
