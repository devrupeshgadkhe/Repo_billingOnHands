import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import {
  withCloudTransaction,
  type CloudPgPool,
  type CloudPgClient
} from "./tenantTransaction.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function establishUserContext(
  pool: CloudPgPool,
  userId: string,
  work: (client: CloudPgClient) => Promise<unknown>
): Promise<unknown> {
  return withCloudTransaction(pool, async client => {
    await client.query(
      "SELECT set_config('app.user_id', $1, true)",
      [userId]
    );
    return work(client);
  });
}

/**
 * Authenticated discovery only. It does not persist a selected shop or expose
 * operational data. Every shop-scoped API must independently validate the
 * requested membership and use withAuthorizedTenantTransaction or withAuthorizedShopTransaction for its data work.
 */
export function createTenantContextRouter(pool: CloudPgPool) {
  const router = Router();
  router.use(createCloudSessionMiddleware(pool));

  router.get("/tenants", async (_req, res, next) => {
    try {
      const userId = String(res.locals.cloudUserId);
      const tenants = await establishUserContext(pool, userId, async client => {
        const result = await client.query<{
          tenant_id: string;
          tenant_name: string;
          tenant_slug: string;
          tenant_role: string;
        }>("SELECT * FROM app_private.list_my_tenants()");
        return result.rows;
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ tenants });
    } catch (error) {
      next(error);
    }
  });

  router.get("/tenants/:tenantId/shops", async (req, res, next) => {
    try {
      const tenantId = req.params.tenantId;
      if (!UUID_PATTERN.test(tenantId)) {
        res.status(400).json({ error: "A valid tenant ID is required." });
        return;
      }

      const userId = String(res.locals.cloudUserId);
      const shops = await establishUserContext(pool, userId, async client => {
        const membership = await client.query<{ allowed: boolean }>(
          "SELECT app_private.has_active_tenant_membership($1) AS allowed",
          [tenantId]
        );
        if (membership.rows[0]?.allowed !== true) return null;

        const result = await client.query<{
          shop_id: string;
          shop_name: string;
          shop_code: string;
          business_type: string;
          operation_mode: string;
          currency_code: string;
          shop_role: string;
        }>("SELECT * FROM app_private.list_my_shops($1)", [tenantId]);
        return result.rows;
      });

      if (shops === null) {
        res.status(403).json({ error: "Tenant access is not permitted." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ shops });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
