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

  return router;
}
