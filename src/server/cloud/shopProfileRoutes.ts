import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

interface ShopProfileRecord {
  legal_name: string;
  display_name: string;
  gstin: string;
  address: string;
  state: string;
  city: string | null;
  pincode: string | null;
  phone: string;
  email: string;
  signature_text: string;
  logo_url?: string | null;
}

function toProfileDto(profile: ShopProfileRecord & { logo_url?: string | null }) {
  return {
    legalName: profile.legal_name,
    displayName: profile.display_name,
    gstin: profile.gstin,
    address: profile.address,
    state: profile.state,
    city: profile.city,
    pincode: profile.pincode,
    phone: profile.phone,
    email: profile.email,
    signatureText: profile.signature_text,
    ...(profile.logo_url !== undefined ? { logoUrl: profile.logo_url } : {})
  };
}

export function createShopProfileRouter(
  pool: CloudPgPool,
  sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)
) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/profile", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const profile = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "shop.profile.read",
        async client => {
          const result = await client.query<ShopProfileRecord>(
            "SELECT legal_name, display_name, gstin, address, state, city, pincode, " +
              "phone, email, signature_text, logo_url " +
              "FROM public.business_profiles WHERE tenant_id = $1 AND shop_id = $2",
            [tenantId, shopId]
          );
          return result.rows[0] ?? null;
        }
      );

      if (!profile) {
        res.status(404).json({ error: "Shop profile not found." });
        return;
      }

      res.setHeader("Cache-Control", "no-store");
      res.json({ profile: toProfileDto(profile) });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/tenants/:tenantId/shops/:shopId/profile", async (req, res, next) => {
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

      const fieldMap = {
        legalName: { max: 200 },
        displayName: { max: 200 },
        gstin: { max: 15 },
        address: { max: 1_000 },
        state: { max: 100 },
        city: { max: 100 },
        pincode: { max: 20 },
        phone: { max: 30 },
        email: { max: 320 },
        signatureText: { max: 200 }
      } as const;
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "A profile object is required." });
        return;
      }

      const keys = Object.keys(body);
      if (
        keys.length === 0 ||
        keys.some(key => !Object.prototype.hasOwnProperty.call(fieldMap, key))
      ) {
        res.status(400).json({ error: "Profile fields are empty or contain unsupported properties." });
        return;
      }

      const updates: Record<string, string> = {};
      for (const key of keys) {
        const rule = fieldMap[key as keyof typeof fieldMap];
        const value = body[key];
        if (typeof value !== "string" || value.length > rule.max) {
          res.status(400).json({ error: "Profile field values must be valid strings within the allowed length." });
          return;
        }
        updates[key] = value.trim();
      }

      const canonicalRequest = JSON.stringify(
        Object.entries(updates).sort(([left], [right]) => left.localeCompare(right))
      );
      const requestHash = createHash("sha256").update(canonicalRequest).digest("hex");
      const userId = String(res.locals.cloudUserId);

      const result = await withAuthorizedShopTransaction(
        pool,
        { userId, tenantId, shopId },
        "shop.profile.manage",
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
              return {
                status: existing.response_status,
                body: existing.response_body
              };
            }
            return {
              status: 409,
              body: { error: "A request with this idempotency key is still processing." }
            };
          }

          const existing = await client.query<ShopProfileRecord>(
            "SELECT legal_name, display_name, gstin, address, state, city, pincode, " +
              "phone, email, signature_text FROM public.business_profiles " +
              "WHERE tenant_id = $1 AND shop_id = $2 FOR UPDATE",
            [tenantId, shopId]
          );
          const before = existing.rows[0] ?? null;
          const value = {
            legal_name: updates.legalName ?? before?.legal_name ?? "",
            display_name: updates.displayName ?? before?.display_name ?? "",
            gstin: updates.gstin ?? before?.gstin ?? "",
            address: updates.address ?? before?.address ?? "",
            state: updates.state ?? before?.state ?? "",
            city: updates.city ?? before?.city ?? null,
            pincode: updates.pincode ?? before?.pincode ?? null,
            phone: updates.phone ?? before?.phone ?? "",
            email: updates.email ?? before?.email ?? "",
            signature_text: updates.signatureText ?? before?.signature_text ?? ""
          };

          const saved = await client.query<ShopProfileRecord>(
            "INSERT INTO public.business_profiles(" +
              "tenant_id, shop_id, legal_name, display_name, gstin, address, state, city, " +
              "pincode, phone, email, signature_text" +
            ") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) " +
            "ON CONFLICT (tenant_id, shop_id) DO UPDATE SET " +
              "legal_name = EXCLUDED.legal_name, display_name = EXCLUDED.display_name, " +
              "gstin = EXCLUDED.gstin, address = EXCLUDED.address, state = EXCLUDED.state, " +
              "city = EXCLUDED.city, pincode = EXCLUDED.pincode, phone = EXCLUDED.phone, " +
              "email = EXCLUDED.email, signature_text = EXCLUDED.signature_text, " +
              "updated_at = clock_timestamp() " +
            "RETURNING legal_name, display_name, gstin, address, state, city, pincode, " +
              "phone, email, signature_text",
            [
              tenantId, shopId, value.legal_name, value.display_name, value.gstin,
              value.address, value.state, value.city, value.pincode, value.phone,
              value.email, value.signature_text
            ]
          );
          const after = saved.rows[0];
          if (!after) throw new Error("Shop profile update returned no row.");

          await client.query(
            "INSERT INTO public.audit_logs(" +
              "tenant_id, shop_id, actor_user_id, action, entity_type, " +
              "before_snapshot, after_snapshot, request_id" +
            ") VALUES ($1, $2, $3, 'shop.profile.updated', 'business_profile', $4::jsonb, $5::jsonb, $6)",
            [
              tenantId,
              shopId,
              userId,
              before ? JSON.stringify(before) : null,
              JSON.stringify(after),
              randomUUID()
            ]
          );

          const responseBody = { profile: toProfileDto(after) };
          await client.query(
            "UPDATE public.idempotency_keys SET response_status = 200, response_body = $4::jsonb " +
              "WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3",
            [tenantId, shopId, idempotencyKey, JSON.stringify(responseBody)]
          );
          return { status: 200, body: responseBody };
        }
      );

      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
