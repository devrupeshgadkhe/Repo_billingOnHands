import assert from "node:assert/strict";
import test from "node:test";
import type { CloudPgClient, CloudQueryResult } from "./tenantTransaction.ts";
import { getLatestShopSnapshotInTransaction, sha256Hex } from "./syncService.ts";

const TENANT_ID = "11111111-1111-4111-8111-111111111111";
const SHOP_ID = "22222222-2222-4222-8222-222222222222";

function makeClient(
  deviceStatus: string | null,
  snapshot: Record<string, unknown> | null,
  checksumOverride?: string,
  countsOverride?: Record<string, number> | null,
  sequenceOverride: string | number = "7"
) {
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
          entity_counts: countsOverride === undefined ? {
            items: Array.isArray(snapshot.items) ? snapshot.items.length : 0,
            parties: Array.isArray(snapshot.parties) ? snapshot.parties.length : 0,
            invoices: 0, transactions: 0, godowns: 0, stockTransfers: 0, quotations: 0,
            challans: 0, offers: 0, tables: 0, kitchenConsumptions: 0, serviceJobs: 0,
            liquorProducts: 0, liquorSuppliers: 0, liquorPurchases: 0, liquorWholesaleParties: 0,
            liquorRateCards: 0, liquorWholesaleSales: 0, liquorCounterSales: 0, liquorReturns: 0,
            liquorPayments: 0, liquorDailyClosings: 0
          } : countsOverride,
          payload: snapshot, sync_seq_at_snapshot: sequenceOverride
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


test("rejects snapshot when persisted entity counts do not match its payload", async () => {
  const snapshot = { items: [{ id: "item-1" }], parties: [] };
  const { client } = makeClient("active", snapshot, undefined, {
    items: 2, parties: 0, invoices: 0, transactions: 0, godowns: 0, stockTransfers: 0,
    quotations: 0, challans: 0, offers: 0, tables: 0, kitchenConsumptions: 0,
    serviceJobs: 0, liquorProducts: 0, liquorSuppliers: 0, liquorPurchases: 0,
    liquorWholesaleParties: 0, liquorRateCards: 0, liquorWholesaleSales: 0,
    liquorCounterSales: 0, liquorReturns: 0, liquorPayments: 0, liquorDailyClosings: 0
  });
  const result = await getLatestShopSnapshotInTransaction(client, { tenantId: TENANT_ID, shopId: SHOP_ID }, "DEV-SECONDARY-1");
  assert.equal(result.status, 409);
  assert.equal(result.body.code, "SNAPSHOT_RECONCILIATION_MISMATCH");
});

test("rejects malformed snapshot count metadata and unsafe snapshot cursors", async () => {
  const snapshot = { items: [{ id: "item-1" }] };
  const missingCounts = await getLatestShopSnapshotInTransaction(
    makeClient("active", snapshot, undefined, null).client,
    { tenantId: TENANT_ID, shopId: SHOP_ID },
    "DEV-SECONDARY-1"
  );
  assert.equal(missingCounts.status, 409);
  assert.equal(missingCounts.body.code, "SNAPSHOT_RECONCILIATION_MISMATCH");

  const invalidCursor = await getLatestShopSnapshotInTransaction(
    makeClient("active", snapshot, undefined, undefined, "9007199254740992").client,
    { tenantId: TENANT_ID, shopId: SHOP_ID },
    "DEV-SECONDARY-1"
  );
  assert.equal(invalidCursor.status, 409);
  assert.equal(invalidCursor.body.code, "SNAPSHOT_CURSOR_INVALID");
});

test("accepts valid SHA-256 checksums encoded with uppercase hexadecimal characters", async () => {
  const snapshot = { items: [{ id: "item-1" }] };
  const uppercaseChecksum = sha256Hex(snapshot).toUpperCase();
  const { client } = makeClient("active", snapshot, uppercaseChecksum);
  const result = await getLatestShopSnapshotInTransaction(
    client,
    { tenantId: TENANT_ID, shopId: SHOP_ID },
    "DEV-SECONDARY-1"
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.sourceChecksum, sha256Hex(snapshot));
});
