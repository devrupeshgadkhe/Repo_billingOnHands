import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const SETTING_KEY = "liquor_tax_rules";
const SALES_TCS_EFFECTIVE_DATE = "2026-04-01";

export type CloudLiquorTaxRule = {
  id: string;
  name: string;
  kind: "vat" | "gst" | "tcs" | "excise" | "other";
  ratePercent: number;
  productTypes: string[];
  appliesTo: Array<"purchase" | "wholesale_sale" | "counter_sale">;
  effectiveFrom: string;
  effectiveTo?: string;
  enabled: boolean;
  priceInclusive: boolean;
  collectFromBuyer: boolean;
};

const validDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export function parseCloudLiquorTaxRules(value: unknown): CloudLiquorTaxRule[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const ids = new Set<string>();
  const rules: CloudLiquorTaxRule[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
    const row = candidate as Record<string, unknown>;
    const allowed = new Set(["id","name","kind","ratePercent","productTypes","appliesTo","effectiveFrom","effectiveTo","enabled","priceInclusive","collectFromBuyer"]);
    if (Object.keys(row).some(key => !allowed.has(key)) || Object.keys(row).length !== allowed.size && Object.keys(row).length !== allowed.size - 1) return null;
    if (typeof row.id !== "string" || !/^[A-Za-z0-9._:-]{1,100}$/.test(row.id) || ids.has(row.id)) return null;
    if (typeof row.name !== "string" || !row.name.trim() || row.name.trim().length > 120) return null;
    if (!["vat","gst","tcs","excise","other"].includes(String(row.kind))) return null;
    if (typeof row.ratePercent !== "number" || !Number.isFinite(row.ratePercent) || row.ratePercent < 0 || row.ratePercent > 1000) return null;
    if (!Array.isArray(row.productTypes) || row.productTypes.length > 50 || row.productTypes.some(x => typeof x !== "string" || !x.trim() || x.trim().length > 80)) return null;
    if (!Array.isArray(row.appliesTo) || row.appliesTo.length < 1 || row.appliesTo.length > 3 ||
      row.appliesTo.some(x => !["purchase","wholesale_sale","counter_sale"].includes(String(x))) ||
      new Set(row.appliesTo).size !== row.appliesTo.length) return null;
    if (!validDate(row.effectiveFrom) || (row.effectiveTo !== undefined && !validDate(row.effectiveTo)) ||
      (typeof row.effectiveTo === "string" && row.effectiveTo < row.effectiveFrom)) return null;
    if (typeof row.enabled !== "boolean" || typeof row.priceInclusive !== "boolean" || typeof row.collectFromBuyer !== "boolean") return null;

    const appliesToSale = row.appliesTo.some(x => x === "counter_sale" || x === "wholesale_sale");
    if (row.kind === "tcs" && appliesToSale &&
      (row.effectiveTo === undefined || row.effectiveTo >= SALES_TCS_EFFECTIVE_DATE) &&
      row.effectiveFrom <= SALES_TCS_EFFECTIVE_DATE &&
      (row.ratePercent !== 2 || row.priceInclusive || !row.collectFromBuyer)) return null;
    if (row.kind === "tcs" && appliesToSale && row.effectiveFrom >= SALES_TCS_EFFECTIVE_DATE &&
      (row.ratePercent !== 2 || row.priceInclusive || !row.collectFromBuyer)) return null;

    ids.add(row.id);
    rules.push({
      id: row.id, name: row.name.trim(), kind: row.kind as CloudLiquorTaxRule["kind"],
      ratePercent: row.ratePercent, productTypes: row.productTypes.map(x => (x as string).trim()),
      appliesTo: row.appliesTo as CloudLiquorTaxRule["appliesTo"], effectiveFrom: row.effectiveFrom,
      ...(row.effectiveTo ? { effectiveTo: row.effectiveTo as string } : {}),
      enabled: row.enabled, priceInclusive: row.priceInclusive, collectFromBuyer: row.collectFromBuyer
    });
  }
  return rules;
}

