import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const MONEY = /^(?:0|[1-9]\\d{0,13})(?:\\.\\d{1,2})?$/;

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
  if (result.rows[0]?.business_type !== "wine_shop" || result.rows[0]?.status !== "active") {
    const error = new Error("Liquor features are available only for an active Wine Shop.");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
}

export function createLiquorRouter(pool: CloudPgPool) {
  const router = Router();
  router.use(createCloudSessionMiddleware(pool));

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
          "INSERT INTO public.liquor_item_profiles(tenant_id,shop_id,item_id,volume_ml,base_unit,bottles_per_case,pack_description,product_category) " +
          "VALUES($1,$2,$3,$4,'BTL',$5,$6,$7)",
          [tenantId,shopId,itemId,input.volumeMl,input.bottlesPerCase,input.packDescription,input.productCategory]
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
          "UPDATE public.liquor_item_profiles SET volume_ml=$4,bottles_per_case=$5,pack_description=$6,product_category=$7 WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3",
          [tenantId,shopId,itemId,updated.volumeMl,updated.bottlesPerCase,updated.packDescription,updated.productCategory]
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
    } catch (error) { next(error); }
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
