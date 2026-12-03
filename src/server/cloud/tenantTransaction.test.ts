import assert from "node:assert/strict";
import test from "node:test";
import {
  resolvePersistenceConfig
} from "./runtimeConfig.ts";
import {
  withCloudTransaction,
  withTenantTransaction,
  withAuthorizedTenantTransaction,
  withAuthorizedShopTransaction,
  CloudAuthorizationError,
  type CloudPgClient,
  type CloudPgPool,
  type CloudQueryResult
} from "./tenantTransaction.ts";

class FakeClient implements CloudPgClient {
  readonly calls: Array<{ sql: string; values?: readonly unknown[] }> = [];
  released = false;
  failOnSql: string | null = null;
  resultRows = new Map<string, unknown[]>();

  async query<Row = unknown>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<CloudQueryResult<Row>> {
    this.calls.push({ sql, values });
    if (this.failOnSql === sql) {
      throw new Error(`query failed: ${sql}`);
    }
    return { rows: (this.resultRows.get(sql) ?? []) as Row[], rowCount: 0 };
  }

  release(): void {
    this.released = true;
  }
}

class FakePool implements CloudPgPool {
  readonly client = new FakeClient();
  connectCalls = 0;

  async connect(): Promise<CloudPgClient> {
    this.connectCalls += 1;
    return this.client;
  }
}

test("local persistence remains the default and ignores cloud credentials", () => {
  assert.deepEqual(resolvePersistenceConfig({ DATABASE_URL: "postgres://unused" }), {
    mode: "local"
  });
});

test("cloud persistence requires an explicit mode and DATABASE_URL", () => {
  assert.throws(
    () => resolvePersistenceConfig({ BOH_STORAGE_MODE: "cloud" }),
    /DATABASE_URL is required/
  );

  assert.deepEqual(
    resolvePersistenceConfig({
      BOH_STORAGE_MODE: "cloud",
      DATABASE_URL: "postgres://db.example.test/app"
    }),
    { mode: "cloud", databaseUrl: "postgres://db.example.test/app" }
  );
});

test("unknown persistence mode fails closed", () => {
  assert.throws(
    () => resolvePersistenceConfig({ BOH_STORAGE_MODE: "automatic" }),
    /BOH_STORAGE_MODE/
  );
});

test("tenant transaction sets all RLS context on the same connection before work", async () => {
  const pool = new FakePool();
  const context = {
    userId: "a0000000-0000-0000-0000-000000000001",
    tenantId: "10000000-0000-0000-0000-000000000001",
    shopId: "a2000000-0000-0000-0000-000000000001"
  };

  const result = await withTenantTransaction(pool, context, async (client) => {
    assert.equal(client, pool.client);
    pool.client.calls.push({ sql: "WORK" });
    return "ok";
  });

  assert.equal(result, "ok");
  assert.deepEqual(
    pool.client.calls.map((call) => call.sql),
    [
      "BEGIN",
      "SELECT set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true), set_config('app.shop_id', $3, true)",
      "WORK",
      "COMMIT"
    ]
  );
  assert.deepEqual(pool.client.calls[1].values, [
    context.userId,
    context.tenantId,
    context.shopId
  ]);
  assert.equal(pool.client.released, true);
});

test("tenant-level transaction clears shop context with an empty transaction-local value", async () => {
  const pool = new FakePool();

  await withTenantTransaction(
    pool,
    {
      userId: "a0000000-0000-0000-0000-000000000001",
      tenantId: "10000000-0000-0000-0000-000000000001"
    },
    async () => undefined
  );

  assert.deepEqual(pool.client.calls[1].values, [
    "a0000000-0000-0000-0000-000000000001",
    "10000000-0000-0000-0000-000000000001",
    ""
  ]);
});

test("invalid tenant context is rejected before acquiring a connection", async () => {
  const pool = new FakePool();

  await assert.rejects(
    withTenantTransaction(
      pool,
      {
        userId: "not-a-uuid",
        tenantId: "10000000-0000-0000-0000-000000000001"
      },
      async () => undefined
    ),
    /userId must be a valid UUID/
  );

  assert.equal(pool.connectCalls, 0);
});


test("authorized tenant transaction validates tenant and shop before setting RLS scope", async () => {
  const pool = new FakePool();
  const context = {
    userId: "a0000000-0000-0000-0000-000000000001",
    tenantId: "10000000-0000-0000-0000-000000000001",
    shopId: "a2000000-0000-0000-0000-000000000001"
  };
  pool.client.resultRows.set(
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    [{ allowed: true }]
  );
  pool.client.resultRows.set(
    "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
    [{ allowed: true }]
  );

  const result = await withAuthorizedTenantTransaction(pool, context, async client => {
    assert.equal(client, pool.client);
    pool.client.calls.push({ sql: "BUSINESS_WORK" });
    return "authorized";
  });

  assert.equal(result, "authorized");
  assert.deepEqual(pool.client.calls.map(call => call.sql), [
    "BEGIN",
    "SELECT set_config('app.user_id', $1, true)",
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
    "SELECT set_config('app.tenant_id', $1, true), set_config('app.shop_id', $2, true)",
    "BUSINESS_WORK",
    "COMMIT"
  ]);
  assert.equal(pool.client.released, true);
});

