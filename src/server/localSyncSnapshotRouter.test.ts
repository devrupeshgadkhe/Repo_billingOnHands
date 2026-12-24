import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import express from "express";
import test from "node:test";
import type { AddressInfo } from "node:net";
import type { DatabaseState } from "../types.js";
import { computeSnapshotEntityCounts, sha256Hex } from "./cloud/syncService.ts";
import {
  createLocalSyncReadinessRouter,
  readLocalCloudSyncConfig,
  validateCloudSnapshotEnvelope,
  writeLocalCloudSyncConfig
} from "./localSyncReadiness.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TENANT_ID = "10000000-0000-0000-0000-000000000001";
const SHOP_ID = "20000000-0000-0000-0000-000000000001";
const MIGRATION_ID = "30000000-0000-0000-0000-000000000001";

const emptyState = (): DatabaseState => ({
  business: { name: "Secondary Device", businessType: "grocery" },
  items: [], parties: [], invoices: [], transactions: []
} as unknown as DatabaseState);

function createEnvelope(snapshot: Record<string, unknown>) {
  return {
    snapshot,
    migrationRunId: MIGRATION_ID,
    sourceChecksum: sha256Hex(snapshot),
    entityCounts: computeSnapshotEntityCounts(snapshot),
    syncSeq: 42
  };
}

async function withRouter(
  run: (baseUrl: string, directory: string, state: DatabaseState) => Promise<void>,
  options: { fetchImpl?: typeof fetch; authorize?: boolean } = {}
) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-cloud-snapshot-"));
  let state = emptyState();
  writeLocalCloudSyncConfig(directory, {
    clientId: "BOH-TESTCLIENT01",
    deviceId: "DEV-SECONDARY-1",
    deviceName: "Secondary Device",
    planTier: "remote",
    cloudSyncEnabled: true,
    subscriptionStatus: "active",
    migrationStatus: "not_started",
    cloudApiBaseUrl: "https://cloud.example.test",
    tenantId: TENANT_ID,
    shopId: SHOP_ID,
    lastSyncedSeq: 0,
    lastBootstrapAt: null,
    lastBootstrapChecksum: null,
    updatedAt: new Date().toISOString()
  });
  const app = express();
  app.use(express.json({ limit: "50mb" }));
  app.use("/api/cloud-sync", createLocalSyncReadinessRouter(
    () => state,
    () => directory,
    {
      requireAdministration: (_req, res, next) => options.authorize === false
        ? res.status(403).json({ error: "Owner/admin access is required." })
        : next(),
      fetchImpl: options.fetchImpl
    }
  ));
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
    server.listen(0, "127.0.0.1");
  });
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}/api/cloud-sync`, directory, state);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("validates snapshot checksum, entity counts, migration reference and sequence", () => {
  const snapshot = { business: { name: "Remote" }, items: [{ id: "i1" }], parties: [], invoices: [] };
  const valid = createEnvelope(snapshot);
  assert.deepEqual(validateCloudSnapshotEnvelope(valid), valid);
  assert.throws(() => validateCloudSnapshotEnvelope({ ...valid, sourceChecksum: "f".repeat(64) }), /checksum/);
  assert.throws(() => validateCloudSnapshotEnvelope({ ...valid, entityCounts: { ...valid.entityCounts, items: 2 } }), /counts/);
  assert.throws(() => validateCloudSnapshotEnvelope({ ...valid, migrationRunId: "not-a-uuid" }), /migration reference/);
  assert.throws(() => validateCloudSnapshotEnvelope({ ...valid, syncSeq: 0 }), /cursor/);
});

test("previews an authenticated cloud snapshot without changing local database or sync cursor", async () => {
  const snapshot = { business: { name: "Remote Shop", businessType: "grocery" }, items: [{ id: "i1" }], parties: [], invoices: [] };
  const envelope = createEnvelope(snapshot);
  const calls: Array<{ url: string; method: string; headers: Headers }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const method = init?.method || "GET";
    calls.push({ url, method, headers });
    if (url.endsWith("/api/auth/csrf")) return new Response(JSON.stringify({ csrfToken: "csrf-1" }), { status: 200 });
    if (url.endsWith("/api/auth/login")) return new Response(JSON.stringify({ csrfToken: "csrf-2" }), { status: 200 });
    if (url.includes("/sync/snapshot?")) return new Response(JSON.stringify(envelope), { status: 200 });
    return new Response(JSON.stringify({ error: "Unexpected cloud request." }), { status: 500 });
  };
  await withRouter(async (baseUrl, directory, state) => {
    const response = await fetch(`${baseUrl}/snapshot-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@example.test", password: "test-password" })
    });
    assert.equal(response.status, 200);
    const body = await response.json() as ReturnType<typeof createEnvelope>;
    assert.deepEqual(body, envelope);
    assert.equal(calls.length, 3);
    assert.ok(calls[2]?.url.includes(`/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/snapshot?deviceId=DEV-SECONDARY-1`));
    assert.equal(readLocalCloudSyncConfig(directory).lastBootstrapAt, null);
    assert.deepEqual(state.items, []);
  }, { fetchImpl });
});

