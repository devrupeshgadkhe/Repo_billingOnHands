import assert from "node:assert/strict";
import { Pool } from "pg";
import test from "node:test";
import { buildSyncAdvisoryLockKeys } from "./syncService.ts";

const databaseUrl = process.env.TEST_DATABASE_ADMIN_URL;
const integrationEnabled = Boolean(databaseUrl);
const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";

test("PostgreSQL serializes same sync mutation/entity keys and isolates tenant/shop scopes", {
  skip: !integrationEnabled,
  timeout: 30_000
}, async () => {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: false,
    max: 3,
    connectionTimeoutMillis: 10_000,
    query_timeout: 10_000,
    statement_timeout: 10_000
  });
  const first = await pool.connect();
  const second = await pool.connect();

  try {
    const mutations = [{
      mutationId: "integration-mutation-0001",
      entityType: "item",
      entityId: "integration-item-0001"
    }];
    const keys = buildSyncAdvisoryLockKeys(tenantId, shopId, mutations);
    assert.deepEqual(keys, [...keys].sort());
    assert.equal(keys.length, 2);
    assert.ok(keys.includes(`boh-sync-mutation:${tenantId}:${shopId}:integration-mutation-0001`));
    assert.ok(keys.includes(`boh-sync-entity:${tenantId}:${shopId}:item:integration-item-0001`));

    await first.query("BEGIN");
    await second.query("BEGIN");
    try {
      for (const key of keys) {
        await first.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key]);
      }

      const sameScope = await second.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired",
        [keys[0]]
      );
      assert.equal(sameScope.rows[0]?.acquired, false, "a concurrent transaction must not acquire an already-held sync key");

      const otherTenantKey = buildSyncAdvisoryLockKeys(
        "30000000-0000-4000-8000-000000000001",
        shopId,
        mutations
      )[0];
      const otherTenant = await second.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired",
        [otherTenantKey]
      );
      assert.equal(otherTenant.rows[0]?.acquired, true, "another tenant must use an independent advisory lock");

      const otherShopKey = buildSyncAdvisoryLockKeys(
        tenantId,
        "40000000-0000-4000-8000-000000000001",
        mutations
      )[0];
      const otherShop = await second.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired",
        [otherShopKey]
      );
      assert.equal(otherShop.rows[0]?.acquired, true, "another shop must use an independent advisory lock");
    } finally {
      await first.query("COMMIT");
    }

    const released = await second.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired",
      [keys[0]]
    );
    assert.equal(released.rows[0]?.acquired, true, "transaction-scoped locks must be released at commit");
  } finally {
    await second.query("ROLLBACK").catch(() => undefined);
    await first.query("ROLLBACK").catch(() => undefined);
    first.release();
    second.release();
    await pool.end();
  }
});

test("sync advisory lock keys remain deterministic and tenant/shop scoped", () => {
  const firstBatch = [
    { mutationId: "mutation-b", entityType: "party", entityId: "party-2" },
    { mutationId: "mutation-a", entityType: "item", entityId: "item-1" }
  ];
  const reorderedBatch = [...firstBatch].reverse();
  const firstKeys = buildSyncAdvisoryLockKeys(tenantId, shopId, firstBatch);
  assert.deepEqual(buildSyncAdvisoryLockKeys(tenantId, shopId, reorderedBatch), firstKeys);
  assert.notDeepEqual(
    buildSyncAdvisoryLockKeys("30000000-0000-4000-8000-000000000001", shopId, firstBatch),
    firstKeys
  );
  assert.notDeepEqual(
    buildSyncAdvisoryLockKeys(tenantId, "40000000-0000-4000-8000-000000000001", firstBatch),
    firstKeys
  );
});
