import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";
import { hasShopCapability } from "./shopAuthorization.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const MONEY = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;
const PRICE = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/;
const QTY = /^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/;
type QuoteLine = { itemId: string | null; itemName: string; hsn: string; quantity: string; unit: string; unitPrice: string; discountAmount: string; gstRate: string };

function round2(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function sendDbError(error: unknown, res: { status(code: number): { json(body: unknown): void } }) {
  const code = (error as { code?: string })?.code;
  if (code === "23505") { res.status(409).json({ error: "A quotation with this number already exists." }); return true; }
  if (code === "23503" || code === "23514") { res.status(400).json({ error: "Quotation references or values violate a business constraint." }); return true; }
  return false;
}

export function createQuotationRouter(pool: CloudPgPool, sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/quotations", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const status = typeof req.query.status === "string" ? req.query.status : "";
      if (q.length > 100 || (status && !["draft","sent","accepted","converted","rejected","expired","cancelled"].includes(status))) {
        res.status(400).json({ error: "Quotation filters are invalid." }); return;
      }
      const result = await withAuthorizedShopTransaction(
        pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "quotation.manage",
        async client => {
          const rows = await client.query(
            "SELECT q.id,q.quotation_number,q.quotation_date,q.valid_until,q.party_id,q.party_name_snapshot," +
            "CASE WHEN q.valid_until IS NOT NULL AND q.status IN ('draft','sent','accepted') AND (now() AT TIME ZONE COALESCE((SELECT s.timezone FROM public.shops s WHERE s.tenant_id=q.tenant_id AND s.id=q.shop_id),'UTC'))::date > q.valid_until THEN 'expired' ELSE q.status END AS status,q.subtotal::text,q.discount_total::text,q.tax_total::text,q.total_amount::text,q.notes,q.terms," +
            "q.converted_invoice_id,q.created_at,q.updated_at " +
            "FROM public.quotations q WHERE q.tenant_id=$1 AND q.shop_id=$2 " +
            "AND ($3='' OR position(lower($3) in lower(q.quotation_number))>0 OR position(lower($3) in lower(q.party_name_snapshot))>0) " +
            "AND ($4='' OR CASE WHEN q.valid_until IS NOT NULL AND q.status IN ('draft','sent','accepted') AND (now() AT TIME ZONE COALESCE((SELECT s.timezone FROM public.shops s WHERE s.tenant_id=q.tenant_id AND s.id=q.shop_id),'UTC'))::date > q.valid_until THEN 'expired' ELSE q.status END=$4) ORDER BY q.quotation_date DESC,q.created_at DESC LIMIT 200",
            [tenantId, shopId, q, status]
          );
          return { items: rows.rows };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (error) { if (!sendDbError(error, res)) next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/quotations", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const key = req.get("idempotency-key");
      if (!key || !IDEMPOTENCY.test(key)) { res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return; }
      const body = req.body as Record<string, unknown> | null;
      const allowed = new Set(["quotationNumber","quotationDate","validUntil","partyId","notes","terms","lines","extraCharges","discountAmount"]);
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !allowed.has(k))) {
        res.status(400).json({ error: "A quotation with supported properties is required." }); return;
      }
      const quotationNumber = typeof body.quotationNumber === "string" ? body.quotationNumber.trim() : "";
      const quotationDate = typeof body.quotationDate === "string" ? body.quotationDate : "";
      const validUntil = body.validUntil === undefined || body.validUntil === "" || body.validUntil === null ? null : String(body.validUntil);
      const partyId = body.partyId === undefined || body.partyId === "" || body.partyId === null ? null : String(body.partyId);
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      const terms = typeof body.terms === "string" ? body.terms.trim() : "";
      const validDate = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const parsed = new Date(value + "T00:00:00Z"); return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; };
      if (!quotationNumber || quotationNumber.length > 80 || !validDate(quotationDate) ||
          (validUntil !== null && (!validDate(validUntil) || validUntil < quotationDate)) ||
          (!partyId || !UUID.test(partyId)) || notes.length > 2000 || terms.length > 5000) {
        res.status(400).json({ error: "Quotation number, dates, party and notes must be valid." }); return;
      }
      if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 200) {
        res.status(400).json({ error: "A quotation must contain between 1 and 200 lines." }); return;
      }
      let lines: QuoteLine[];
      try {
        lines = body.lines.map((value, index) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Quotation line " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          const lineFields = new Set(["itemId","itemName","hsn","quantity","unit","unitPrice","discountAmount","gstRate"]);
          if (Object.keys(row).some(field => !lineFields.has(field))) throw new TypeError("Quotation line " + (index + 1) + " contains unsupported properties.");
          const itemId = row.itemId === undefined || row.itemId === null || row.itemId === "" ? null : String(row.itemId);
          const itemName = typeof row.itemName === "string" ? row.itemName.trim() : "";
          const hsn = typeof row.hsn === "string" ? row.hsn.trim() : "";
          const quantity = String(row.quantity ?? ""), unit = typeof row.unit === "string" ? row.unit.trim() : "";
          const unitPrice = String(row.unitPrice ?? ""), discountAmount = String(row.discountAmount ?? "0"), gstRate = String(row.gstRate ?? "0");
          if ((itemId !== null && !UUID.test(itemId)) || !itemName || itemName.length > 200 || hsn.length > 20 ||
              !QTY.test(quantity) || Number(quantity) <= 0 || !unit || unit.length > 20 ||
              !PRICE.test(unitPrice) || !MONEY.test(discountAmount) ||
              !/^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/.test(gstRate) || Number(gstRate) > 100 ||
              Number(discountAmount) > Number(quantity) * Number(unitPrice)) {
            throw new TypeError("Quotation line " + (index + 1) + " has invalid item, quantity, unit, price, discount or GST.");
          }
          return { itemId, itemName, hsn, quantity, unit, unitPrice, discountAmount, gstRate };
        });
      } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Quotation lines are invalid." }); return; }

      if (!lines.some(line => line.itemId)) { res.status(400).json({ error: "At least one catalog item is required in a quotation." }); return; }
      const discountAmount = String(body.discountAmount ?? "0");
      if (!MONEY.test(discountAmount)) { res.status(400).json({ error: "Overall discount must be a valid non-negative amount." }); return; }
      const rawExtraCharges: unknown = body.extraCharges ?? [];
      if (!Array.isArray(rawExtraCharges) || rawExtraCharges.length > 50) { res.status(400).json({ error: "Extra charges must contain no more than 50 entries." }); return; }
      let extraCharges: { title: string; amount: string }[];
      try { extraCharges = rawExtraCharges.map((value: unknown, index: number) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Extra charge " + (index + 1) + " is invalid.");
        const row = value as Record<string, unknown>;
        if (Object.keys(row).some(field => !["title","amount"].includes(field))) throw new TypeError("Extra charge " + (index + 1) + " contains unsupported properties.");
        const title = typeof row.title === "string" ? row.title.trim() : "";
        const amount = String(row.amount ?? "");
        if (!title || title.length > 100 || !MONEY.test(amount) || Number(amount) <= 0) throw new TypeError("Extra charge " + (index + 1) + " must have a title and positive amount.");
        return { title, amount };
      }); } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Extra charges are invalid." }); return; }

      const canonical = { quotationNumber, quotationDate, validUntil, partyId, notes, terms, lines, discountAmount, extraCharges };
      const hash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(
        pool, { userId, tenantId, shopId }, "quotation.manage",
        async client => {
          await client.query(
            "DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",
            [tenantId, shopId, key]
          );
          const inserted = await client.query<{ id: string }>(
            "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
            [tenantId, shopId, key, hash]
          );
          if (!inserted.rows[0]) {
            const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
              "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
              [tenantId, shopId, key]
            );
            const previous = prior.rows[0];
            if (previous?.request_hash === hash && previous.response_status && previous.response_body) {
              return { status: previous.response_status, body: previous.response_body };
            }
            return { status: 409, body: { error: "Idempotency key conflict." } };
          }

          let party = { name: "", phone: "", address: "", gstin: "" };
          if (partyId) {
            const found = await client.query<{ name: string; phone: string; address: string; gstin: string }>(
              "SELECT name,phone,address,gstin FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true AND party_type IN ('customer','both')",
              [tenantId, shopId, partyId]
            );
            if (!found.rows[0]) {
              const out = { error: "Selected party was not found in this shop." };
              await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3", [tenantId, shopId, key, JSON.stringify(out)]);
              return { status: 400, body: out };
            }
            party = found.rows[0];
          }

          const linkedIds = [...new Set(lines.flatMap(line => line.itemId ? [line.itemId] : []))];
          const itemRows = linkedIds.length ? await client.query<{ id: string; name: string; hsn: string; base_unit: string }>(
            "SELECT id,name,hsn,base_unit FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",
            [tenantId, shopId, linkedIds]
          ) : { rows: [] as { id: string; name: string; hsn: string; base_unit: string }[] };
          const itemMap = new Map(itemRows.rows.map(item => [item.id, item]));
          if (itemMap.size !== linkedIds.length) {
            const out = { error: "Every linked item must be active and belong to this shop." };
            await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3", [tenantId, shopId, key, JSON.stringify(out)]);
            return { status: 400, body: out };
          }

          const prepared = lines.map(line => {
            const item = line.itemId ? itemMap.get(line.itemId) : undefined;
            const gross = Number(line.quantity) * Number(line.unitPrice);
            const taxable = round2(gross - Number(line.discountAmount));
            const tax = round2(taxable * Number(line.gstRate) / 100);
            return { ...line, item, taxable, tax, total: round2(taxable + tax) };
          });
          const subtotal = round2(prepared.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitPrice), 0));
          const discount = round2(prepared.reduce((sum, line) => sum + Number(line.discountAmount), 0));
          const tax = round2(prepared.reduce((sum, line) => sum + line.tax, 0));
          const extraChargesTotal = round2(extraCharges.reduce((sum, charge) => sum + Number(charge.amount), 0));
          const overallDiscount = Number(discountAmount);
          if (overallDiscount > subtotal - discount) {
            const out = { error: "Overall discount cannot exceed the taxable subtotal." };
            await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3", [tenantId, shopId, key, JSON.stringify(out)]);
            return { status: 400, body: out };
          }
          const total = round2(subtotal - discount - overallDiscount + tax + extraChargesTotal);
          const saved = await client.query<{ id: string }>(
            "INSERT INTO public.quotations(tenant_id,shop_id,quotation_number,quotation_date,valid_until,party_id,party_name_snapshot,party_phone_snapshot,party_address_snapshot,party_gstin_snapshot,status,subtotal,discount_total,tax_total,total_amount,notes,terms,created_by) " +
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'draft',$11,$12,$13,$14,$15,$16,$17) RETURNING id",
            [tenantId, shopId, quotationNumber, quotationDate, validUntil, partyId, party.name, party.phone, party.address, party.gstin, subtotal.toFixed(2), (discount + overallDiscount).toFixed(2), tax.toFixed(2), total.toFixed(2), notes, terms, userId]
          );
          const quotationId = saved.rows[0]?.id;
          if (!quotationId) throw new Error("Quotation could not be saved.");
          for (let index = 0; index < prepared.length; index++) {
            const line = prepared[index]!;
            await client.query(
              "INSERT INTO public.quotation_lines(tenant_id,shop_id,quotation_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,discount_amount,gst_rate,tax_amount,total_amount,extra_snapshot) " +
              "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)",
              [tenantId, shopId, quotationId, index + 1, line.itemId, line.item?.name ?? line.itemName, line.item?.hsn ?? line.hsn, line.quantity, line.item?.base_unit ?? line.unit, line.unitPrice, line.discountAmount, line.gstRate, line.tax.toFixed(2), line.total.toFixed(2), JSON.stringify({ amountBeforeTax: line.taxable })]
            );
          }
          for (const charge of extraCharges) {
            await client.query(
              "INSERT INTO public.quotation_charges(tenant_id,shop_id,quotation_id,title,amount) VALUES($1,$2,$3,$4,$5)",
              [tenantId, shopId, quotationId, charge.title, charge.amount]
            );
          }
          const response = { quotation: { id: quotationId, quotationNumber, quotationDate, validUntil, status: "draft", subtotal: subtotal.toFixed(2), discountTotal: (discount + overallDiscount).toFixed(2), taxTotal: tax.toFixed(2), extraChargesTotal: extraChargesTotal.toFixed(2), totalAmount: total.toFixed(2) } };
          await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3", [tenantId, shopId, key, JSON.stringify(response)]);
          return { status: 201, body: response };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) { if (!sendDbError(error, res)) next(error); }
  });


  // Detail endpoint is the source of truth for the edit form. Every query is
  // scoped by tenant + shop + quotation to prevent cross-shop disclosure.
  router.get("/tenants/:tenantId/shops/:shopId/quotations/:quotationId", async (req, res, next) => {
    try {
      const { tenantId, shopId, quotationId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId) || !UUID.test(quotationId)) {
        res.status(400).json({ error: "Valid tenant, shop and quotation IDs are required." });
        return;
      }
      const result = await withAuthorizedShopTransaction(
        pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "quotation.manage",
        async client => {
          const found = await client.query(
            "SELECT q.id,q.quotation_number,q.quotation_date,q.valid_until,q.party_id," +
            "q.party_name_snapshot,q.party_phone_snapshot,q.party_address_snapshot,q.party_gstin_snapshot," +
            "q.status,q.subtotal::text,q.discount_total::text,q.tax_total::text,q.total_amount::text," +
            "q.notes,q.terms,q.converted_invoice_id,q.created_at,q.updated_at " +
            "FROM public.quotations q WHERE q.tenant_id=$1 AND q.shop_id=$2 AND q.id=$3",
            [tenantId, shopId, quotationId]
          );
          if (!found.rows[0]) return null;
          const [lineRows, chargeRows] = await Promise.all([
            client.query(
              "SELECT id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity::text,unit," +
              "unit_price::text,discount_amount::text,gst_rate::text,tax_amount::text,total_amount::text,extra_snapshot " +
              "FROM public.quotation_lines WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3 ORDER BY line_number",
              [tenantId, shopId, quotationId]
            ),
            client.query(
              "SELECT id,title,amount::text,charge_type,tax_treatment FROM public.quotation_charges " +
              "WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3 ORDER BY id",
              [tenantId, shopId, quotationId]
            )
          ]);
          return { quotation: found.rows[0], lines: lineRows.rows, extraCharges: chargeRows.rows };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      if (!result) { res.status(404).json({ error: "Quotation was not found in this shop." }); return; }
      res.json(result);
    } catch (error) { if (!sendDbError(error, res)) next(error); }
  });


  // Status transitions are row-locked and version-checked so concurrent users
  // cannot overwrite a newer quotation decision.
  router.post("/tenants/:tenantId/shops/:shopId/quotations/:quotationId/status", async (req, res, next) => {
    try {
      const { tenantId, shopId, quotationId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId) || !UUID.test(quotationId)) {
        res.status(400).json({ error: "Valid tenant, shop and quotation IDs are required." }); return;
      }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["status", "expectedUpdatedAt"].includes(key))) {
        res.status(400).json({ error: "A valid quotation status change is required." }); return;
      }
      const nextStatus = typeof body.status === "string" ? body.status : "";
      const expectedUpdatedAt = typeof body.expectedUpdatedAt === "string" ? body.expectedUpdatedAt : "";
      if (!["sent", "accepted", "rejected", "cancelled"].includes(nextStatus) ||
          !expectedUpdatedAt || Number.isNaN(Date.parse(expectedUpdatedAt))) {
        res.status(400).json({ error: "Status and expected quotation version are required." }); return;
      }
      const result = await withAuthorizedShopTransaction(
        pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "quotation.manage",
        async client => {
          const locked = await client.query<{ status: string; updated_at: string }>(
            "SELECT status,updated_at FROM public.quotations WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",
            [tenantId, shopId, quotationId]
          );
          const current = locked.rows[0];
          if (!current) return { status: 404, body: { error: "Quotation was not found in this shop." } };
          if (new Date(current.updated_at).getTime() !== Date.parse(expectedUpdatedAt)) {
            return { status: 409, body: { error: "This quotation changed after it was opened. Refresh before changing its status." } };
          }
          const allowed: Record<string, string[]> = {
            draft: ["sent", "cancelled"],
            sent: ["accepted", "rejected", "cancelled"],
            accepted: ["cancelled"]
          };
          if (!allowed[current.status]?.includes(nextStatus)) {
            return { status: 409, body: { error: "This quotation cannot move from " + current.status + " to " + nextStatus + "." } };
          }
          const updated = await client.query<{ updated_at: string }>(
            "UPDATE public.quotations SET status=$4,updated_at=clock_timestamp() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING updated_at",
            [tenantId, shopId, quotationId, nextStatus]
          );
          return { status: 200, body: { quotationId, status: nextStatus, updatedAt: updated.rows[0]?.updated_at ?? null } };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) { if (!sendDbError(error, res)) next(error); }
  });


  // Updates are limited to drafts. The row lock and updated_at precondition
  // prevent edits from overwriting a concurrent change or a converted quote.
  router.put("/tenants/:tenantId/shops/:shopId/quotations/:quotationId", async (req, res, next) => {
    try {
      const { tenantId, shopId, quotationId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId) || !UUID.test(quotationId)) {
        res.status(400).json({ error: "Valid tenant, shop and quotation IDs are required." }); return;
      }
      const body = req.body as Record<string, unknown> | null;
      const allowed = new Set(["quotationNumber","quotationDate","validUntil","partyId","notes","terms","lines","extraCharges","discountAmount","expectedUpdatedAt"]);
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !allowed.has(k))) {
        res.status(400).json({ error: "A quotation with supported properties is required." }); return;
      }
      const quotationNumber = typeof body.quotationNumber === "string" ? body.quotationNumber.trim() : "";
      const quotationDate = typeof body.quotationDate === "string" ? body.quotationDate : "";
      const validUntil = body.validUntil === undefined || body.validUntil === "" || body.validUntil === null ? null : String(body.validUntil);
      const partyId = body.partyId === undefined || body.partyId === "" || body.partyId === null ? null : String(body.partyId);
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      const terms = typeof body.terms === "string" ? body.terms.trim() : "";
      const expectedUpdatedAt = typeof body.expectedUpdatedAt === "string" ? body.expectedUpdatedAt : "";
      const validDate = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const parsed = new Date(value + "T00:00:00Z"); return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; };
      const invalidFields: string[] = [];
      if (!quotationNumber || quotationNumber.length > 80) invalidFields.push("quotationNumber");
      if (!validDate(quotationDate)) invalidFields.push("quotationDate");
      if (validUntil !== null && (!validDate(validUntil) || validUntil < quotationDate)) invalidFields.push("validUntil");
      if (!partyId || !UUID.test(partyId)) invalidFields.push("partyId");
      if (notes.length > 2000) invalidFields.push("notes");
      if (terms.length > 5000) invalidFields.push("terms");
      if (!expectedUpdatedAt || Number.isNaN(Date.parse(expectedUpdatedAt))) invalidFields.push("expectedUpdatedAt");
      if (invalidFields.length) {
        res.status(400).json({ error: "Quotation update contains invalid fields.", fields: invalidFields }); return;
      }
      if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 200) {
        res.status(400).json({ error: "A quotation must contain between 1 and 200 lines." }); return;
      }
      let lines: QuoteLine[];
      try {
        lines = body.lines.map((value: unknown, index: number) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Quotation line " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          const fields = new Set(["itemId","itemName","hsn","quantity","unit","unitPrice","discountAmount","gstRate"]);
          if (Object.keys(row).some(field => !fields.has(field))) throw new TypeError("Quotation line " + (index + 1) + " contains unsupported properties.");
          const itemId = row.itemId === undefined || row.itemId === null || row.itemId === "" ? null : String(row.itemId);
          const itemName = typeof row.itemName === "string" ? row.itemName.trim() : "";
          const hsn = typeof row.hsn === "string" ? row.hsn.trim() : "";
          const quantity = String(row.quantity ?? ""), unit = typeof row.unit === "string" ? row.unit.trim() : "";
          const unitPrice = String(row.unitPrice ?? ""), discountAmount = String(row.discountAmount ?? "0"), gstRate = String(row.gstRate ?? "0");
          if ((itemId !== null && !UUID.test(itemId)) || !itemName || itemName.length > 200 || hsn.length > 20 ||
              !QTY.test(quantity) || Number(quantity) <= 0 || !unit || unit.length > 20 || !PRICE.test(unitPrice) ||
              !MONEY.test(discountAmount) || !/^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/.test(gstRate) ||
              Number(gstRate) > 100 || Number(discountAmount) > Number(quantity) * Number(unitPrice)) {
            throw new TypeError("Quotation line " + (index + 1) + " has invalid item, quantity, unit, price, discount or GST.");
          }
          return { itemId, itemName, hsn, quantity, unit, unitPrice, discountAmount, gstRate };
        });
      } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Quotation lines are invalid." }); return; }
      if (!lines.some(line => line.itemId)) { res.status(400).json({ error: "At least one catalog item is required in a quotation." }); return; }
      const discountAmount = String(body.discountAmount ?? "0");
      const rawCharges: unknown = body.extraCharges ?? [];
      if (!MONEY.test(discountAmount) || !Array.isArray(rawCharges) || rawCharges.length > 50) {
        res.status(400).json({ error: "Overall discount or extra charges are invalid." }); return;
      }
      let extraCharges: { title: string; amount: string }[];
      try {
        extraCharges = rawCharges.map((value: unknown, index: number) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Extra charge " + (index + 1) + " is invalid.");
          const row = value as Record<string, unknown>;
          if (Object.keys(row).some(field => !["title","amount"].includes(field))) throw new TypeError("Extra charge contains unsupported properties.");
          const title = typeof row.title === "string" ? row.title.trim() : "";
          const amount = String(row.amount ?? "");
          if (!title || title.length > 100 || !MONEY.test(amount) || Number(amount) <= 0) throw new TypeError("Extra charge " + (index + 1) + " must have a title and positive amount.");
          return { title, amount };
        });
      } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Extra charges are invalid." }); return; }

      const result = await withAuthorizedShopTransaction(
        pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "quotation.manage",
        async client => {
          const locked = await client.query<{ status: string; updated_at: string }>(
            "SELECT status,updated_at FROM public.quotations WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",
            [tenantId, shopId, quotationId]
          );
          const current = locked.rows[0];
          if (!current) return { status: 404, body: { error: "Quotation was not found in this shop." } };
          if (current.status !== "draft") return { status: 409, body: { error: "Only draft quotations can be edited." } };
          if (new Date(current.updated_at).getTime() !== Date.parse(expectedUpdatedAt)) {
            return { status: 409, body: { error: "This quotation changed after it was opened. Reload it before saving." } };
          }
          const party = await client.query<{ name: string; phone: string; address: string; gstin: string }>(
            "SELECT name,phone,address,gstin FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true AND party_type IN ('customer','both')",
            [tenantId, shopId, partyId]
          );
          if (!party.rows[0]) return { status: 400, body: { error: "Selected customer was not found in this shop." } };
          const ids = [...new Set(lines.flatMap(line => line.itemId ? [line.itemId] : []))];
          const items = await client.query<{ id: string; name: string; hsn: string; base_unit: string }>(
            "SELECT id,name,hsn,base_unit FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",
            [tenantId, shopId, ids]
          );
          const itemMap = new Map(items.rows.map(item => [item.id, item]));
          if (itemMap.size !== ids.length) return { status: 400, body: { error: "Every linked item must be active and belong to this shop." } };
          const prepared = lines.map(line => {
            const item = line.itemId ? itemMap.get(line.itemId) : undefined;
            const taxable = round2(Number(line.quantity) * Number(line.unitPrice) - Number(line.discountAmount));
            const tax = round2(taxable * Number(line.gstRate) / 100);
            return { ...line, item, taxable, tax, total: round2(taxable + tax) };
          });
          const subtotal = round2(prepared.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitPrice), 0));
          const lineDiscount = round2(prepared.reduce((sum, line) => sum + Number(line.discountAmount), 0));
          const overallDiscount = Number(discountAmount);
          if (overallDiscount > subtotal - lineDiscount) return { status: 400, body: { error: "Overall discount cannot exceed the taxable subtotal." } };
          const tax = round2(prepared.reduce((sum, line) => sum + line.tax, 0));
          const chargesTotal = round2(extraCharges.reduce((sum, charge) => sum + Number(charge.amount), 0));
          const total = round2(subtotal - lineDiscount - overallDiscount + tax + chargesTotal);
          await client.query(
            "UPDATE public.quotations SET quotation_number=$4,quotation_date=$5,valid_until=$6,party_id=$7,party_name_snapshot=$8,party_phone_snapshot=$9,party_address_snapshot=$10,party_gstin_snapshot=$11,subtotal=$12,discount_total=$13,tax_total=$14,total_amount=$15,notes=$16,terms=$17,updated_at=clock_timestamp() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",
            [tenantId, shopId, quotationId, quotationNumber, quotationDate, validUntil, party.rows[0].name, party.rows[0].phone, party.rows[0].address, party.rows[0].gstin, subtotal.toFixed(2), (lineDiscount + overallDiscount).toFixed(2), tax.toFixed(2), total.toFixed(2), notes, terms]
          );
          await client.query("DELETE FROM public.quotation_lines WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3", [tenantId, shopId, quotationId]);
          await client.query("DELETE FROM public.quotation_charges WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3", [tenantId, shopId, quotationId]);
          for (let index = 0; index < prepared.length; index++) {
            const line = prepared[index]!;
            await client.query(
              "INSERT INTO public.quotation_lines(tenant_id,shop_id,quotation_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,discount_amount,gst_rate,tax_amount,total_amount,extra_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)",
              [tenantId, shopId, quotationId, index + 1, line.itemId, line.item?.name ?? line.itemName, line.item?.hsn ?? line.hsn, line.quantity, line.item?.base_unit ?? line.unit, line.unitPrice, line.discountAmount, line.gstRate, line.tax.toFixed(2), line.total.toFixed(2), JSON.stringify({ amountBeforeTax: line.taxable })]
            );
          }
          for (const charge of extraCharges) {
            await client.query("INSERT INTO public.quotation_charges(tenant_id,shop_id,quotation_id,title,amount) VALUES($1,$2,$3,$4,$5)", [tenantId, shopId, quotationId, charge.title, charge.amount]);
          }
          return { status: 200, body: { quotation: { id: quotationId, quotationNumber, quotationDate, validUntil, status: "draft", subtotal: subtotal.toFixed(2), discountTotal: (lineDiscount + overallDiscount).toFixed(2), taxTotal: tax.toFixed(2), extraChargesTotal: chargesTotal.toFixed(2), totalAmount: total.toFixed(2) } } };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) { if (!sendDbError(error, res)) next(error); }
  });


  // Convert a quotation into a posted sales invoice in the same transaction.
  // The quotation row lock, invoice, stock, ledger and status transition are atomic.
  router.post("/tenants/:tenantId/shops/:shopId/quotations/:quotationId/convert", async (req, res, next) => {
    try {
      const { tenantId, shopId, quotationId } = req.params;
      const key = req.get("idempotency-key");
      const body = req.body as Record<string, unknown> | null;
      const validDate = (value: string) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const parsed = new Date(value + "T00:00:00.000Z");
        return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
      };
      if (!UUID.test(tenantId) || !UUID.test(shopId) || !UUID.test(quotationId)) {
        res.status(400).json({ error: "Valid tenant, shop and quotation IDs are required." }); return;
      }
      if (!key || !IDEMPOTENCY.test(key)) {
        res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return;
      }
      const allowed = new Set(["invoiceNumber", "invoiceDate", "godownId", "billingMode", "notes"]);
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !allowed.has(k))) {
        res.status(400).json({ error: "Invoice conversion details are invalid." }); return;
      }
      const invoiceNumber = typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim() : "";
      const invoiceDate = typeof body.invoiceDate === "string" ? body.invoiceDate : "";
      const godownId = String(body.godownId ?? "");
      const billingMode = body.billingMode === undefined ? "gst" : String(body.billingMode);
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      if (!invoiceNumber || invoiceNumber.length > 80 || !validDate(invoiceDate) || !UUID.test(godownId) ||
          !["gst", "non_gst"].includes(billingMode) || notes.length > 2000) {
        res.status(400).json({ error: "Invoice number, valid date, stock location and billing mode are required." }); return;
      }
      const canonical = { quotationId, invoiceNumber, invoiceDate, godownId, billingMode, notes };
      const hash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "sales.create", async client => {
        const membership = await client.query<{ role: string; permissions: unknown }>(
          "SELECT role,permissions FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3 AND status='active' LIMIT 1",
          [tenantId, shopId, userId]
        );
        if (!membership.rows[0] || !hasShopCapability(membership.rows[0].role, membership.rows[0].permissions, "quotation.manage")) {
          return { status: 403, body: { error: "Quotation management permission is required for conversion." } };
        }
        const idem = await client.query<{ id: string }>(
          "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
          [tenantId, shopId, key, hash]
        );
        if (!idem.rows[0]) {
          const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: unknown }>(
            "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
            [tenantId, shopId, key]
          );
          const previous = prior.rows[0];
          if (previous?.request_hash === hash && previous.response_status && previous.response_body) {
            return { status: previous.response_status, body: previous.response_body };
          }
          return { status: 409, body: { error: "Idempotency key conflict." } };
        }
        const saveResponse = async (status: number, response: unknown) => {
          await client.query(
            "UPDATE public.idempotency_keys SET response_status=$4,response_body=$5::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
            [tenantId, shopId, key, status, JSON.stringify(response)]
          );
          return { status, body: response };
        };
        const locked = await client.query<{
          id: string; quotation_number: string; status: string; party_id: string;
          party_name_snapshot: string; party_gstin_snapshot: string; subtotal: string;
          discount_total: string; total_amount: string; notes: string; converted_invoice_id: string | null;
          valid_until: string | null;
        }>(
          "SELECT id,quotation_number,status,party_id,party_name_snapshot,party_gstin_snapshot,subtotal::text,discount_total::text,total_amount::text,notes,converted_invoice_id,valid_until::text FROM public.quotations WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",
          [tenantId, shopId, quotationId]
        );
        const quotation = locked.rows[0];
        if (!quotation) return saveResponse(404, { error: "Quotation was not found in this shop." });
        if (quotation.status === "converted" && quotation.converted_invoice_id) {
          const existing = await client.query<{ invoice_number: string; total_amount: string; status: string }>(
            "SELECT invoice_number,total_amount::text,status FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",
            [tenantId, shopId, quotation.converted_invoice_id]
          );
          if (existing.rows[0]) return saveResponse(200, { invoice: { id: quotation.converted_invoice_id, invoiceNumber: existing.rows[0].invoice_number, totalAmount: existing.rows[0].total_amount, status: existing.rows[0].status }, quotationId, alreadyConverted: true });
          return saveResponse(409, { error: "Quotation conversion is inconsistent. Contact support before retrying." });
        }
        if (!["draft", "accepted"].includes(quotation.status)) {
          return saveResponse(409, { error: "Only draft or accepted quotations can be converted." });
        }
        const shop = await client.query<{ business_type: string; timezone: string }>(
          "SELECT business_type,timezone FROM public.shops WHERE tenant_id=$1 AND id=$2", [tenantId, shopId]
        );
        if (!shop.rows[0]) return saveResponse(404, { error: "Shop was not found." });
        if (quotation.valid_until) {
          const expiry = await client.query<{ expired: boolean }>(
            "SELECT (now() AT TIME ZONE $1)::date > $2::date AS expired",
            [shop.rows[0].timezone || "UTC", quotation.valid_until]
          );
          if (expiry.rows[0]?.expired) {
            return saveResponse(409, { error: "This quotation has expired and cannot be converted. Create a new quotation or update its validity before sending." });
          }
        }
        if (shop.rows[0].business_type === "wine_shop") return saveResponse(404, { error: "Use the dedicated Wine Shop transaction workflows." });
        const godown = await client.query("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, godownId]);
        if (!godown.rows[0]) return saveResponse(400, { error: "Stock location was not found for this shop." });
        const partyResult = await client.query<{ name: string; gstin: string; state: string; party_type: string }>(
          "SELECT name,gstin,state,party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",
          [tenantId, shopId, quotation.party_id]
        );
        const party = partyResult.rows[0];
        if (!party || !["customer", "both"].includes(party.party_type)) return saveResponse(400, { error: "The quotation customer is no longer active in this shop." });
        const profile = await client.query<{ state: string }>(
          "SELECT state FROM public.business_profiles WHERE tenant_id=$1 AND shop_id=$2", [tenantId, shopId]
        );
        const sameState = (profile.rows[0]?.state ?? "").trim().toLowerCase() === (party.state ?? "").trim().toLowerCase();
        const quoteLines = await client.query<{
          line_number: number; item_id: string | null; item_name_snapshot: string; hsn_snapshot: string;
          quantity: string; unit: string; unit_price: string; discount_amount: string; gst_rate: string;
        }>(
          "SELECT line_number,item_id,item_name_snapshot,hsn_snapshot,quantity::text,unit,unit_price::text,discount_amount::text,gst_rate::text FROM public.quotation_lines WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3 ORDER BY line_number",
          [tenantId, shopId, quotationId]
        );
        if (!quoteLines.rows.length || quoteLines.rows.some(line => !line.item_id)) {
          return saveResponse(400, { error: "Every quotation line must be linked to a catalog item before conversion." });
        }
        if (billingMode === "non_gst" && quoteLines.rows.some(line => Number(line.gst_rate) !== 0)) {
          return saveResponse(400, { error: "A quotation with GST-rated lines cannot be converted to a non-GST invoice." });
        }
        const itemIds = [...new Set(quoteLines.rows.map(line => line.item_id as string))];
        const itemRows = await client.query<{
          id: string; name: string; hsn: string; base_unit: string; purchase_price: string; track_stock: boolean;
        }>(
          "SELECT id,name,hsn,base_unit,purchase_price::text,track_stock FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",
          [tenantId, shopId, itemIds]
        );
        const itemMap = new Map(itemRows.rows.map(item => [item.id, item]));
        if (itemMap.size !== itemIds.length) return saveResponse(400, { error: "A quotation product is no longer active in this shop." });
        const prepared = quoteLines.rows.map(line => {
          const item = itemMap.get(line.item_id as string)!;
          const gross = Number(line.quantity) * Number(line.unit_price);
          const taxable = round2(gross - Number(line.discount_amount));
          const tax = billingMode === "gst" ? round2(taxable * Number(line.gst_rate) / 100) : 0;
          const cgst = billingMode === "gst" && sameState ? round2(tax / 2) : 0;
          const sgst = billingMode === "gst" && sameState ? round2(tax - cgst) : 0;
          const igst = billingMode === "gst" && !sameState ? tax : 0;
          return { ...line, item, taxable, tax, cgst, sgst, igst, total: round2(taxable + tax) };
        });
        const required = new Map<string, number>();
        for (const line of prepared) if (line.item.track_stock) required.set(line.item.id, (required.get(line.item.id) ?? 0) + Number(line.quantity));
        for (const [itemId, quantity] of required) {
          const balance = await client.query<{ quantity: string }>(
            "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",
            [tenantId, shopId, itemId, godownId]
          );
          const available = Number(balance.rows[0]?.quantity ?? 0);
          if (available < quantity) return saveResponse(409, { error: "Insufficient stock for this quotation conversion.", itemId, available: available.toFixed(3), required: quantity.toFixed(3) });
        }
        const subtotal = round2(prepared.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unit_price), 0));
        const discountTotal = round2(prepared.reduce((sum, line) => sum + Number(line.discount_amount), 0) + Math.max(0, Number(quotation.discount_total) - prepared.reduce((sum, line) => sum + Number(line.discount_amount), 0)));
        const taxTotal = round2(prepared.reduce((sum, line) => sum + line.tax, 0));
        const cgstTotal = round2(prepared.reduce((sum, line) => sum + line.cgst, 0));
        const sgstTotal = round2(prepared.reduce((sum, line) => sum + line.sgst, 0));
        const igstTotal = round2(prepared.reduce((sum, line) => sum + line.igst, 0));
        const charges = await client.query<{ title: string; amount: string }>(
          "SELECT title,amount::text FROM public.quotation_charges WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3 ORDER BY id",
          [tenantId, shopId, quotationId]
        );
        const chargesTotal = round2(charges.rows.reduce((sum, charge) => sum + Number(charge.amount), 0));
        const total = round2(subtotal - discountTotal + taxTotal + chargesTotal);
        if (Math.abs(total - Number(quotation.total_amount)) > 0.02) {
          return saveResponse(409, { error: "Quotation totals no longer reconcile. Reload the quotation before conversion." });
        }
        const invoice = await client.query<{ id: string }>(
          "INSERT INTO public.invoices(tenant_id,shop_id,invoice_number,document_type,document_date,party_id,party_name_snapshot,party_gstin_snapshot,subtotal,discount_total,tax_total,cgst_total,sgst_total,igst_total,total_amount,paid_amount,remaining_amount,status,payment_type,billing_mode,notes,source_quotation_id,created_by,posted_at) VALUES($1,$2,$3,'sale',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0,$14,'posted','unpaid',$15,$16,$17,$18,now()) RETURNING id",
          [tenantId, shopId, invoiceNumber, invoiceDate, quotation.party_id, party.name, party.gstin, subtotal.toFixed(2), discountTotal.toFixed(2), taxTotal.toFixed(2), cgstTotal.toFixed(2), sgstTotal.toFixed(2), igstTotal.toFixed(2), total.toFixed(2), billingMode, notes || quotation.notes || "", quotationId, userId]
        );
        const invoiceId = invoice.rows[0]?.id;
        if (!invoiceId) throw new Error("Sales invoice could not be created.");
        for (let index = 0; index < prepared.length; index++) {
          const line = prepared[index]!;
          const inserted = await client.query<{ id: string }>(
            "INSERT INTO public.invoice_lines(tenant_id,shop_id,invoice_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,discount_amount,gst_rate,amount_before_tax,tax_amount,cgst_amount,sgst_amount,igst_amount,total_amount,extra_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb) RETURNING id",
            [tenantId, shopId, invoiceId, index + 1, line.item.id, line.item.name, line.item.hsn, line.quantity, line.item.base_unit, line.unit_price, line.discount_amount, billingMode === "gst" ? line.gst_rate : "0", line.taxable.toFixed(2), line.tax.toFixed(2), line.cgst.toFixed(2), line.sgst.toFixed(2), line.igst.toFixed(2), line.total.toFixed(2), JSON.stringify({ sourceQuotationId: quotationId, sourceLineNumber: line.line_number })]
          );
          const lineId = inserted.rows[0]?.id;
          if (!lineId) throw new Error("Sales invoice line could not be created.");
          if (line.item.track_stock) {
            await client.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,0) ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO NOTHING", [tenantId, shopId, line.item.id, godownId]);
            await client.query("UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL", [tenantId, shopId, line.item.id, godownId, line.quantity]);
            await client.query(
              "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,'sale',$5,$6,'invoice',$7,$8,$9,($10::date::timestamp AT TIME ZONE $11),$12,$13)",
              [tenantId, shopId, line.item.id, godownId, (-Number(line.quantity)).toFixed(3), line.item.base_unit, invoiceId, lineId, line.item.purchase_price, invoiceDate, shop.rows[0].timezone, userId, "Quotation " + quotation.quotation_number + " converted to sales invoice"]
            );
          }
        }
        for (const charge of charges.rows) {
          await client.query("INSERT INTO public.invoice_charges(tenant_id,shop_id,invoice_id,title,amount) VALUES($1,$2,$3,$4,$5)", [tenantId, shopId, invoiceId, charge.title, charge.amount]);
        }
        await client.query(
          "INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,'sale_invoice',$5,0,$5,'invoice',$6,$7,$8)",
          [tenantId, shopId, quotation.party_id, invoiceDate, total.toFixed(2), invoiceId, "Sales invoice " + invoiceNumber + " from quotation " + quotation.quotation_number, userId]
        );
        await client.query(
          "UPDATE public.quotations SET status='converted',converted_invoice_id=$4,updated_at=clock_timestamp() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",
          [tenantId, shopId, quotationId, invoiceId]
        );
        const response = { invoice: { id: invoiceId, invoiceNumber, documentType: "sale", invoiceDate, partyId: quotation.party_id, partyName: party.name, billingMode, subtotal: subtotal.toFixed(2), discountTotal: discountTotal.toFixed(2), taxTotal: taxTotal.toFixed(2), totalAmount: total.toFixed(2), paidAmount: "0.00", remainingAmount: total.toFixed(2), status: "posted", paymentType: "unpaid" }, quotationId };
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'quotation.converted_to_invoice','invoice',$4,$5::jsonb,$6)",
          [tenantId, shopId, userId, invoiceId, JSON.stringify(response), randomUUID()]
        );
        return saveResponse(201, response);
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") { res.status(409).json({ error: "Invoice number already exists or quotation was already converted." }); return; }
      if (!sendDbError(error, res)) next(error);
    }
  });

  return router;
}
