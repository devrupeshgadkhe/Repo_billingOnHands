import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  resolveBootstrapSyncCursor,
  validateCloudSyncPullBatch,
  readLocalSyncInbox,
  readLocalOutbox,
  writeLocalOutbox,
  stageCloudSyncPullBatch
} from "./localSyncReadiness.ts";

test("uses the nested bootstrap sequence as the initial pull cursor", () => {
  assert.equal(resolveBootstrapSyncCursor(0, { bootstrap: { syncSeq: 42 } }), 42);
});

test("does not use a top-level sequence or push acknowledgement as a pull cursor", () => {
  assert.equal(resolveBootstrapSyncCursor(7, { syncSeq: 99 } as never), 7);
  assert.equal(resolveBootstrapSyncCursor(7, {}), 7);
  assert.equal(resolveBootstrapSyncCursor(7, null), 7);
});

test("never moves the pull cursor backwards", () => {
  assert.equal(resolveBootstrapSyncCursor(50, { bootstrap: { syncSeq: 42 } }), 50);
});

test("ignores invalid, negative, fractional, and unsafe bootstrap sequences", () => {
  for (const syncSeq of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "42", null]) {
    assert.equal(resolveBootstrapSyncCursor(9, { bootstrap: { syncSeq } }), 9);
  }
});

test("normalizes an invalid local cursor to zero", () => {
  assert.equal(resolveBootstrapSyncCursor(-3, { bootstrap: { syncSeq: 0 } }), 0);
  assert.equal(resolveBootstrapSyncCursor(Number.POSITIVE_INFINITY, undefined), 0);
});


const validChange = (syncSeq: number, overrides: Record<string, unknown> = {}) => ({
  syncSeq,
  mutationId: `mutation-${syncSeq}`,
  deviceId: "DEV-DEVICE1",
  entityType: "item",
  entityId: `item-${syncSeq}`,
  operation: "upsert",
  version: 1,
  payload: { id: `item-${syncSeq}`, name: "Test item" },
  occurredAt: "2026-12-20T12:00:00.000Z",
  ...overrides
});

test("accepts a complete ordered pull page and advances only to its last change", () => {
  const result = validateCloudSyncPullBatch(10, {
    afterSeq: 10,
    latestSeq: 12,
    hasMore: true,
    changes: [validChange(11), validChange(12)]
  });
  assert.equal(result.valid, true);
  assert.equal(result.nextSeq, 12);
  assert.equal(result.hasMore, true);
  assert.equal(result.changes.length, 2);
  assert.equal(result.errorCode, null);
});

test("keeps the cursor unchanged when the pull page contains an invalid row", () => {
  const result = validateCloudSyncPullBatch(10, {
    afterSeq: 10,
    latestSeq: 12,
    hasMore: false,
    changes: [validChange(11), validChange(12, { payload: null })]
  });
  assert.equal(result.valid, false);
  assert.equal(result.nextSeq, 10);
  assert.deepEqual(result.changes, []);
  assert.equal(result.errorCode, "INVALID_PULL_CHANGE");
});

test("rejects duplicate, descending, fractional, and unsafe sequence numbers", () => {
  for (const seqs of [[11, 11], [12, 11], [11, 11.5], [11, Number.MAX_SAFE_INTEGER + 1]]) {
    const changes = seqs.map((seq, index) => validChange(seq, { entityId: `row-${index}` }));
    const result = validateCloudSyncPullBatch(10, {
      afterSeq: 10,
      latestSeq: seqs[seqs.length - 1],
      hasMore: false,
      changes
    });
    assert.equal(result.valid, false);
    assert.equal(result.nextSeq, 10);
    assert.equal(result.errorCode, "INVALID_PULL_CHANGE");
  }
});

test("rejects response cursor mismatch and does not trust latestSeq to skip unseen rows", () => {
  const wrongStart = validateCloudSyncPullBatch(10, {
    afterSeq: 9,
    latestSeq: 11,
    hasMore: false,
    changes: [validChange(11)]
  });
  assert.equal(wrongStart.valid, false);
  assert.equal(wrongStart.nextSeq, 10);

  const skipped = validateCloudSyncPullBatch(10, {
    afterSeq: 10,
    latestSeq: 99,
    hasMore: false,
    changes: [validChange(11)]
  });
  assert.equal(skipped.valid, false);
  assert.equal(skipped.nextSeq, 10);
  assert.equal(skipped.errorCode, "INVALID_PULL_CURSOR");
});

test("accepts an empty page only when it leaves the cursor unchanged", () => {
  const empty = validateCloudSyncPullBatch(15, {
    afterSeq: 15,
    latestSeq: 15,
    hasMore: false,
    changes: []
  });
  assert.equal(empty.valid, true);
  assert.equal(empty.nextSeq, 15);

  const invalidEmpty = validateCloudSyncPullBatch(15, {
    afterSeq: 15,
    latestSeq: 16,
    hasMore: true,
    changes: []
  });
  assert.equal(invalidEmpty.valid, false);
  assert.equal(invalidEmpty.nextSeq, 15);
});

test("rejects unsupported operations and oversized pull pages", () => {
  const unsupported = validateCloudSyncPullBatch(0, {
    afterSeq: 0,
    latestSeq: 1,
    hasMore: false,
    changes: [validChange(1, { operation: "delete_everything" })]
  });
  assert.equal(unsupported.valid, false);

  const oversized = validateCloudSyncPullBatch(0, {
    afterSeq: 0,
    latestSeq: 2,
    hasMore: false,
    changes: [validChange(1), validChange(2)]
  }, 1);
  assert.equal(oversized.valid, false);
  assert.equal(oversized.errorCode, "PULL_BATCH_TOO_LARGE");
});


