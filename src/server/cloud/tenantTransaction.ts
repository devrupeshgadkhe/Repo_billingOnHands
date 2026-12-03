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
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
