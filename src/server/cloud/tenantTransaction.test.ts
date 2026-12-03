import assert from "node:assert/strict";
import test from "node:test";
import {
  resolvePersistenceConfig
} from "./runtimeConfig.ts";
import {
  withCloudTransaction,
  withTenantTransaction,
  type CloudPgClient,
  type CloudPgPool,
  type CloudQueryResult
} from "./tenantTransaction.ts";

class FakeClient implements CloudPgClient {
  readonly calls: Array<{ sql: string; values?: readonly unknown[] }> = [];
  released = false;
  failOnSql: string | null = null;

  async query<Row = unknown>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<CloudQueryResult<Row>> {
    this.calls.push({ sql, values });
    if (this.failOnSql === sql) {
      throw new Error(`query failed: ${sql}`);
    }
    return { rows: [], rowCount: 0 };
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
