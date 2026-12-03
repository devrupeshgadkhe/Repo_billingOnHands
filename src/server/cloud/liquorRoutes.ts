import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const MONEY = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;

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
      if (!receiptNumber || receiptNumber.length > 80 || !datePattern.test(receiptDate) || Number.isNaN(Date.parse(receiptDate + "T00:00:00Z"))) { res.status(400).json({ error: "Receipt number and valid receipt date are required." }); return; }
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
      let lines: Array<{ itemId: string; caseQuantity: string; looseBottles: string; rateBasis: "bottle" | "case"; unitRate: string }>;
      let charges: Array<{ category: string; description: string | null; amount: string; allocationMethod: "quantity" | "value" | "equal"; taxTreatment: string; sourceReference: string | null }>;
      try {
        lines = linesRaw.map((value, index) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Purchase line " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          const itemId = String(row.itemId ?? "");
          if (!UUID.test(itemId)) throw new TypeError("Purchase line " + (index + 1) + " needs a valid liquor product.");
          const caseQuantity = money(row.caseQuantity ?? "0", "Case quantity", 3);
          const looseBottles = money(row.looseBottles ?? "0", "Loose bottle quantity", 3);
          if (Number(caseQuantity) + Number(looseBottles) <= 0 || !Number.isInteger(Number(caseQuantity)) || !Number.isInteger(Number(looseBottles))) throw new TypeError("Case and loose bottle quantities must be whole numbers and total more than zero.");
          if (row.rateBasis !== "bottle" && row.rateBasis !== "case") throw new TypeError("Purchase rate basis must be bottle or case.");
          return { itemId, caseQuantity, looseBottles, rateBasis: row.rateBasis, unitRate: money(row.unitRate, "Purchase rate", 4) };
        });
        charges = chargesRaw.map((value, index) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Purchase charge " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          const category = String(row.category ?? "");
          const allocationMethod = row.allocationMethod;
          const taxTreatment = String(row.taxTreatment ?? "review_required");
          if (!["freight","hamali","loading","unloading","other"].includes(category)) throw new TypeError("Purchase charge category is invalid.");
          if (!["quantity","value","equal"].includes(String(allocationMethod))) throw new TypeError("Purchase charge allocation must be quantity, value or equal.");
          if (!["creditable","non_creditable","withheld_receivable","informational","review_required"].includes(taxTreatment)) throw new TypeError("Purchase charge tax treatment is invalid.");
          const description = row.description == null ? null : String(row.description).trim();
          if (description && description.length > 200) throw new TypeError("Purchase charge description is too long.");
          const sourceReference = row.sourceReference == null ? null : String(row.sourceReference).trim();
          if (sourceReference && sourceReference.length > 120) throw new TypeError("Purchase charge source reference is too long.");
          return { category, description, amount: money(row.amount, "Purchase charge"), allocationMethod: allocationMethod as "quantity" | "value" | "equal", taxTreatment, sourceReference };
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
        const godown = await client.query<{ id: string }>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId,shopId,body.godownId]);
        if (!godown.rows[0]) return { status: 400, body: { error: "Stock location was not found for this shop." } };
        let supplierSnapshot = supplierName;
        if (supplierPartyId) {
          const supplier = await client.query<{ name: string; party_type: string }>("SELECT name,party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true", [tenantId,shopId,supplierPartyId]);
          if (!supplier.rows[0] || !["supplier","both"].includes(supplier.rows[0].party_type)) return { status: 400, body: { error: "Selected party is not an active supplier." } };
          supplierSnapshot = supplier.rows[0].name;
        }
        const profiles = await client.query<{ item_id: string; bottles_per_case: number; brand: string; name: string }>(
          "SELECT p.item_id,p.bottles_per_case,i.brand,i.name FROM public.liquor_item_profiles p JOIN public.items i ON i.tenant_id=p.tenant_id AND i.shop_id=p.shop_id AND i.id=p.item_id WHERE p.tenant_id=$1 AND p.shop_id=$2 AND p.item_id=ANY($3::uuid[]) AND i.is_active=true",
          [tenantId,shopId,lines.map(x=>x.itemId)]
        );
        const profileMap = new Map(profiles.rows.map(x=>[x.item_id,x]));
        if (profileMap.size !== new Set(lines.map(x=>x.itemId)).size) return { status: 400, body: { error: "Every purchase line must reference an active Wine Shop product." } };
        const prepared = lines.map(line => {
          const profile = profileMap.get(line.itemId)!;
          const received = Number(line.caseQuantity) * Number(profile.bottles_per_case) + Number(line.looseBottles);
          const lineCost = line.rateBasis === "case"
            ? Number(line.caseQuantity) * Number(line.unitRate) + Number(line.looseBottles) * Number(line.unitRate) / Number(profile.bottles_per_case)
            : received * Number(line.unitRate);
          return { ...line, profile, received, lineCost: Number(lineCost.toFixed(2)) };
        });
        const subtotal = Number(prepared.reduce((sum,line)=>sum+line.lineCost,0).toFixed(2));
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
        const chargesTotal = Number(charges.reduce((sum,x)=>sum+Number(x.amount),0).toFixed(2));
        const taxTotal = Number(charges.filter(x=>x.taxTreatment==="creditable"||x.taxTreatment==="withheld_receivable").reduce((sum,x)=>sum+Number(x.amount),0).toFixed(2));
        const grandTotal = Number((subtotal+chargesTotal).toFixed(2));
        const receiptInsert = await client.query<{ id: string }>(
          "INSERT INTO public.liquor_purchase_receipts(tenant_id,shop_id,receipt_number,receipt_date,supplier_party_id,supplier_name_snapshot,supplier_reference,status,subtotal,charges_total,tax_total,grand_total,notes,created_by,posted_at) " +
          "VALUES($1,$2,$3,$4,$5,$6,$7,'posted',$8,$9,$10,$11,$12,$13,now()) RETURNING id",
          [tenantId,shopId,receiptNumber,receiptDate,supplierPartyId,supplierSnapshot,supplierReference||null,subtotal.toFixed(2),chargesTotal.toFixed(2),taxTotal.toFixed(2),grandTotal.toFixed(2),notes||null,userId]
        );
        const receiptId = receiptInsert.rows[0]?.id;
        if (!receiptId) throw new Error("Purchase receipt could not be created.");
        for (const charge of allocated) {
          await client.query(
            "INSERT INTO public.liquor_purchase_charges(tenant_id,shop_id,receipt_id,charge_category,description,amount,allocation_method,tax_treatment,source_reference) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [tenantId,shopId,receiptId,charge.category,charge.description,charge.amount,charge.allocationMethod,charge.taxTreatment,charge.sourceReference]
          );
        }
        const lineResults = [];
        for (let index=0; index<prepared.length; index++) {
          const line = prepared[index]!;
          const chargeAllocation = allocated.map(charge=>({ category:charge.category, amount:charge.allocations[index], taxTreatment:charge.taxTreatment, includeInLandedCost:charge.includeInLandedCost }));
          const landedCharge = allocated.filter(x=>x.includeInLandedCost).reduce((sum,x)=>sum+x.allocations[index],0);
          const landed = Number(((line.lineCost+landedCharge)/line.received).toFixed(4));
          const lineInsert = await client.query<{ id: string }>(
            "INSERT INTO public.liquor_purchase_lines(tenant_id,shop_id,receipt_id,item_id,case_quantity,loose_bottles,bottles_per_case_snapshot,received_bottles,rate_basis,unit_rate,line_cost,landed_cost_per_bottle,allocation_snapshot) " +
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb) RETURNING id",
            [tenantId,shopId,receiptId,line.itemId,line.caseQuantity,line.looseBottles,line.profile.bottles_per_case,line.received,line.rateBasis,line.unitRate,line.lineCost.toFixed(2),landed.toFixed(4),JSON.stringify(chargeAllocation)]
          );
          const lineId = lineInsert.rows[0]?.id;
          if (!lineId) throw new Error("Purchase line could not be created.");
          await client.query(
            "INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,$5) " +
            "ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO UPDATE SET quantity=public.stock_balances.quantity+EXCLUDED.quantity,updated_at=now()",
            [tenantId,shopId,line.itemId,body.godownId,line.received]
          );
          await client.query(
            "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,actor_user_id,reason) " +
            "VALUES($1,$2,$3,$4,NULL,'purchase',$5,'BTL','liquor_purchase_receipt',$6,$7,$8,$9,'Liquor purchase inward')",
            [tenantId,shopId,line.itemId,body.godownId,line.received,receiptId,lineId,landed.toFixed(4),userId]
          );
          lineResults.push({ id:lineId,itemId:line.itemId,receivedBottles:line.received,landedCostPerBottle:landed });
        }
        const responseBody = { receipt: { id:receiptId,receiptNumber,receiptDate,status:"posted",subtotal:subtotal.toFixed(2),chargesTotal:chargesTotal.toFixed(2),taxTotal:taxTotal.toFixed(2),grandTotal:grandTotal.toFixed(2),lines:lineResults } };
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