export function readCloudLiquorTaxRules(value: unknown): CloudLiquorTaxRule[] {
  if (value === undefined || value === null) return [];
  const parsed = typeof value === "string" ? (() => { try { return JSON.parse(value); } catch { return null; } })() : value;
  const rules = parseCloudLiquorTaxRules(parsed);
  if (!rules) throw new Error("Stored liquor tax rules are invalid; review the tax settings before posting sales.");
  return rules;
}

async function assertLiquorShop(client: { query<T>(sql: string, values?: readonly unknown[]): Promise<{ rows: T[] }> }, tenantId: string, shopId: string) {
  const result = await client.query<{ business_type: string; status: string }>(
    "SELECT business_type,status FROM public.shops WHERE tenant_id=$1 AND id=$2", [tenantId, shopId]
  );
  if (!["wine_shop","liquor_shop"].includes(result.rows[0]?.business_type) || result.rows[0]?.status !== "active") {
    const error = new Error("Liquor tax settings are available only for an active Wine/Liquor Shop.") as Error & { status?: number };
    error.status = 404;
    throw error;
  }
}

export function createLiquorTaxSettingsRouter(
  pool: CloudPgPool,
  sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)
) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/settings/liquor-tax", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const rules = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "shop.profile.read", async client => {
        await assertLiquorShop(client, tenantId, shopId);
        const result = await client.query<{ setting_value: unknown }>(
          "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key=$3",
          [tenantId, shopId, SETTING_KEY]
        );
        return readCloudLiquorTaxRules(result.rows[0]?.setting_value);
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ rules });
    } catch (error) { next(error); }
  });

  router.put("/tenants/:tenantId/shops/:shopId/settings/liquor-tax", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const key = req.get("idempotency-key");
      if (!key || !IDEMPOTENCY.test(key)) { res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return; }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 || !("rules" in body)) {
        res.status(400).json({ error: "Liquor tax settings must contain only a rules array." }); return;
      }
      const rules = parseCloudLiquorTaxRules(body.rules);
      if (!rules) { res.status(400).json({ error: "Tax rules are invalid. Check unique IDs, scopes, rates, dates and statutory TCS settings." }); return; }
      const hash = createHash("sha256").update(JSON.stringify({ rules })).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "shop.settings.manage", async client => {
        await assertLiquorShop(client, tenantId, shopId);
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()", [tenantId, shopId, key]);
        const reserved = await client.query<{ id: string }>(
          "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
          [tenantId, shopId, key, hash]
        );
        if (!reserved.rows[0]) {
          const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
            "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
            [tenantId, shopId, key]
          );
          const old = prior.rows[0];
          if (!old || old.request_hash !== hash) return { status: 409, body: { error: "Idempotency key was already used for a different request." } };
          if (old.response_status && old.response_body) return { status: old.response_status, body: old.response_body };
          return { status: 409, body: { error: "A request with this idempotency key is still processing." } };
        }
        const beforeResult = await client.query<{ setting_value: unknown }>(
          "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key=$3 FOR UPDATE",
          [tenantId, shopId, SETTING_KEY]
        );
        const before = beforeResult.rows[0]?.setting_value ?? null;
        const saved = await client.query<{ setting_value: unknown }>(
          "INSERT INTO public.shop_settings(tenant_id,shop_id,setting_key,setting_value,schema_version,updated_at) VALUES($1,$2,$3,$4::jsonb,1,clock_timestamp()) ON CONFLICT(tenant_id,shop_id,setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,schema_version=1,updated_at=clock_timestamp() RETURNING setting_value",
          [tenantId, shopId, SETTING_KEY, JSON.stringify(rules)]
        );
        const after = readCloudLiquorTaxRules(saved.rows[0]?.setting_value ?? rules);
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'shop.liquor_tax.settings.updated','shop_settings',$4::jsonb,$5::jsonb,$6)",
          [tenantId, shopId, userId, before === null ? null : JSON.stringify(before), JSON.stringify(after), randomUUID()]
        );
        const responseBody = { rules: after };
        await client.query("UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
          [tenantId, shopId, key, JSON.stringify(responseBody)]);
        return { status: 200, body: responseBody };
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  return router;
}
