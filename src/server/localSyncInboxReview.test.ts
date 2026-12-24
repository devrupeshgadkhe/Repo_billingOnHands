import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLocalSyncReadinessRouter, writeLocalSyncInbox, type LocalSyncInboxEntry } from "./localSyncReadiness.ts";
import { buildLocalSyncInboxReviewPage } from "./localSyncInboxReview.ts";

function entry(syncSeq: number, entityType = "item"): LocalSyncInboxEntry {
  return {
    syncSeq,
    mutationId: `mutation-${syncSeq}`,
    deviceId: "DEV-REMOTE1",
    entityType,
    entityId: `entity-${syncSeq}`,
    operation: "upsert",
    version: 3,
    payload: { id: `entity-${syncSeq}`, customerName: "PRIVATE CUSTOMER", amount: 1234 },
    occurredAt: "2026-12-24T10:00:00.000Z",
    payloadHash: "a".repeat(64),
    receivedAt: "2026-12-24T10:01:00.000Z",
    status: "pending"
  };
}

function withInboxDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-inbox-review-"));
  return run(directory).finally(() => fs.rmSync(directory, { recursive: true, force: true }));
}

async function withReviewServer(
  directory: string,
  allowAdministration: boolean,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use("/api/cloud-sync", createLocalSyncReadinessRouter(
    () => ({} as never),
    () => directory,
    {
      requireAdministration: (_req, res, next) => {
        if (!allowAdministration) {
          res.status(403).json({ error: "Owner/admin access is required." });
          return;
        }
        next();
      }
    }
  ));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port.");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("review page is metadata-only, classifies supported entities, and leaves source entries unchanged", () => {
  const entries = [entry(2), entry(3, "liquor_purchase"), entry(4, "future_entity")];
  const before = structuredClone(entries);
  const page = buildLocalSyncInboxReviewPage(entries, 0, 2);
  assert.deepEqual(entries, before);
  assert.equal(page.items.length, 2);
  assert.equal(page.items[0]?.reviewCategory, "versioned_master");
  assert.equal(page.items[1]?.reviewCategory, "closed_day_guarded");
  assert.equal(page.items[0]?.reviewOnly, true);
  assert.equal(page.items[0]?.applyAllowed, false);
  assert.equal(page.items[0]?.payloadFieldCount, 3);
  assert.equal("payload" in page.items[0]!, false);
  assert.equal("payloadHash" in page.items[0]!, false);
  assert.equal(page.page.nextAfterSeq, 3);
  assert.equal(page.page.hasMore, true);
  assert.deepEqual(page.summary, { pendingCount: 3, totalCount: 3 });
});

test("unknown entity types remain unclassified and are never marked applicable", () => {
  const page = buildLocalSyncInboxReviewPage([entry(7, "unregistered_entity")]);
  assert.equal(page.items[0]?.reviewCategory, "unclassified");
  assert.equal(page.items[0]?.applyAllowed, false);
});

test("review pagination rejects unsafe cursors, invalid limits and duplicate sequences", () => {
  assert.throws(() => buildLocalSyncInboxReviewPage([], -1), /afterSeq/);
  assert.throws(() => buildLocalSyncInboxReviewPage([], 0, 101), /limit/);
  assert.throws(() => buildLocalSyncInboxReviewPage([entry(2), entry(2)]), /duplicate/);
});

test("Owner/Admin middleware protects inbox review and does not expose staged payloads", async () => {
  await withInboxDirectory(async directory => {
    writeLocalSyncInbox(directory, [entry(1)]);
    await withReviewServer(directory, false, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/cloud-sync/inbox-review`);
      assert.equal(response.status, 403);
    });
    await withReviewServer(directory, true, async baseUrl => {
      const before = fs.readFileSync(path.join(directory, "sync-inbox.json"), "utf8");
      const response = await fetch(`${baseUrl}/api/cloud-sync/inbox-review?limit=1`);
      assert.equal(response.status, 200);
      const body = await response.json() as { items: Array<Record<string, unknown>>; page: { hasMore: boolean } };
      assert.equal(body.items.length, 1);
      assert.equal(body.page.hasMore, false);
      assert.equal("payload" in body.items[0]!, false);
      assert.equal(JSON.stringify(body).includes("PRIVATE CUSTOMER"), false);
      assert.equal(fs.readFileSync(path.join(directory, "sync-inbox.json"), "utf8"), before);
    });
  });
});

test("inbox review rejects invalid query parameters", async () => {
  await withInboxDirectory(async directory => {
    await withReviewServer(directory, true, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/cloud-sync/inbox-review?afterSeq=-1&limit=1000`);
      assert.equal(response.status, 400);
    });
  });
});
