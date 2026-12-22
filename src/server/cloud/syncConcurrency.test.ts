import assert from "node:assert/strict";
import test from "node:test";
import { pushSyncBatchInTransaction } from "./syncService.ts";
import type { CloudPgClient, CloudQueryResult } from "./tenantTransaction.ts";

const TENANT_ID = "10000000-0000-4000-8000-000000000001";
const SHOP_ID = "20000000-0000-4000-8000-000000000001";
const CLIENT_ID = "BOH-SYNC-TEST";
const DEVICE_ID = "DEV-COUNTER-01";

function makeClient(serverVersion = 0) {
  const statements: Array<{ sql: string; values: readonly unknown[] }> = [];
  const client: CloudPgClient = {
    async query<Row = unknown>(sql: string, values: readonly unknown[] = []): Promise<CloudQueryResult<Row>> {
      const normalized = sql.trim();
      statements.push({ sql: normalized, values });
      if (normalized.includes("SELECT client_id FROM public.tenants")) {
        return { rows: [{ client_id: CLIENT_ID } as unknown as Row], rowCount: 1 };
      }
      if (normalized.includes("SELECT status FROM public.client_sync_devices")) {
        return { rows: [{ status: "active" } as unknown as Row], rowCount: 1 };
      }
      if (normalized.includes("SELECT payload_hash, status, sync_seq, error_code FROM public.sync_inbox")) {
        return { rows: [], rowCount: 0 };
      }
      if (normalized.includes("SELECT COALESCE(MAX(version), 0) AS version FROM public.sync_change_log")) {
        return { rows: [{ version: serverVersion } as unknown as Row], rowCount: 1 };
      }
      if (normalized.startsWith("UPDATE public.sync_shop_watermarks SET next_seq")) {
        return { rows: [{ next_seq: 1 } as unknown as Row], rowCount: 1 };
      }
      if (normalized.startsWith("SELECT pg_advisory_xact_lock")) {
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {}
  };
  return { client, statements };
}

test("sync push acquires mutation and entity advisory locks before idempotency and version reads", async () => {
  const { client, statements } = makeClient();
  const result = await pushSyncBatchInTransaction(
    client,
    { userId: "30000000-0000-4000-8000-000000000001", tenantId: TENANT_ID, shopId: SHOP_ID },
    {
      clientId: CLIENT_ID,
      deviceId: DEVICE_ID,
      mutations: [{
        mutationId: "mutation-concurrency-0001",
        entityType: "item",
        entityId: "item-123",
        operation: "upsert",
        baseVersion: 0,
        payload: { id: "item-123", name: "Updated item" }
      }]
    }
  );

  assert.equal(result.status, 200);
  const lockIndexes = statements
    .map((entry, index) => entry.sql.startsWith("SELECT pg_advisory_xact_lock") ? index : -1)
    .filter(index => index >= 0);
  const inboxIndex = statements.findIndex(entry => entry.sql.includes("SELECT payload_hash, status, sync_seq, error_code FROM public.sync_inbox"));
  const versionIndex = statements.findIndex(entry => entry.sql.includes("SELECT COALESCE(MAX(version), 0) AS version FROM public.sync_change_log"));
  assert.equal(lockIndexes.length, 2);
  assert.ok(lockIndexes.every(index => index < inboxIndex));
  assert.ok(lockIndexes.every(index => index < versionIndex));

  const lockKeys = lockIndexes.map(index => String(statements[index]?.values[0]));
  assert.ok(lockKeys.some(key => key === `boh-sync-mutation:${TENANT_ID}:${SHOP_ID}:mutation-concurrency-0001`));
  assert.ok(lockKeys.some(key => key === `boh-sync-entity:${TENANT_ID}:${SHOP_ID}:item:item-123`));
  assert.deepEqual(lockKeys, [...lockKeys].sort());
});

test("sync push locks every mutation in deterministic order for multi-entity batches", async () => {
  const { client, statements } = makeClient();
  const result = await pushSyncBatchInTransaction(
    client,
    { userId: "30000000-0000-4000-8000-000000000001", tenantId: TENANT_ID, shopId: SHOP_ID },
    {
      clientId: CLIENT_ID,
      deviceId: DEVICE_ID,
      mutations: [
        { mutationId: "mutation-batch-0002", entityType: "party", entityId: "party-2", operation: "upsert", payload: { name: "B" } },
        { mutationId: "mutation-batch-0001", entityType: "item", entityId: "item-1", operation: "upsert", payload: { name: "A" } }
      ]
    }
  );
  assert.equal(result.status, 200);
  const lockKeys = statements
    .filter(entry => entry.sql.startsWith("SELECT pg_advisory_xact_lock"))
    .map(entry => String(entry.values[0]));
  assert.equal(lockKeys.length, 4);
  assert.deepEqual(lockKeys, [...lockKeys].sort());
});


test("sync push rejects a client baseVersion ahead of the server version", async () => {
  const { client, statements } = makeClient(2);
  const result = await pushSyncBatchInTransaction(
    client,
    { userId: "30000000-0000-4000-8000-000000000001", tenantId: TENANT_ID, shopId: SHOP_ID },
    {
      clientId: CLIENT_ID,
      deviceId: DEVICE_ID,
      mutations: [{
        mutationId: "mutation-future-version-0001",
        entityType: "item",
        entityId: "item-future",
        operation: "upsert",
        baseVersion: 7,
        payload: { id: "item-future", name: "Must not overwrite" }
      }]
    }
  );

  assert.equal(result.status, 200);
  const body = result.body as { results: Array<{ status: string; errorCode: string | null }> };
  assert.equal(body.results[0]?.status, "conflict");
  assert.equal(body.results[0]?.errorCode, "VERSION_CONFLICT");
  assert.equal(statements.some(entry => entry.sql.startsWith("UPDATE public.sync_shop_watermarks SET next_seq")), false);
  assert.equal(statements.some(entry => entry.sql.startsWith("INSERT INTO public.sync_change_log")), false);
});
