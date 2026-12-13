import { randomUUID } from "node:crypto";
import { withCloudTransaction, type CloudPgPool } from "./tenantTransaction.ts";
import { CLIENT_ID_PATTERN } from "./syncService.ts";

export interface ProvisionRemoteSubscriberInput {
  clientId: string;
  tenantName: string;
  tenantSlug: string;
  shopName: string;
  shopCode: string;
  businessType: string;
  operationMode?: "retail" | "wholesale" | "both";
  ownerUserId: string;
  planTier?: "remote" | "remote_enterprise";
  maxShops?: number;
  maxDevices?: number;
  expiresAt?: string | null;
}

export interface ProvisionedRemoteSubscriber {
  tenantId: string;
  shopId: string;
  clientId: string;
  planTier: "remote" | "remote_enterprise";
  cloudSyncEnabled: true;
  status: "active";
}

/**
 * Privileged provisioning workflow (runs under migration/admin role, never
 * billing_app_runtime). Only called when a customer activates a Remote Plan.
 * Local-only customers are NEVER provisioned into the shared cloud database.
 */
export async function provisionRemoteSubscriber(
  privilegedPool: CloudPgPool,
  input: ProvisionRemoteSubscriberInput
): Promise<ProvisionedRemoteSubscriber> {
  const clientId = input.clientId.trim();
  if (!CLIENT_ID_PATTERN.test(clientId)) {
    throw new TypeError("clientId must match ^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$.");
  }
  const planTier = input.planTier ?? "remote";
  if (planTier !== "remote" && planTier !== "remote_enterprise") {
    throw new TypeError("Only remote or remote_enterprise plans can be provisioned to cloud.");
  }

  return withCloudTransaction(privilegedPool, async client => {
    const existingTenant = await client.query<{ id: string }>(
      "SELECT id FROM public.tenants WHERE client_id = $1 LIMIT 1",
      [clientId]
    );

    let tenantId = existingTenant.rows[0]?.id;
    if (!tenantId) {
      const createdTenant = await client.query<{ id: string }>(
        "INSERT INTO public.tenants (id, name, slug, client_id, status) VALUES ($1, $2, $3, $4, 'active') RETURNING id",
        [randomUUID(), input.tenantName.trim(), input.tenantSlug.trim().toLowerCase(), clientId]
      );
      tenantId = createdTenant.rows[0]?.id;
      if (!tenantId) throw new Error("Failed to create cloud tenant.");

      await client.query(
        "INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active') " +
          "ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = 'owner', status = 'active'",
        [tenantId, input.ownerUserId]
      );
    }

    const existingShop = await client.query<{ id: string }>(
      "SELECT id FROM public.shops WHERE tenant_id = $1 AND code = $2 LIMIT 1",
      [tenantId, input.shopCode.trim().toUpperCase()]
    );
    let shopId = existingShop.rows[0]?.id;
    if (!shopId) {
      const createdShop = await client.query<{ id: string }>(
        "INSERT INTO public.shops (id, tenant_id, name, code, business_type, operation_mode, status) " +
          "VALUES ($1, $2, $3, $4, $5, $6, 'active') RETURNING id",
        [
          randomUUID(),
          tenantId,
          input.shopName.trim(),
          input.shopCode.trim().toUpperCase(),
          input.businessType,
          input.operationMode ?? "retail"
        ]
      );
      shopId = createdShop.rows[0]?.id;
      if (!shopId) throw new Error("Failed to create cloud shop.");

      await client.query(
        "INSERT INTO public.shop_memberships (tenant_id, shop_id, user_id, role, status) VALUES ($1, $2, $3, 'shop_owner', 'active') " +
          "ON CONFLICT (tenant_id, shop_id, user_id) DO UPDATE SET role = 'shop_owner', status = 'active'",
        [tenantId, shopId, input.ownerUserId]
      );
    }

    await client.query(
      "INSERT INTO public.tenant_subscriptions " +
        "(tenant_id, client_id, plan_tier, cloud_sync_enabled, status, max_shops, max_devices, started_at, expires_at) " +
        "VALUES ($1, $2, $3, true, 'active', $4, $5, now(), $6) " +
        "ON CONFLICT (tenant_id) DO UPDATE SET " +
        "plan_tier = EXCLUDED.plan_tier, cloud_sync_enabled = true, status = 'active', " +
        "max_shops = EXCLUDED.max_shops, max_devices = EXCLUDED.max_devices, " +
        "expires_at = EXCLUDED.expires_at, updated_at = now()",
      [
        tenantId,
        clientId,
        planTier,
        input.maxShops ?? 1,
        input.maxDevices ?? 3,
        input.expiresAt ?? null
      ]
    );

    return {
      tenantId,
      shopId,
      clientId,
      planTier,
      cloudSyncEnabled: true,
      status: "active"
    };
  });
}

/**
 * Suspends or downgrades a tenant subscription to local-only.
 * Existing local node retains all data locally; cloud sync writes/reads stop immediately.
 */
export async function updateRemoteSubscriptionState(
  privilegedPool: CloudPgPool,
  params: {
    clientId: string;
    planTier: "local" | "remote" | "remote_enterprise";
    status: "inactive" | "active" | "grace" | "suspended" | "cancelled";
    graceUntil?: string | null;
  }
): Promise<void> {
  const cloudSyncEnabled = params.planTier !== "local" && (params.status === "active" || params.status === "grace");
  await withCloudTransaction(privilegedPool, async client => {
    const updated = await client.query<{ tenant_id: string }>(
      "UPDATE public.tenant_subscriptions SET plan_tier = $2, cloud_sync_enabled = $3, status = $4, " +
        "grace_until = $5, updated_at = now() WHERE client_id = $1 RETURNING tenant_id",
      [params.clientId.trim(), params.planTier, cloudSyncEnabled, params.status, params.graceUntil ?? null]
    );
    if (!updated.rows[0]) {
      throw new Error("Subscription record not found for clientId.");
    }
  });
}
