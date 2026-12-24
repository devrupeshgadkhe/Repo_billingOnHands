import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { hashCloudPassword } from "./passwordService.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAFF_ROLES = new Set(["manager", "cashier", "stock_operator", "accountant", "viewer"]);
const STAFF_STATUSES = new Set(["active", "suspended", "removed"]);

interface StaffRecord {
  user_id: string;
  username: string;
  display_name: string;
  role: string;
  status: string;
  created_at: Date | string;
}

interface AssignableStaffRecord {
  user_id: string;
  username: string;
  display_name: string;
  assigned_shop_count: number;
}

function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && Buffer.byteLength(value, "utf8") <= 1_024;
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "23505");
}

export function createStaffRouter(pool: CloudPgPool) {
  const router = Router();
  router.use(createCloudSessionMiddleware(pool));

  router.get("/tenants/:tenantId/shops/:shopId/staff", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const staff = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "staff.read",
        async client => {
          const result = await client.query<StaffRecord>(
            "SELECT * FROM app_private.list_shop_staff($1, $2)",
            [tenantId, shopId]
          );
          return result.rows;
        }
      );

      res.setHeader("Cache-Control", "no-store");
      res.json({ staff });
    } catch (error) {
      next(error);
    }
  });

  router.get("/tenants/:tenantId/shops/:shopId/staff/assignable", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const staff = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "staff.manage",
        async client => {
          const result = await client.query<AssignableStaffRecord>(
            "SELECT * FROM app_private.list_assignable_shop_staff($1, $2)",
            [tenantId, shopId]
          );
          return result.rows.map(row => ({
            ...row,
            assigned_shop_count: Number(row.assigned_shop_count)
          }));
        }
      );

      res.setHeader("Cache-Control", "no-store");
      res.json({ staff });
    } catch (error) {
      next(error);
    }
  });

  router.post("/tenants/:tenantId/shops/:shopId/staff", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const body = req.body as Record<string, unknown> | null;
      const allowed = new Set(["username", "displayName", "password", "role"]);
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !allowed.has(k))) {
        res.status(400).json({ error: "A valid staff account object is required." });
        return;
      }

      const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      const role = typeof body.role === "string" ? body.role : "";
      if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
        res.status(400).json({ error: "Username must be 3–32 characters using letters, numbers, dot, underscore or hyphen." });
        return;
      }
      if (displayName.length < 2 || displayName.length > 120) {
        res.status(400).json({ error: "Employee name must be 2–120 characters." });
        return;
      }
      if (!validPassword(body.password)) {
        res.status(400).json({ error: "Password must contain at least 12 characters and be no more than 1,024 bytes." });
        return;
      }
      if (!STAFF_ROLES.has(role)) {
        res.status(400).json({ error: "A valid employee role is required." });
        return;
      }

      const passwordHash = await hashCloudPassword(body.password);
      const staff = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "staff.manage",
        async client => {
          const result = await client.query<StaffRecord>(
            "SELECT * FROM app_private.create_shop_staff($1, $2, $3, $4)",
            [username, passwordHash, displayName, role]
          );
          return result.rows[0] ?? null;
        }
      );

      if (!staff) {
        res.status(500).json({ error: "Staff account could not be created." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ staff });
    } catch (error) {
      if (isUniqueViolation(error)) {
        res.status(409).json({ error: "This username is already registered. Choose another username." });
        return;
      }
      next(error);
    }
  });

  router.post("/tenants/:tenantId/shops/:shopId/staff/:userId/assign", async (req, res, next) => {
    try {
      const { tenantId, shopId, userId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId) || !UUID_PATTERN.test(userId)) {
        res.status(400).json({ error: "Valid tenant, shop and employee IDs are required." });
        return;
      }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some(key => key !== "role") ||
        typeof body.role !== "string" || !STAFF_ROLES.has(body.role)) {
        res.status(400).json({ error: "A valid shop role is required." });
        return;
      }

      const staff = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "staff.manage",
        async client => {
          const result = await client.query<StaffRecord>(
            "SELECT * FROM app_private.assign_existing_shop_staff($1, $2)",
            [userId, body.role]
          );
          return result.rows[0] ?? null;
        }
      );

      if (!staff) {
        res.status(404).json({ error: "Employee could not be assigned to this shop." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ staff });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/tenants/:tenantId/shops/:shopId/staff/:userId", async (req, res, next) => {
    try {
      const { tenantId, shopId, userId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId) || !UUID_PATTERN.test(userId)) {
        res.status(400).json({ error: "Valid tenant, shop and employee IDs are required." });
        return;
      }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some(k => k !== "role" && k !== "status") ||
        typeof body.role !== "string" || !STAFF_ROLES.has(body.role) ||
        typeof body.status !== "string" || !STAFF_STATUSES.has(body.status)) {
        res.status(400).json({ error: "A valid employee role and status are required." });
        return;
      }

      const staff = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "staff.manage",
        async client => {
          const result = await client.query<StaffRecord>(
            "SELECT * FROM app_private.update_shop_staff($1, $2, $3)",
            [userId, body.role, body.status]
          );
          return result.rows[0] ?? null;
        }
      );
      if (!staff) {
        res.status(404).json({ error: "Employee was not found in this shop." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ staff });
    } catch (error) {
      next(error);
    }
  });

  router.post("/tenants/:tenantId/shops/:shopId/staff/:userId/password", async (req, res, next) => {
    try {
      const { tenantId, shopId, userId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId) || !UUID_PATTERN.test(userId)) {
        res.status(400).json({ error: "Valid tenant, shop and employee IDs are required." });
        return;
      }
      const body = req.body as { password?: unknown } | null;
      if (!body || !validPassword(body.password)) {
        res.status(400).json({ error: "Password must contain at least 12 characters and be no more than 1,024 bytes." });
        return;
      }
      const passwordHash = await hashCloudPassword(body.password);
      const reset = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "staff.manage",
        async client => {
          const result = await client.query<{ reset: boolean }>(
            "SELECT app_private.reset_shop_staff_password($1, $2) AS reset",
            [userId, passwordHash]
          );
          return result.rows[0]?.reset === true;
        }
      );
      if (!reset) {
        res.status(404).json({ error: "Employee was not found in this shop." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ passwordReset: true, sessionsRevoked: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