function withInboxDir(run: (directory: string) => void): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-sync-inbox-"));
  try {
    run(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("stages remote pull changes durably and deduplicates repeated sequence pages", () => {
  withInboxDir(directory => {
    const first = validChange(11) as Parameters<typeof stageCloudSyncPullBatch>[1][number];
    assert.equal(stageCloudSyncPullBatch(directory, [first], "2026-12-24T10:00:00.000Z"), 1);
    assert.equal(stageCloudSyncPullBatch(directory, [first], "2026-12-24T10:01:00.000Z"), 0);
    const inbox = readLocalSyncInbox(directory);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0]?.syncSeq, 11);
    assert.equal(inbox[0]?.status, "pending");
    assert.equal(inbox[0]?.receivedAt, "2026-12-24T10:00:00.000Z");
  });
});

test("refuses to overwrite an already staged sequence with different cloud content", () => {
  withInboxDir(directory => {
    stageCloudSyncPullBatch(directory, [validChange(12) as Parameters<typeof stageCloudSyncPullBatch>[1][number]]);
    assert.throws(
      () => stageCloudSyncPullBatch(directory, [validChange(12, { payload: { id: "tampered" } }) as Parameters<typeof stageCloudSyncPullBatch>[1][number]]),
      /changed content/
    );
    assert.equal(readLocalSyncInbox(directory).length, 1);
  });
});

test("fails closed when the local sync inbox is corrupt", () => {
  withInboxDir(directory => {
    fs.writeFileSync(path.join(directory, "sync-inbox.json"), "{broken", "utf8");
    assert.throws(() => readLocalSyncInbox(directory), /corrupt/);
  });
});

test("rejects remote pull changes with invalid identifiers or timestamps", () => {
  for (const overrides of [
    { entityId: "bad\u0000id" },
    { entityType: "UpperCase" },
    { occurredAt: "not-a-date" }
  ]) {
    const result = validateCloudSyncPullBatch(0, {
      afterSeq: 0,
      latestSeq: 1,
      hasMore: false,
      changes: [validChange(1, overrides)]
    });
    assert.equal(result.valid, false);
    assert.equal(result.nextSeq, 0);
  }
});

test("rejects pull pages whose serialized payload exceeds the 20 MB safety bound", () => {
  const result = validateCloudSyncPullBatch(0, {
    afterSeq: 0,
    latestSeq: 1,
    hasMore: false,
    changes: [validChange(1, { payload: { blob: "x".repeat(20 * 1024 * 1024) } })]
  });
  assert.equal(result.valid, false);
  assert.equal(result.errorCode, "PULL_BATCH_TOO_LARGE");
});


const validOutboxEntry = () => ({
  mutationId: "mutation-outbox-test-0001",
  clientId: "BOH-TESTCLIENT01",
  deviceId: "DEV-DEVICE1",
  entityType: "store_state_delta",
  entityId: "shop-1",
  operation: "upsert" as const,
  baseVersion: null,
  payload: { businessName: "Test shop" },
  payloadHash: "a".repeat(64),
  clientTimestamp: "2026-12-24T10:00:00.000Z",
  status: "pending" as const,
  syncSeq: null,
  errorCode: null
});

test("reads and atomically writes a valid local sync outbox", () => {
  withInboxDir(directory => {
    const entry = validOutboxEntry();
    writeLocalOutbox(directory, [entry]);
    assert.deepEqual(readLocalOutbox(directory), [entry]);
  });
});

test("fails closed when the local sync outbox JSON is corrupt", () => {
  withInboxDir(directory => {
    fs.writeFileSync(path.join(directory, "sync-outbox.json"), "{broken", "utf8");
    assert.throws(() => readLocalOutbox(directory), /corrupt/);
  });
});

test("fails closed when the local sync outbox has a non-array structure", () => {
  withInboxDir(directory => {
    fs.writeFileSync(path.join(directory, "sync-outbox.json"), JSON.stringify({ pending: [] }), "utf8");
    assert.throws(() => readLocalOutbox(directory), /invalid structure/);
  });
});

test("fails closed when an outbox entry has an unknown status or invalid identity", () => {
  withInboxDir(directory => {
    fs.writeFileSync(path.join(directory, "sync-outbox.json"), JSON.stringify([
      { ...validOutboxEntry(), status: "mystery" }
    ]), "utf8");
    assert.throws(() => readLocalOutbox(directory), /invalid entry/);
    fs.writeFileSync(path.join(directory, "sync-outbox.json"), JSON.stringify([
      { ...validOutboxEntry(), deviceId: "bad device id" }
    ]), "utf8");
    assert.throws(() => readLocalOutbox(directory), /invalid entry/);
  });
});


test("rejects a symlink in place of the local sync outbox file", () => {
  withInboxDir(directory => {
    const target = path.join(directory, "outbox-target.json");
    fs.writeFileSync(target, "[]", "utf8");
    fs.symlinkSync(target, path.join(directory, "sync-outbox.json"));
    assert.throws(() => readLocalOutbox(directory), /cannot be read/);
  });
});


test("rejects a symlink in place of the local sync inbox file", () => {
  withInboxDir(directory => {
    const target = path.join(directory, "inbox-target.json");
    fs.writeFileSync(target, "[]", "utf8");
    fs.symlinkSync(target, path.join(directory, "sync-inbox.json"));
    assert.throws(() => readLocalSyncInbox(directory), /not a regular file/);
  });
});

test("rejects an oversized local sync inbox before reading or parsing it", () => {
  withInboxDir(directory => {
    const inboxPath = path.join(directory, "sync-inbox.json");
    fs.writeFileSync(inboxPath, "", "utf8");
    fs.truncateSync(inboxPath, 50 * 1024 * 1024 + 1);
    assert.throws(() => readLocalSyncInbox(directory), /safety limit/);
  });
});
