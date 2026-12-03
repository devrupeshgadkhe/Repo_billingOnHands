import { randomUUID } from "node:crypto";
import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createShopProfileRouter(pool: CloudPgPool) {
  const router = Router();
  router.use(createCloudSessionMiddleware(pool));

  router.get("/tenants/:tenantId/shops/:shopId/profile", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const profile = await withAuthorizedShopTransaction(
        pool,
        {
          userId: String(res.locals.cloudUserId),
          tenantId,
          shopId
        },
        "shop.profile.read",
        async client => {
          const result = await client.query<{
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
            logo_url: string | null;
          }>(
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
      res.json({
        profile: {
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
          logoUrl: profile.logo_url
        }
      });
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

      const fieldMap = {
        legalName: { column: "legal_name", max: 200 },
        displayName: { column: "display_name", max: 200 },
        gstin: { column: "gstin", max: 15 },
        address: { column: "address", max: 1_000 },
        state: { column: "state", max: 100 },
        city: { column: "city", max: 100 },
        pincode: { column: "pincode", max: 20 },
        phone: { column: "phone", max: 30 },
        email: { column: "email", max: 320 },
        signatureText: { column: "signature_text", max: 200 }
      } as const;
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "A profile object is required." });
        return;
      }
      const keys = Object.keys(body);
      if (keys.length === 0 || keys.some(key => !Object.prototype.hasOwnProperty.call(fieldMap, key))) {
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

      const userId = String(res.locals.cloudUserId);
      const profile = await withAuthorizedShopTransaction(
        pool,
        { userId, tenantId, shopId },
        "shop.profile.manage",
        async client => {
          const existing = await client.query<{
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
          }>(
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
          const saved = await client.query<{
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
          }>(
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
          return after;
        }
      );

      res.setHeader("Cache-Control", "no-store");
      res.json({
        profile: {
          legalName: profile.legal_name,
          displayName: profile.display_name,
          gstin: profile.gstin,
          address: profile.address,
          state: profile.state,
          city: profile.city,
          pincode: profile.pincode,
          phone: profile.phone,
          email: profile.email,
          signatureText: profile.signature_text
        }
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
