import { hasShopCapability, type ShopCapability } from "./shopAuthorization.ts";
export interface CloudQueryResult<Row = unknown> {
  rows: Row[];
  rowCount?: number | null;
}

export interface CloudPgClient {
  query<Row = unknown>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<CloudQueryResult<Row>>;
  release(): void;
}

export interface CloudPgPool {
  connect(): Promise<CloudPgClient>;
}

export interface TenantRequestContext {
  userId: string;
  tenantId: string;
  shopId?: string | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: string, fieldName: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new TypeError(`${fieldName} must be a valid UUID.`);
  }
}

/**
 * Runs work on one checked-out connection and one explicit transaction.
 * The callback must use the supplied client and must not acquire another
 * connection for tenant-scoped queries.
 */
export async function withCloudTransaction<T>(
  pool: CloudPgPool,
  work: (client: CloudPgClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const result = await work(client);

    await client.query("COMMIT");
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "Cloud transaction failed and rollback also failed."
        );
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Establishes trusted, transaction-local RLS context for a single request.
 * Membership validation must happen before this function is called.
 */
export async function withTenantTransaction<T>(
  pool: CloudPgPool,
  context: TenantRequestContext,
  work: (client: CloudPgClient) => Promise<T>
): Promise<T> {
  assertUuid(context.userId, "userId");
  assertUuid(context.tenantId, "tenantId");

  const shopId = context.shopId ?? "";
  if (shopId !== "") {
    assertUuid(shopId, "shopId");
  }

  return withCloudTransaction(pool, async (client) => {
    await client.query(
      "SELECT set_config('app.user_id', $1, true), " +
        "set_config('app.tenant_id', $2, true), " +
        "set_config('app.shop_id', $3, true)",
      [context.userId, context.tenantId, shopId]
    );

    return work(client);
  });
}

export class CloudAuthorizationError extends Error {
  constructor(message = "Tenant or shop access is not permitted.") {
    super(message);
    this.name = "CloudAuthorizationError";
  }
}

/**
 * Validates the authenticated user's active memberships and establishes RLS
 * context in the same transaction as the caller's work. Do not split these
 * checks from business queries across separate pooled connections.
 */
export async function withAuthorizedTenantTransaction<T>(
  pool: CloudPgPool,
  context: TenantRequestContext,
  work: (client: CloudPgClient) => Promise<T>
): Promise<T> {
  assertUuid(context.userId, "userId");
  assertUuid(context.tenantId, "tenantId");

  const shopId = context.shopId ?? "";
  if (shopId !== "") assertUuid(shopId, "shopId");

  return withCloudTransaction(pool, async client => {
    await client.query(
      "SELECT set_config('app.user_id', $1, true)",
      [context.userId]
    );

    const tenantMembership = await client.query<{ allowed: boolean }>(
      "SELECT app_private.has_active_tenant_membership($1) AS allowed",
      [context.tenantId]
    );
    if (tenantMembership.rows[0]?.allowed !== true) {
      throw new CloudAuthorizationError("Active tenant membership is required.");
    }

    if (shopId) {
      const shopMembership = await client.query<{ allowed: boolean }>(
        "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
        [context.tenantId, shopId]
      );
      if (shopMembership.rows[0]?.allowed !== true) {
        throw new CloudAuthorizationError("Active shop membership is required.");
      }
    }

    await client.query(
      "SELECT set_config('app.tenant_id', $1, true), set_config('app.shop_id', $2, true)",
      [context.tenantId, shopId]
    );

    return work(client);
  });
}

/**
 * Adds the role/capability gate after active membership validation and after
 * RLS context has been established on the same transaction connection.
 */
export async function withAuthorizedShopTransaction<T>(
  pool: CloudPgPool,
  context: TenantRequestContext & { shopId: string },
  capability: ShopCapability,
  work: (client: CloudPgClient) => Promise<T>
): Promise<T> {
  return withAuthorizedTenantTransaction(pool, context, async client => {
    const membership = await client.query<{
      role: string;
      permissions: unknown;
    }>(
      "SELECT role, permissions FROM public.shop_memberships " +
        "WHERE tenant_id = $1 AND shop_id = $2 AND user_id = $3 AND status = 'active' " +
        "LIMIT 1",
      [context.tenantId, context.shopId, context.userId]
    );
    const row = membership.rows[0];
    if (!row || !hasShopCapability(row.role, row.permissions, capability)) {
      throw new CloudAuthorizationError("The required shop capability is not granted.");
    }
    return work(client);
  });
}

export class CloudSubscriptionError extends Error {
  readonly code = "REMOTE_SUBSCRIPTION_REQUIRED";

  constructor(message = "An active Remote Cloud Plan subscription is required for cloud database sync.") {
    super(message);
    this.name = "CloudSubscriptionError";
  }
}

/**
 * Enforces shop authorization AND active remote-plan entitlement inside the
 * same PostgreSQL transaction. Non-remote/local-only tenants are strictly
 * blocked from persisting or reading cloud sync records.
 */
export async function withAuthorizedRemoteSyncTransaction<T>(
  pool: CloudPgPool,
  context: TenantRequestContext & { shopId: string },
  capability: ShopCapability,
  work: (client: CloudPgClient) => Promise<T>
): Promise<T> {
  return withAuthorizedShopTransaction(pool, context, capability, async client => {
    const subscription = await client.query<{ allowed: boolean }>(
      "SELECT app_private.has_active_remote_subscription($1) AS allowed",
      [context.tenantId]
    );
    if (subscription.rows[0]?.allowed !== true) {
      throw new CloudSubscriptionError();
    }
    return work(client);
  });
}

