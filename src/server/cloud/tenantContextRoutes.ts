import { Router, type Request, type Response, type NextFunction } from "express";
import {
  resolveAuthSession
} from "./authRepository.ts";
import { hashOpaqueSessionToken } from "./sessionTokens.ts";
import {
  withCloudTransaction,
  type CloudPgPool
} from "./tenantTransaction.ts";

const SESSION_COOKIE_NAME = "__Host-boh_session";
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readSessionCookie(req: Request): string | null {
  const header = req.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== SESSION_COOKIE_NAME) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function requireCloudSession(pool: CloudPgPool) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = readSessionCookie(req);
      if (!token || !SESSION_TOKEN_PATTERN.test(token)) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      const now = new Date();
      const session = await withCloudTransaction(pool, client =>
        resolveAuthSession(
          client,
          hashOpaqueSessionToken(token),
          new Date(now.getTime() + 12 * 60 * 60 * 1000)
        )
      );
      if (!session) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      res.locals.cloudUserId = session.userId;
      next();
    } catch (error) {
      next(error);
    }
  };
}

async function establishUserContext(
  pool: CloudPgPool,
  userId: string,
  work: (client: Parameters<Parameters<typeof withCloudTransaction>[1]>[0]) => Promise<unknown>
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
 * requested membership and use withTenantTransaction for its data work.
 */
export function createTenantContextRouter(pool: CloudPgPool) {
  const router = Router();
  router.use(requireCloudSession(pool));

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
