import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const SETTING_KEY = "loyalty_config";

export interface CloudLoyaltyConfig {
  enabled: boolean;
  pointsPer100Rupees: number;
  redemptionRate: number;
  minPointsToRedeem: number;
  maxRedemptionPercentage: number;
  expiryDays: number;
}

export const DEFAULT_CLOUD_LOYALTY_CONFIG: CloudLoyaltyConfig = {
  enabled: true,
  pointsPer100Rupees: 1,
  redemptionRate: 1,
  minPointsToRedeem: 10,
  maxRedemptionPercentage: 50,
  expiryDays: 365
};

function parseConfig(value: unknown): CloudLoyaltyConfig | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const allowed = new Set(["enabled", "pointsPer100Rupees", "redemptionRate", "minPointsToRedeem", "maxRedemptionPercentage", "expiryDays"]);
  if (Object.keys(input).length !== allowed.size || Object.keys(input).some(key => !allowed.has(key))) return null;
  const { enabled, pointsPer100Rupees, redemptionRate, minPointsToRedeem, maxRedemptionPercentage, expiryDays } = input;
  const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (typeof enabled !== "boolean" ||
      !finite(pointsPer100Rupees) || pointsPer100Rupees <= 0 || pointsPer100Rupees > 1_000_000 ||
      !finite(redemptionRate) || redemptionRate <= 0 || redemptionRate > 10_000 ||
      !finite(minPointsToRedeem) || minPointsToRedeem < 0 || minPointsToRedeem > 1_000_000_000 ||
      !finite(maxRedemptionPercentage) || maxRedemptionPercentage < 0 || maxRedemptionPercentage > 100 ||
      !Number.isSafeInteger(expiryDays) || (expiryDays as number) < 0 || (expiryDays as number) > 36_500) return null;
  return { enabled, pointsPer100Rupees, redemptionRate, minPointsToRedeem, maxRedemptionPercentage, expiryDays: expiryDays as number };
}

export function readCloudLoyaltyConfig(value: unknown): CloudLoyaltyConfig {
  if (value === undefined || value === null) return DEFAULT_CLOUD_LOYALTY_CONFIG;
  const parsed = typeof value === "string" ? (() => { try { return JSON.parse(value); } catch { return null; } })() : value;
  const config = parseConfig(parsed);
  if (!config) throw new Error("Stored loyalty settings are invalid; update them before using loyalty features.");
  return config;
}

export function createLoyaltySettingsRouter(
  pool: CloudPgPool,
  sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)
) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/settings/loyalty", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      const config = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "shop.profile.read",
        async client => {
          const result = await client.query<{ setting_value: unknown }>(
            "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key=$3",
            [tenantId, shopId, SETTING_KEY]
          );
          return readCloudLoyaltyConfig(result.rows[0]?.setting_value);
        }
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ config });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/tenants/:tenantId/shops/:shopId/settings/loyalty", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      const key = req.get("idempotency-key");
      if (!key || !IDEMPOTENCY.test(key)) {
        res.status(400).json({ error: "A valid Idempotency-Key header is required." });
        return;
      }
      const config = parseConfig(req.body);
      if (!config) {
        res.status(400).json({ error: "Loyalty settings must contain valid values for all supported fields." });
        return;
      }

      const canonical = JSON.stringify(config);
      const requestHash = createHash("sha256").update(canonical).digest("hex");
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(
        pool, { userId, tenantId, shopId }, "shop.settings.manage",
        async client => {
          await client.query(
            "DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",
            [tenantId, shopId, key]
          );
          const reserved = await client.query<{ id: string }>(
            "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
            [tenantId, shopId, key, requestHash]
          );
          if (!reserved.rows[0]) {
            const prior = await client.query<{ request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null }>(
              "SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
              [tenantId, shopId, key]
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

          const beforeResult = await client.query<{ setting_value: unknown }>(
            "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key=$3 FOR UPDATE",
            [tenantId, shopId, SETTING_KEY]
          );
          const before = beforeResult.rows[0]?.setting_value ?? null;
          const saved = await client.query<{ setting_value: unknown }>(
            "INSERT INTO public.shop_settings(tenant_id,shop_id,setting_key,setting_value,schema_version,updated_at) VALUES($1,$2,$3,$4::jsonb,1,clock_timestamp()) ON CONFLICT(tenant_id,shop_id,setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,schema_version=1,updated_at=clock_timestamp() RETURNING setting_value",
            [tenantId, shopId, SETTING_KEY, JSON.stringify(config)]
          );
          const after = readCloudLoyaltyConfig(saved.rows[0]?.setting_value ?? config);
          await client.query(
            "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'shop.loyalty.settings.updated','shop_settings',$4::jsonb,$5::jsonb,$6)",
            [tenantId, shopId, userId, before === null ? null : JSON.stringify(before), JSON.stringify(after), randomUUID()]
          );
          const responseBody = { config: after };
          await client.query(
            "UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
            [tenantId, shopId, key, JSON.stringify(responseBody)]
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
