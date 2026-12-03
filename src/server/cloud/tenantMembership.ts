import {
  withTenantTransaction,
  type CloudPgPool,
  type TenantRequestContext
} from "./tenantTransaction.ts";

/**
 * Confirms the requested tenant/shop membership using the same RLS predicates
 * that protect application rows. The check runs with transaction-local context.
 */
export async function hasActiveTenantShopMembership(
  pool: CloudPgPool,
  context: TenantRequestContext
): Promise<boolean> {
  return withTenantTransaction(pool, context, async (client) => {
    const tenantResult = await client.query<{ allowed: boolean }>(
      "SELECT app_private.has_active_tenant_membership($1) AS allowed",
      [context.tenantId]
    );

    if (tenantResult.rows[0]?.allowed !== true) {
      return false;
    }

    if (!context.shopId) {
      return true;
    }

    const shopResult = await client.query<{ allowed: boolean }>(
      "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
      [context.tenantId, context.shopId]
    );

    return shopResult.rows[0]?.allowed === true;
  });
}
