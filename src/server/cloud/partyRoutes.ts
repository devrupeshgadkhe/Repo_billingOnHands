import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;
const PARTY_TYPES = new Set(["customer", "supplier", "both"]);

interface PartyRecord {
  id: string;
  name: string;
  party_type: string;
  phone: string;
  email: string;
  address: string;
  state: string;
  gstin: string;
  credit_limit: string | null;
  credit_days: number | null;
  is_active: boolean;
  loyalty_points?: string;
}

function toPartyDto(party: PartyRecord) {
  return {
    id: party.id,
    name: party.name,
    partyType: party.party_type,
    phone: party.phone,
    email: party.email,
    address: party.address,
    state: party.state,
    gstin: party.gstin,
    creditLimit: party.credit_limit,
    creditDays: party.credit_days,
    isActive: party.is_active,
    loyaltyPoints: party.loyalty_points ?? "0"
  };
}

function parseMilliPoints(value: string): bigint | null {
  const match = /^(-?)(0|[1-9]\\d{0,14})(?:\\.(\\d{1,3}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = BigInt(match[2]!);
  const fraction = BigInt((match[3] ?? "").padEnd(3, "0") || "0");
  const magnitude = whole * 1000n + fraction;
  return match[1] === "-" ? -magnitude : magnitude;
}
function formatMilliPoints(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const magnitude = value < 0n ? -value : value;
  return sign + (magnitude / 1000n).toString() + "." + (magnitude % 1000n).toString().padStart(3, "0");
}
function parsePositiveInteger(value: unknown, fallback: number, max: number): number | null {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return null;
  return parsed;
}

export function createPartyRouter(pool: CloudPgPool, sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/parties", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (query.length > 100) {
        res.status(400).json({ error: "Search query is too long." });
        return;
      }
      const type = typeof req.query.type === "string" ? req.query.type : null;
      if (type !== null && !PARTY_TYPES.has(type)) {
        res.status(400).json({ error: "Party type is invalid." });
        return;
      }
      const page = parsePositiveInteger(req.query.page, 1, 100_000);
      const pageSize = parsePositiveInteger(req.query.pageSize, 50, 100);
      if (page === null || pageSize === null) {
        res.status(400).json({ error: "Pagination values are invalid." });
        return;
      }

      const result = await withAuthorizedShopTransaction(
        pool,
        {
          userId: String(res.locals.cloudUserId),
          tenantId,
          shopId
        },
        "party.read",
        async client => {
          const values = [tenantId, shopId, query, type];
          const count = await client.query<{ total: string }>(
            "SELECT count(*)::text AS total FROM public.parties " +
              "WHERE tenant_id = $1 AND shop_id = $2 AND is_active = true " +
              "AND ($3 = '' OR position(lower($3) in lower(name)) > 0 " +
              "OR position(lower($3) in lower(phone)) > 0 " +
              "OR position(lower($3) in lower(gstin)) > 0) " +
              "AND ($4::text IS NULL OR party_type = $4 OR party_type = 'both')",
            values
          );
          const rows = await client.query<PartyRecord>(
            "SELECT id, name, party_type, phone, email, address, state, gstin, " +
              "credit_limit::text AS credit_limit, credit_days, is_active, " +
              "COALESCE((SELECT SUM(ll.points_delta) FROM public.loyalty_ledger_entries ll WHERE ll.tenant_id = parties.tenant_id AND ll.shop_id = parties.shop_id AND ll.party_id = parties.id), 0)::text AS loyalty_points " +
              "FROM public.parties WHERE tenant_id = $1 AND shop_id = $2 AND is_active = true " +
              "AND ($3 = '' OR position(lower($3) in lower(name)) > 0 " +
              "OR position(lower($3) in lower(phone)) > 0 " +
              "OR position(lower($3) in lower(gstin)) > 0) " +
              "AND ($4::text IS NULL OR party_type = $4 OR party_type = 'both') " +
              "ORDER BY lower(name), id LIMIT $5 OFFSET $6",
            [...values, pageSize, (page - 1) * pageSize]
          );
          return {
            items: rows.rows.map(toPartyDto),
            total: Number(count.rows[0]?.total ?? 0),
            page,
            pageSize
          };
        }
      );

      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/tenants/:tenantId/shops/:shopId/parties/:partyId/loyalty", async (req, res, next) => {
    try {
      const { tenantId, shopId, partyId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId) || !UUID_PATTERN.test(partyId)) {
        res.status(400).json({ error: "Valid tenant, shop and party IDs are required." });
        return;
      }
      const result = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "party.read",
        async client => {
          const party = await client.query<{ id: string; name: string }>(
            "SELECT id, name FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",
            [tenantId, shopId, partyId]
          );
          const customer = party.rows[0];
          if (!customer) return { status: 404, body: { error: "Customer was not found for this shop." } };
          const balance = await client.query<{ balance: string }>(
            "SELECT COALESCE(SUM(points_delta), 0)::text AS balance FROM public.loyalty_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND party_id=$3",
            [tenantId, shopId, partyId]
          );
          const ledger = await client.query<{
            id: string; entry_date: string; entry_type: string; points_delta: string;
            points_balance_after: string | null; source_reference: string | null; description: string;
          }>(
            "SELECT id,entry_date,entry_type,points_delta::text,points_balance_after::text,source_reference,description " +
            "FROM public.loyalty_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND party_id=$3 " +
            "ORDER BY entry_date DESC,occurred_at DESC,id DESC LIMIT 100",
            [tenantId, shopId, partyId]
          );
          return { status: 200, body: { partyId: customer.id, partyName: customer.name, balance: balance.rows[0]?.balance ?? "0", entries: ledger.rows } };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });


  router.post("/tenants/:tenantId/shops/:shopId/parties/:partyId/loyalty/adjustments", async (req, res, next) => {
    try {
      const { tenantId, shopId, partyId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId) || !UUID_PATTERN.test(partyId)) {
        res.status(400).json({ error: "Valid tenant, shop and party IDs are required." }); return;
      }
      const idempotencyKey = req.get("idempotency-key");
      if (!idempotencyKey || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
        res.status(400).json({ error: "A valid Idempotency-Key header is required." }); return;
      }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["pointsDelta", "description"].includes(key))) {
        res.status(400).json({ error: "A valid loyalty adjustment is required." }); return;
      }
      const pointsDelta = String(body.pointsDelta ?? "");
      const description = typeof body.description === "string" ? body.description.trim() : "";
      if (!/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(pointsDelta) ||
          !Number.isFinite(Number(pointsDelta)) || Number(pointsDelta) === 0 ||
          !description || description.length > 500) {
        res.status(400).json({ error: "Points adjustment must be non-zero (up to 3 decimals) and include a reason of at most 500 characters." }); return;
      }
      const canonical = JSON.stringify({ partyId, pointsDelta, description });
      const requestHash = createHash("sha256").update(canonical).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(
        pool, { userId, tenantId, shopId }, "party.manage",
        async client => {
          await client.query(
            "DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",
            [tenantId, shopId, idempotencyKey]
          );
          const reservation = await client.query<{ id: string }>(
            "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) " +
            "VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') " +
            "ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
            [tenantId, shopId, idempotencyKey, requestHash]
          );
          if (!reservation.rows[0]) {
            const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
              "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
              [tenantId, shopId, idempotencyKey]
            );
            const existing = prior.rows[0];
            if (!existing || existing.request_hash !== requestHash) {
              return { status: 409, body: { error: "Idempotency key was already used for a different request." } };
            }
            if (existing.response_status && existing.response_body) {
              return { status: existing.response_status, body: existing.response_body };
            }
            return { status: 409, body: { error: "A request with this idempotency key is still processing." } };
          }

          const party = await client.query<{ id: string; name: string; party_type: string }>(
            "SELECT id,name,party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true FOR UPDATE",
            [tenantId, shopId, partyId]
          );
          const customer = party.rows[0];
          if (!customer || !["customer", "both"].includes(customer.party_type)) {
            const failure = { error: "Active customer was not found for this shop." };
            await client.query("UPDATE public.idempotency_keys SET response_status=404,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
              [tenantId, shopId, idempotencyKey, JSON.stringify(failure)]);
            return { status: 404, body: failure };
          }
          const balanceResult = await client.query<{ balance: string }>(
            "SELECT COALESCE(SUM(points_delta),0)::text AS balance FROM public.loyalty_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND party_id=$3",
            [tenantId, shopId, partyId]
          );
          const balance = parseMilliPoints(balanceResult.rows[0]?.balance ?? "0");
          const delta = parseMilliPoints(pointsDelta);
          if (balance === null || delta === null) throw new Error("Stored loyalty balance is outside the supported precision.");
          const nextBalance = balance + delta;
          if (nextBalance < 0n) {
            const failure = { error: "Loyalty adjustment cannot make the customer balance negative.", balance: formatMilliPoints(balance) };
            await client.query("UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
              [tenantId, shopId, idempotencyKey, JSON.stringify(failure)]);
            return { status: 409, body: failure };
          }
          const inserted = await client.query<{ id: string; entry_date: string }>(
            "INSERT INTO public.loyalty_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,points_delta,points_balance_after,description,actor_user_id) " +
            "VALUES($1,$2,$3,CURRENT_DATE,'adjustment',$4,$5,$6,$7) RETURNING id,entry_date",
            [tenantId, shopId, partyId, pointsDelta, formatMilliPoints(nextBalance), description, userId]
          );
          const ledger = inserted.rows[0];
          if (!ledger) throw new Error("Loyalty adjustment was not recorded.");
          const responseBody = {
            adjustment: { id: ledger.id, entryDate: ledger.entry_date, pointsDelta, balance: formatMilliPoints(nextBalance), description }
          };
          await client.query(
            "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) " +
            "VALUES($1,$2,$3,'party.loyalty.adjusted','party',$4,$5::jsonb,$6)",
            [tenantId, shopId, userId, partyId, JSON.stringify(responseBody.adjustment), randomUUID()]
          );
          await client.query(
            "UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
            [tenantId, shopId, idempotencyKey, JSON.stringify(responseBody)]
          );
          return { status: 201, body: responseBody };
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/parties", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const idempotencyKey = req.get("idempotency-key");
      if (!idempotencyKey || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
        res.status(400).json({ error: "A valid Idempotency-Key header is required." });
        return;
      }

      const allowedFields = new Set([
        "name", "partyType", "phone", "email", "address", "state",
        "gstin", "creditLimit", "creditDays"
      ]);
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "A party object is required." });
        return;
      }
      const keys = Object.keys(body);
      if (keys.some(key => !allowedFields.has(key))) {
        res.status(400).json({ error: "Party contains unsupported properties." });
        return;
      }

      const name = typeof body.name === "string" ? body.name.trim() : "";
      const partyType = typeof body.partyType === "string" ? body.partyType : "";
      if (!name || name.length > 200 || !PARTY_TYPES.has(partyType)) {
        res.status(400).json({ error: "Party name and party type are required and must be valid." });
        return;
      }

      const stringFields = {
        phone: { max: 30 },
        email: { max: 320 },
        address: { max: 1_000 },
        state: { max: 100 },
        gstin: { max: 15 }
      } as const;
      const values: Record<string, string> = {};
      for (const [key, rule] of Object.entries(stringFields)) {
        const value = body[key];
        if (value === undefined) {
          values[key] = "";
        } else if (typeof value === "string" && value.length <= rule.max) {
          values[key] = value.trim();
        } else {
          res.status(400).json({ error: "Party contact fields must be valid strings within the allowed length." });
          return;
        }
      }

      let creditLimit: string | null = null;
      if (body.creditLimit !== undefined && body.creditLimit !== null && body.creditLimit !== "") {
        const raw = String(body.creditLimit);
        if (!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(raw)) {
          res.status(400).json({ error: "Credit limit must be a non-negative amount with up to two decimals." });
          return;
        }
        creditLimit = raw;
      }

      let creditDays: number | null = null;
      if (body.creditDays !== undefined && body.creditDays !== null && body.creditDays !== "") {
        const parsed = Number(body.creditDays);
        if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 3650) {
          res.status(400).json({ error: "Credit days must be an integer from 0 to 3650." });
          return;
        }
        creditDays = parsed;
      }

      const canonicalRequest = JSON.stringify({
        name,
        partyType,
        phone: values.phone,
        email: values.email,
        address: values.address,
        state: values.state,
        gstin: values.gstin,
        creditLimit,
        creditDays
      });
      const requestHash = createHash("sha256").update(canonicalRequest).digest("hex");
      const userId = String(res.locals.cloudUserId);

      const result = await withAuthorizedShopTransaction(
        pool,
        { userId, tenantId, shopId },
        "party.manage",
        async client => {
          await client.query(
            "DELETE FROM public.idempotency_keys " +
              "WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3 " +
              "AND expires_at <= clock_timestamp()",
            [tenantId, shopId, idempotencyKey]
          );

          const reservation = await client.query<{ id: string }>(
            "INSERT INTO public.idempotency_keys(" +
              "tenant_id, shop_id, idempotency_key, request_hash, expires_at" +
            ") VALUES ($1, $2, $3, $4, clock_timestamp() + interval '24 hours') " +
            "ON CONFLICT (tenant_id, shop_id, idempotency_key) DO NOTHING RETURNING id",
            [tenantId, shopId, idempotencyKey, requestHash]
          );

          if (!reservation.rows[0]) {
            const prior = await client.query<{
              request_hash: string;
              response_status: number | null;
              response_body: Record<string, unknown> | null;
            }>(
              "SELECT request_hash, response_status, response_body " +
                "FROM public.idempotency_keys " +
                "WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3 FOR UPDATE",
              [tenantId, shopId, idempotencyKey]
            );
            const existing = prior.rows[0];
            if (!existing || existing.request_hash !== requestHash) {
              return {
                status: 409,
                body: { error: "Idempotency key was already used for a different request." }
              };
            }
            if (existing.response_status && existing.response_body) {
              return { status: existing.response_status, body: existing.response_body };
            }
            return {
              status: 409,
              body: { error: "A request with this idempotency key is still processing." }
            };
          }

          const inserted = await client.query<PartyRecord>(
            "INSERT INTO public.parties(" +
              "tenant_id, shop_id, name, party_type, phone, email, address, state, gstin, " +
              "credit_limit, credit_days" +
            ") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) " +
            "RETURNING id, name, party_type, phone, email, address, state, gstin, " +
              "credit_limit::text AS credit_limit, credit_days, is_active",
            [
              tenantId, shopId, name, partyType, values.phone, values.email,
              values.address, values.state, values.gstin, creditLimit, creditDays
            ]
          );
          const party = inserted.rows[0];
          if (!party) throw new Error("Party creation returned no row.");

          const responseBody = { party: toPartyDto(party) };
          await client.query(
            "INSERT INTO public.audit_logs(" +
              "tenant_id, shop_id, actor_user_id, action, entity_type, " +
              "entity_id, after_snapshot, request_id" +
            ") VALUES ($1, $2, $3, 'party.created', 'party', $4, $5::jsonb, $6)",
            [
              tenantId, shopId, userId, party.id,
              JSON.stringify(responseBody.party), randomUUID()
            ]
          );
          await client.query(
            "UPDATE public.idempotency_keys SET response_status = 201, response_body = $4::jsonb " +
              "WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3",
            [tenantId, shopId, idempotencyKey, JSON.stringify(responseBody)]
          );
          return { status: 201, body: responseBody };
        }
      );

      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });


  router.patch("/tenants/:tenantId/shops/:shopId/parties/:partyId", async (req, res, next) => {
    try {
      const { tenantId, shopId, partyId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId) || !UUID_PATTERN.test(partyId)) {
        res.status(400).json({ error: "Valid tenant, shop and party IDs are required." });
        return;
      }
      const idempotencyKey = req.get("idempotency-key");
      if (!idempotencyKey || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
        res.status(400).json({ error: "A valid Idempotency-Key header is required." });
        return;
      }
      const body = req.body as Record<string, unknown> | null;
      const allowed = new Set(["name","partyType","phone","email","address","state","gstin","creditLimit","creditDays","isActive"]);
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !allowed.has(k))) {
        res.status(400).json({ error: "A valid party update object is required." });
        return;
      }
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const partyType = typeof body.partyType === "string" ? body.partyType : "";
      if (!name || name.length > 200 || !PARTY_TYPES.has(partyType)) {
        res.status(400).json({ error: "Party name and party type are required and must be valid." });
        return;
      }
      const limits = { phone:30,email:320,address:1000,state:100,gstin:15 } as const;
      const values: Record<string,string> = {};
      for (const [field,max] of Object.entries(limits)) {
        const value = body[field];
        if (value === undefined) values[field] = "";
        else if (typeof value === "string" && value.length <= max) values[field] = value.trim();
        else { res.status(400).json({ error: "Party contact fields must be valid strings within the allowed length." }); return; }
      }
      let creditLimit: string | null = null;
      if (body.creditLimit !== undefined && body.creditLimit !== null && body.creditLimit !== "") {
        creditLimit = String(body.creditLimit);
        if (!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(creditLimit)) {
          res.status(400).json({ error: "Credit limit must be a non-negative amount with up to two decimals." }); return;
        }
      }
      let creditDays: number | null = null;
      if (body.creditDays !== undefined && body.creditDays !== null && body.creditDays !== "") {
        creditDays = Number(body.creditDays);
        if (!Number.isSafeInteger(creditDays) || creditDays < 0 || creditDays > 3650) {
          res.status(400).json({ error: "Credit days must be an integer from 0 to 3650." }); return;
        }
      }
      const isActive = body.isActive === undefined ? true : body.isActive;
      if (typeof isActive !== "boolean") { res.status(400).json({ error: "isActive must be a boolean." }); return; }
      const canonical = { name,partyType,phone:values.phone,email:values.email,address:values.address,state:values.state,gstin:values.gstin,creditLimit,creditDays,isActive };
      const requestHash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"party.manage",async client=>{
        await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,idempotencyKey]);
        const reservation = await client.query<{id:string}>(
          "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
          [tenantId,shopId,idempotencyKey,requestHash]
        );
        if (!reservation.rows[0]) {
          const prior = await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>(
            "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
            [tenantId,shopId,idempotencyKey]
          );
          const existing = prior.rows[0];
          if (!existing || existing.request_hash !== requestHash) return {status:409,body:{error:"Idempotency key was already used for a different request."}};
          if (existing.response_status && existing.response_body) return {status:existing.response_status,body:existing.response_body};
          return {status:409,body:{error:"A request with this idempotency key is still processing."}};
        }
        const updated = await client.query<PartyRecord>(
          "UPDATE public.parties SET name=$4,party_type=$5,phone=$6,email=$7,address=$8,state=$9,gstin=$10,credit_limit=$11,credit_days=$12,is_active=$13,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING id,name,party_type,phone,email,address,state,gstin,credit_limit::text AS credit_limit,credit_days,is_active",
          [tenantId,shopId,partyId,name,partyType,values.phone,values.email,values.address,values.state,values.gstin,creditLimit,creditDays,isActive]
        );
        const party=updated.rows[0];
        if(!party){const out={error:"Party was not found for this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=404,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,idempotencyKey,JSON.stringify(out)]);return{status:404,body:out};}
        const responseBody={party:toPartyDto(party)};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'party.updated','party',$4,$5::jsonb,$6)",[tenantId,shopId,userId,partyId,JSON.stringify(responseBody.party),randomUUID()]);
        await client.query("UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,idempotencyKey,JSON.stringify(responseBody)]);
        return{status:200,body:responseBody};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });
  return router;
}