test("unauthorized shop is rejected and transaction rolls back before business work", async () => {
  const pool = new FakePool();
  pool.client.resultRows.set(
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    [{ allowed: true }]
  );
  pool.client.resultRows.set(
    "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
    [{ allowed: false }]
  );
  let workCalled = false;

  await assert.rejects(
    withAuthorizedTenantTransaction(pool, {
      userId: "a0000000-0000-0000-0000-000000000001",
      tenantId: "10000000-0000-0000-0000-000000000001",
      shopId: "b2000000-0000-0000-0000-000000000002"
    }, async () => {
      workCalled = true;
    }),
    CloudAuthorizationError
  );

  assert.equal(workCalled, false);
  assert.deepEqual(pool.client.calls.map(call => call.sql), [
    "BEGIN",
    "SELECT set_config('app.user_id', $1, true)",
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
    "ROLLBACK"
  ]);
  assert.equal(pool.client.released, true);
});

test("tenant membership denial prevents tenant context and work", async () => {
  const pool = new FakePool();
  pool.client.resultRows.set(
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    [{ allowed: false }]
  );

  await assert.rejects(
    withAuthorizedTenantTransaction(pool, {
      userId: "a0000000-0000-0000-0000-000000000001",
      tenantId: "20000000-0000-0000-0000-000000000002"
    }, async () => assert.fail("work must not run")),
    /Active tenant membership is required/
  );

  assert.deepEqual(pool.client.calls.map(call => call.sql), [
    "BEGIN",
    "SELECT set_config('app.user_id', $1, true)",
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    "ROLLBACK"
  ]);
});


test("shop capability is checked after membership and RLS scope in the same transaction", async () => {
  const pool = new FakePool();
  pool.client.resultRows.set(
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    [{ allowed: true }]
  );
  pool.client.resultRows.set(
    "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
    [{ allowed: true }]
  );
  pool.client.resultRows.set(
    "SELECT role, permissions FROM public.shop_memberships WHERE tenant_id = $1 AND shop_id = $2 AND user_id = $3 AND status = 'active' LIMIT 1",
    [{ role: "cashier", permissions: {} }]
  );

  const result = await withAuthorizedShopTransaction(pool, {
    userId: "a0000000-0000-0000-0000-000000000001",
    tenantId: "10000000-0000-0000-0000-000000000001",
    shopId: "a2000000-0000-0000-0000-000000000001"
  }, "sales.create", async () => "sale permitted");

  assert.equal(result, "sale permitted");
  assert.equal(pool.client.calls.at(-2)?.sql.includes("public.shop_memberships"), true);
  assert.equal(pool.client.calls.at(-1)?.sql, "COMMIT");
});

test("shop capability denial rolls back before protected business work", async () => {
  const pool = new FakePool();
  pool.client.resultRows.set(
    "SELECT app_private.has_active_tenant_membership($1) AS allowed",
    [{ allowed: true }]
  );
  pool.client.resultRows.set(
    "SELECT app_private.has_active_shop_membership($1, $2) AS allowed",
    [{ allowed: true }]
  );
  pool.client.resultRows.set(
    "SELECT role, permissions FROM public.shop_memberships WHERE tenant_id = $1 AND shop_id = $2 AND user_id = $3 AND status = 'active' LIMIT 1",
    [{ role: "cashier", permissions: {} }]
  );
  let workCalled = false;

  await assert.rejects(
    withAuthorizedShopTransaction(pool, {
      userId: "a0000000-0000-0000-0000-000000000001",
      tenantId: "10000000-0000-0000-0000-000000000001",
      shopId: "a2000000-0000-0000-0000-000000000001"
    }, "sales.cancel_posted", async () => {
      workCalled = true;
    }),
    CloudAuthorizationError
  );

  assert.equal(workCalled, false);
  assert.equal(pool.client.calls.at(-1)?.sql, "ROLLBACK");
});

test("work failure rolls back and releases the checked-out connection", async () => {
  const pool = new FakePool();

  await assert.rejects(
    withCloudTransaction(pool, async () => {
      throw new Error("service failed");
    }),
    /service failed/
  );

  assert.deepEqual(
    pool.client.calls.map((call) => call.sql),
    ["BEGIN", "ROLLBACK"]
  );
  assert.equal(pool.client.released, true);
});

test("commit failure attempts rollback and always releases the connection", async () => {
  const pool = new FakePool();
  pool.client.failOnSql = "COMMIT";

  await assert.rejects(
    withCloudTransaction(pool, async () => "result"),
    /query failed: COMMIT/
  );

  assert.deepEqual(
    pool.client.calls.map((call) => call.sql),
    ["BEGIN", "COMMIT", "ROLLBACK"]
  );
  assert.equal(pool.client.released, true);
});
