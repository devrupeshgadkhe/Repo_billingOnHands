import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseState } from "../types.ts";
import {
  applyLocalOutboxPushResults,
  readLocalOutbox,
  recordLocalWriteOutboxIfRemote,
  selectLocalOutboxBatch,
  writeLocalCloudSyncConfig,
  writeLocalOutbox
} from "./localSyncReadiness.ts";

const CONFIG = {
  clientId: "BOH-TESTCLIENT01",
  deviceId: "DEV-DEVICE1",
  deviceName: "Primary desktop",
  planTier: "remote" as const,
  cloudSyncEnabled: true,
  subscriptionStatus: "active" as const,
  migrationStatus: "completed" as const,
  cloudApiBaseUrl: "https://cloud.example.com",
  tenantId: "10000000-0000-0000-0000-000000000001",
  shopId: "20000000-0000-0000-0000-000000000001",
  lastSyncedSeq: 0,
  lastBootstrapAt: "2026-12-24T10:00:00.000Z",
  lastBootstrapChecksum: "a".repeat(64),
  updatedAt: "2026-12-24T10:00:00.000Z"
};

function withDirectory(run: (directory: string) => void): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-typed-outbox-"));
  try {
    writeLocalCloudSyncConfig(directory, CONFIG);
    run(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function state(overrides: Partial<DatabaseState> = {}): DatabaseState {
  return {
    business: { name: "Demo", businessType: "general" } as DatabaseState["business"],
    items: [],
    parties: [],
    invoices: [],
    transactions: [],
    quotations: [],
    ...overrides
  } as DatabaseState;
}

test("records typed entity payloads after bootstrap and never sends Quotations as a delta", () => {
  withDirectory(directory => {
    const previous = state({
      items: [{ id: "item-1", name: "Tea", stockQuantity: 12, salePrice: 20 } as never],
      parties: [{ id: "party-1", name: "Retailer", currentBalance: 400, initialBalance: 0 } as never],
      invoices: []
    });
    const next = state({
      items: [{ id: "item-1", name: "Tea Premium", stockQuantity: 12, salePrice: 25 } as never],
      parties: [{ id: "party-1", name: "Retailer", currentBalance: 400, initialBalance: 0 } as never],
      invoices: [{ id: "invoice-1", invoiceNumber: "INV-1", totalAmount: 100 } as never],
      quotations: [{ id: "quotation-1", quotationNumber: "Q-1" } as never]
    });
    const added = recordLocalWriteOutboxIfRemote(directory, previous, next);
    assert.equal(added.length, 2);
    assert.deepEqual(added.map(entry => entry.entityType), ["item", "invoice"]);
    assert.equal(added[0]?.baseVersion, 0);
    assert.equal(added[0]?.payload.stockQuantity, 12);
    assert.equal(added[1]?.operation, "post");
    assert.equal(added.some(entry => entry.entityType === "quotation"), false);
    assert.equal(readLocalOutbox(directory).length, 2);
  });
});

test("local edits before acknowledgement are version chained and sent one per entity per batch", () => {
  withDirectory(directory => {
    const base = state({ items: [{ id: "item-1", name: "Tea", stockQuantity: 5 } as never] });
    const first = state({ items: [{ id: "item-1", name: "Tea A", stockQuantity: 5 } as never] });
    const second = state({ items: [{ id: "item-1", name: "Tea B", stockQuantity: 5 } as never] });
    recordLocalWriteOutboxIfRemote(directory, base, first);
    recordLocalWriteOutboxIfRemote(directory, first, second);
    const entries = readLocalOutbox(directory);
    assert.deepEqual(entries.map(entry => entry.baseVersion), [0, 1]);
    assert.equal(selectLocalOutboxBatch(entries).length, 1);
    assert.equal(selectLocalOutboxBatch(entries)[0]?.mutationId, entries[0]?.mutationId);
  });
});

test("successful push acknowledgement persists authoritative version for next entity update", () => {
  withDirectory(directory => {
    const base = state({ items: [{ id: "item-1", name: "Tea", stockQuantity: 1 } as never] });
    const next = state({ items: [{ id: "item-1", name: "Tea Plus", stockQuantity: 1 } as never] });
    recordLocalWriteOutboxIfRemote(directory, base, next);
    const [entry] = readLocalOutbox(directory);
    const synced = applyLocalOutboxPushResults([entry!], [{
      mutationId: entry!.mutationId, status: "applied", syncSeq: 9, errorCode: null, version: 1
    }]);
    writeLocalOutbox(directory, synced);
    const [stored] = readLocalOutbox(directory);
    assert.equal(stored?.status, "synced");
    assert.equal(stored?.serverVersion, 1);
    const newer = state({ items: [{ id: "item-1", name: "Tea New", stockQuantity: 1 } as never] });
    const appended = recordLocalWriteOutboxIfRemote(directory, next, newer);
    assert.equal(appended[0]?.baseVersion, 1);
  });
});

test("conflicts block later queued mutations for the same entity and unknown versions cannot be acknowledged", () => {
  withDirectory(directory => {
    const base = state({ items: [{ id: "item-1", name: "Tea", stockQuantity: 1 } as never] });
    const one = state({ items: [{ id: "item-1", name: "Tea A", stockQuantity: 1 } as never] });
    const two = state({ items: [{ id: "item-1", name: "Tea B", stockQuantity: 1 } as never] });
    recordLocalWriteOutboxIfRemote(directory, base, one);
    recordLocalWriteOutboxIfRemote(directory, one, two);
    const entries = readLocalOutbox(directory);
    const blocked = applyLocalOutboxPushResults(entries, [{
      mutationId: entries[0]!.mutationId, status: "conflict", syncSeq: null, errorCode: "VERSION_CONFLICT", version: 2
    }]);
    assert.equal(blocked[0]?.status, "conflict");
    assert.equal(blocked[1]?.status, "conflict");
    assert.equal(blocked[1]?.errorCode, "BLOCKED_BY_PREVIOUS_CONFLICT");
    assert.throws(() => applyLocalOutboxPushResults([entries[0]!], [{
      mutationId: entries[0]!.mutationId, status: "applied", syncSeq: 1, errorCode: null
    }]), /authoritative entity version/);
  });
});

test("does not enqueue before initial cloud bootstrap and emits tombstones for deletions", () => {
  withDirectory(directory => {
    const config = { ...CONFIG, lastBootstrapAt: null };
    writeLocalCloudSyncConfig(directory, config);
    const before = state({ items: [{ id: "item-1", name: "Tea" } as never] });
    const after = state({ items: [] });
    assert.equal(recordLocalWriteOutboxIfRemote(directory, before, after).length, 0);
    writeLocalCloudSyncConfig(directory, CONFIG);
    const deleted = recordLocalWriteOutboxIfRemote(directory, before, after);
    assert.equal(deleted[0]?.operation, "void");
    assert.equal(deleted[0]?.payload.id, "item-1");
    assert.equal(deleted[0]?.payload.deleted, true);
  });
});

test("liquor purchase tombstones retain their business date for the Cloud closed-day guard", () => {
  withDirectory(directory => {
    const before = state({
      liquorShop: { purchases: [{ id: "purchase-1", purchaseDate: "2026-12-20", totalAmount: 500 }] } as never
    });
    const after = state({ liquorShop: { purchases: [] } as never });
    const deleted = recordLocalWriteOutboxIfRemote(directory, before, after);
    assert.equal(deleted[0]?.entityType, "liquor_purchase");
    assert.equal(deleted[0]?.operation, "void");
    assert.equal(deleted[0]?.payload.businessDate, "2026-12-20");
    assert.equal(deleted[0]?.payload.deleted, true);
  });
});

test("rejects malformed duplicate IDs instead of creating ambiguous entity mutations", () => {
  withDirectory(directory => {
    const before = state();
    const after = state({
      items: [{ id: "duplicate", name: "One" } as never, { id: "duplicate", name: "Two" } as never]
    });
    assert.throws(() => recordLocalWriteOutboxIfRemote(directory, before, after), /duplicate ID/);
    assert.equal(readLocalOutbox(directory).length, 0);
  });
});
