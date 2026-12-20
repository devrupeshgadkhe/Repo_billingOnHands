import assert from "node:assert/strict";
import test from "node:test";
import type { CloudPgClient, CloudQueryResult } from "./tenantTransaction.ts";
import { getLatestShopSnapshotInTransaction, sha256Hex } from "./syncService.ts";

const TENANT_ID = "11111111-1111-4111-8111-111111111111";
const SHOP_ID = "22222222-2222-4222-8222-222222222222";

function makeClient(deviceStatus: string | null, snapshot: Record<string, unknown> | null, checksumOverride?: string) {
  const calls: string[] = [];
  const client = {
    async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
      calls.push(sql);
      if (sql.includes("FROM public.client_sync_devices")) {
        return { rows: deviceStatus ? [{ status: deviceStatus } as unknown as Row] : [], rowCount: deviceStatus ? 1 : 0 };
      }
      if (sql.includes("FROM public.shop_sync_snapshots")) {
        if (!snapshot) return { rows: [], rowCount: 0 };
        return { rows: [{
          migration_run_id: "33333333-3333-4333-8333-333333333333",
          source_checksum: checksumOverride ?? sha256Hex(snapshot),
          entity_counts: { items: 1, parties: 0 }, payload: snapshot, sync_seq_at_snapshot: "7"
        } as unknown as Row], rowCount: 1 };
      }
      throw new Error("Unexpected SQL: " + sql);
    },
    release() {}
  } as unknown as CloudPgClient;
  return { client, calls };
}

test("returns checksum-verified snapshot and cursor to an active registered device", async () => {
  const snapshot = { business: { name: "Test Shop" }, items: [{ id: "item-1" }] };
  const { client, calls } = makeClient("active", snapshot);
  const result = await getLatestShopSnapshotInTransaction(client, { tenantId: TENANT_ID, shopId: SHOP_ID }, "DEV-SECONDARY-1");
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.snapshot, snapshot);
  assert.equal(result.body.sourceChecksum, sha256Hex(snapshot));
  assert.equal(result.body.syncSeq, 7);
  assert.equal(calls.length, 2);
});

test("blocks unregistered, revoked, and inactive devices before snapshot access", async () => {
  for (const status of [null, "revoked", "inactive"]) {
    const { client, calls } = makeClient(status, { items: [] });
    const result = await getLatestShopSnapshotInTransaction(client, { tenantId: TENANT_ID, shopId: SHOP_ID }, "DEV-SECONDARY-1");
    assert.equal(result.status, 403);
    assert.equal(calls.length, 1);
  }
});

test("reports missing snapshot and rejects corrupted stored payload", async () => {
  const missing = await getLatestShopSnapshotInTransaction(makeClient("active", null).client, { tenantId: TENANT_ID, shopId: SHOP_ID }, "DEV-SECONDARY-1");
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, "SNAPSHOT_NOT_FOUND");
  const corrupt = await getLatestShopSnapshotInTransaction(
    makeClient("active", { items: [{ id: "item-1" }] }, "incorrect-checksum").client,
    { tenantId: TENANT_ID, shopId: SHOP_ID }, "DEV-SECONDARY-1"
  );
  assert.equal(corrupt.status, 409);
  assert.equal(corrupt.body.code, "SNAPSHOT_CHECKSUM_MISMATCH");
});