test("refuses snapshot preview for a non-empty local device before contacting Cloud", async () => {
  let called = false;
  const fetchImpl: typeof fetch = async () => {
    called = true;
    return new Response("{}", { status: 200 });
  };
  await withRouter(async (baseUrl, _directory, state) => {
    state.items = [{ id: "local-item" }] as never;
    const response = await fetch(`${baseUrl}/snapshot-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@example.test", password: "test-password" })
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "LOCAL_DATA_PRESENT");
    assert.equal(called, false);
  }, { fetchImpl });
});

test("requires local Owner/Admin authorization for snapshot preview", async () => {
  await withRouter(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/snapshot-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@example.test", password: "test-password" })
    });
    assert.equal(response.status, 403);
  }, { authorize: false });
});

test("commits restored cursor only after a fresh authenticated preview and matching local entity counts", async () => {
  const snapshot = { business: { name: "Remote Shop" }, items: [{ id: "i1" }], parties: [], invoices: [] };
  const envelope = createEnvelope(snapshot);
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/auth/csrf")) return new Response(JSON.stringify({ csrfToken: "csrf-1" }), { status: 200 });
    if (url.endsWith("/api/auth/login")) return new Response(JSON.stringify({ csrfToken: "csrf-2" }), { status: 200 });
    if (url.includes("/sync/snapshot?")) return new Response(JSON.stringify(envelope), { status: 200 });
    return new Response(JSON.stringify({ error: "Unexpected cloud request." }), { status: 500 });
  };
  await withRouter(async (baseUrl, directory, state) => {
    const preview = await fetch(`${baseUrl}/snapshot-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@example.test", password: "test-password" })
    });
    assert.equal(preview.status, 200);

    const mismatch = await fetch(`${baseUrl}/snapshot-restore-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceChecksum: envelope.sourceChecksum, entityCounts: envelope.entityCounts, syncSeq: envelope.syncSeq })
    });
    assert.equal(mismatch.status, 409);
    assert.equal(readLocalCloudSyncConfig(directory).lastBootstrapAt, null);

    state.items = snapshot.items as never;
    const success = await fetch(`${baseUrl}/snapshot-restore-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceChecksum: envelope.sourceChecksum, entityCounts: envelope.entityCounts, syncSeq: envelope.syncSeq })
    });
    assert.equal(success.status, 200);
    const config = readLocalCloudSyncConfig(directory);
    assert.equal(config.lastSyncedSeq, 42);
    assert.equal(config.lastBootstrapChecksum, envelope.sourceChecksum);
    assert.ok(config.lastBootstrapAt);
  }, { fetchImpl });
});

test("cannot advance the cloud cursor without a fresh authenticated snapshot preview", async () => {
  const snapshot = { business: { name: "Remote Shop" }, items: [], parties: [], invoices: [] };
  const envelope = createEnvelope(snapshot);
  await withRouter(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/snapshot-restore-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceChecksum: envelope.sourceChecksum, entityCounts: envelope.entityCounts, syncSeq: envelope.syncSeq })
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "SNAPSHOT_PREVIEW_REQUIRED");
  });
});


test("blocks snapshot restore preview when the local outbox is corrupt", async () => {
  let cloudCalled = false;
  const fetchImpl: typeof fetch = async () => {
    cloudCalled = true;
    return new Response("{}", { status: 200 });
  };
  await withRouter(async (baseUrl, directory) => {
    fs.writeFileSync(path.join(directory, "sync-outbox.json"), "{broken", "utf8");
    const response = await fetch(`${baseUrl}/snapshot-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@example.test", password: "test-password" })
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json() as Record<string, unknown>).code, "LOCAL_OUTBOX_CORRUPT");
    assert.equal(cloudCalled, false);
  }, { fetchImpl });
});

test("reports corrupt local outbox as unavailable sync status instead of an empty queue", async () => {
  await withRouter(async (baseUrl, directory) => {
    fs.writeFileSync(path.join(directory, "sync-outbox.json"), "{broken", "utf8");
    const response = await fetch(`${baseUrl}/status`);
    assert.equal(response.status, 503);
    assert.equal((await response.json() as Record<string, unknown>).code, "SYNC_OUTBOX_CORRUPT");
  });
});
