import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import { createSyncRouter } from "./syncRoutes.ts";
import { CloudAuthorizationError, CloudSubscriptionError, type CloudPgClient, type CloudPgPool, type CloudQueryResult } from "./tenantTransaction.ts";
import { computeSnapshotEntityCounts, registerDeviceInTransaction, sha256Hex } from "./syncService.ts";
import { provisionRemoteSubscriber, updateRemoteSubscriptionState } from "./provisioningService.ts";

const USER_ID = "a0000000-0000-0000-0000-000000000001";
const TENANT_ID = "10000000-0000-0000-0000-000000000001";
const SHOP_ID = "20000000-0000-0000-0000-000000000001";
const CLIENT_ID = "BOH-TESTCLIENT01";
const SESSION_TOKEN = "a".repeat(43);
const CSRF_TOKEN = "b".repeat(43);

interface MockDbState {
  clientId: string;
  planTier: "local" | "remote" | "remote_enterprise";
  cloudSyncEnabled: boolean;
  subscriptionStatus: "inactive" | "active" | "grace" | "suspended" | "cancelled";
  maxDevices: number;
  closedDates: Set<string>;
  devices: Map<string, { id: string; deviceId: string; status: string; lastPulledSeq: number }>;
  idempotency: Map<string, { requestHash: string; responseStatus: number | null; responseBody: Record<string, unknown> | null }>;
  inbox: Map<string, { payloadHash: string; status: string; syncSeq: number | null; errorCode: string | null }>;
  changeLog: Array<{ syncSeq: number; mutationId: string | null; deviceId: string | null; entityType: string; entityId: string; operation: string; version: number; payload: Record<string, unknown>; occurredAt: string }>;
  nextSeq: number;
  migrationRuns: Array<{ id: string; status: string }>;
  legacyMappings: Map<string, string>;
  snapshots: Array<Record<string, unknown>>;
  auditLogs: Array<Record<string, unknown>>;
}

function createInitialState(): MockDbState {
  return {
    clientId: CLIENT_ID,
    planTier: "local",
    cloudSyncEnabled: false,
    subscriptionStatus: "inactive",
    maxDevices: 2,
    closedDates: new Set(["2026-12-01"]),
    devices: new Map(),
    idempotency: new Map(),
    inbox: new Map(),
    changeLog: [],
    nextSeq: 1,
    migrationRuns: [],
    legacyMappings: new Map(),
    snapshots: [],
    auditLogs: []
  };
}

class MockSyncPool implements CloudPgPool {
  constructor(public readonly state: MockDbState) {}

  async connect(): Promise<CloudPgClient> {
    const state = this.state;
    return {
      async query<Row = unknown>(sql: string, values: readonly unknown[] = []): Promise<CloudQueryResult<Row>> {
        const q = sql.trim();
        if (q.startsWith("SELECT pg_advisory_xact_lock(")) {
          return { rows: [{ pg_advisory_xact_lock: null } as unknown as Row], rowCount: 1 };
        }

        if (q === "BEGIN" || q === "COMMIT" || q === "ROLLBACK") {
          return { rows: [], rowCount: 0 };
        }
        if (q.startsWith("SELECT set_config(")) {
          return { rows: [], rowCount: 1 };
        }
        if (q.includes("app_private.resolve_auth_session")) {
          const expectedHash = createHash("sha256").update(SESSION_TOKEN).digest();
          const supplied = values[0] as Buffer | undefined;
          if (supplied && Buffer.compare(supplied, expectedHash) === 0) {
            return {
              rows: [{
                session_id: "30000000-0000-0000-0000-000000000001",
                user_id: USER_ID,
                absolute_expires_at: new Date(Date.now() + 3600_000).toISOString()
              } as unknown as Row],
              rowCount: 1
            };
          }
          return { rows: [], rowCount: 0 };
        }
        if (q.includes("app_private.has_active_tenant_membership")) {
          return { rows: [{ allowed: values[0] === TENANT_ID } as unknown as Row], rowCount: 1 };
        }
        if (q.includes("app_private.has_active_shop_membership")) {
          return { rows: [{ allowed: values[0] === TENANT_ID && values[1] === SHOP_ID } as unknown as Row], rowCount: 1 };
        }
        if (q.includes("FROM public.shop_memberships")) {
          return { rows: [{ role: "shop_owner", permissions: {} } as unknown as Row], rowCount: 1 };
        }
        if (q.includes("app_private.has_active_remote_subscription")) {
          const active =
            values[0] === TENANT_ID &&
            state.cloudSyncEnabled &&
            ["remote", "remote_enterprise"].includes(state.planTier) &&
            ["active", "grace"].includes(state.subscriptionStatus);
          return { rows: [{ allowed: active } as unknown as Row], rowCount: 1 };
        }
        if (q.includes("FROM public.tenants t LEFT JOIN public.tenant_subscriptions s") && q.includes("s.migration_status")) {
          return {
            rows: [{
              client_id: state.clientId,
              plan_tier: state.planTier,
              cloud_sync_enabled: state.cloudSyncEnabled,
              subscription_status: state.subscriptionStatus,
              migration_status: state.snapshots.length > 0 ? "completed" : "not_started",
              expires_at: null,
              initial_migrated_at: state.snapshots.length > 0 ? new Date().toISOString() : null
            } as unknown as Row],
            rowCount: 1
          };
        }
        if (q.includes("FROM public.sync_shop_watermarks")) {
          return {
            rows: [{
              next_seq: state.nextSeq,
              last_bootstrap_at: state.snapshots.length > 0 ? new Date().toISOString() : null
            } as unknown as Row],
            rowCount: 1
          };
        }
        if (q.includes("FROM public.tenants t LEFT JOIN public.tenant_subscriptions s") && q.includes("max_devices")) {
          return { rows: [{ client_id: state.clientId, max_devices: state.maxDevices } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("SELECT client_id FROM public.tenants")) {
          return { rows: [{ client_id: state.clientId } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("SELECT id, status FROM public.client_sync_devices")) {
          const dev = state.devices.get(String(values[2]));
          return { rows: dev ? [{ id: dev.id, status: dev.status } as unknown as Row] : [], rowCount: dev ? 1 : 0 };
        }
        if (q.startsWith("SELECT status FROM public.client_sync_devices")) {
          const dev = state.devices.get(String(values[2]));
          return { rows: dev ? [{ status: dev.status } as unknown as Row] : [], rowCount: dev ? 1 : 0 };
        }
        if (q.includes("COUNT(*) AS cnt FROM public.client_sync_devices")) {
          const active = [...state.devices.values()].filter(d => d.status === "active").length;
          return { rows: [{ cnt: active } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.client_sync_devices")) {
          const deviceId = String(values[3]);
          const existing = state.devices.get(deviceId);
          if (!existing) {
            state.devices.set(deviceId, {
              id: "40000000-0000-0000-0000-" + String(state.devices.size + 1).padStart(12, "0"),
              deviceId,
              status: "active",
              lastPulledSeq: 0
            });
          }
          const rec = state.devices.get(deviceId)!;
          return {
            rows: [{ id: rec.id, device_id: rec.deviceId, last_pulled_seq: rec.lastPulledSeq, status: rec.status } as unknown as Row],
            rowCount: 1
          };
        }
        if (q.startsWith("DELETE FROM public.idempotency_keys")) {
          if (!q.includes("expires_at <= clock_timestamp()")) {
            state.idempotency.delete(String(values[2]));
          }
          return { rows: [], rowCount: 0 };
        }
        if (q.startsWith("INSERT INTO public.idempotency_keys")) {
          const key = String(values[2]);
          if (state.idempotency.has(key)) return { rows: [], rowCount: 0 };
          state.idempotency.set(key, { requestHash: String(values[3]), responseStatus: null, responseBody: null });
          return { rows: [{ id: "idem-1" } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("SELECT request_hash, response_status, response_body FROM public.idempotency_keys")) {
          const rec = state.idempotency.get(String(values[2]));
          return {
            rows: rec ? [{ request_hash: rec.requestHash, response_status: rec.responseStatus, response_body: rec.responseBody } as unknown as Row] : [],
            rowCount: rec ? 1 : 0
          };
        }
        if (q.startsWith("UPDATE public.idempotency_keys")) {
          const key = String(values[2]);
          const rec = state.idempotency.get(key);
          if (rec) {
            rec.responseStatus = 201;
            rec.responseBody = JSON.parse(String(values[3]));
          }
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.migration_runs")) {
          const id = "50000000-0000-0000-0000-000000000001";
          state.migrationRuns.push({ id, status: "running" });
          return { rows: [{ id } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("UPDATE public.migration_runs")) {
          const run = state.migrationRuns.find(r => r.id === values[0]);
          if (run) run.status = "completed";
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.migration_record_mappings")) {
          state.legacyMappings.set(`${values[2]}:${values[3]}`, String(values[5]));
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.sync_shop_watermarks")) {
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("UPDATE public.sync_shop_watermarks SET next_seq")) {
          const allocated = state.nextSeq;
          state.nextSeq += 1;
          return { rows: [{ next_seq: allocated } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("UPDATE public.sync_shop_watermarks SET bootstrap_run_id")) {
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.sync_change_log")) {
          if (values.length === 7) {
            state.changeLog.push({
              syncSeq: Number(values[2]),
              mutationId: String(values[3]),
              deviceId: String(values[4]),
              entityType: "shop_bootstrap",
              entityId: String(values[5]),
              operation: "bootstrap",
              version: 1,
              payload: JSON.parse(String(values[6])),
              occurredAt: new Date().toISOString()
            });
          } else {
            state.changeLog.push({
              syncSeq: Number(values[2]),
              mutationId: String(values[3]),
              deviceId: String(values[4]),
              entityType: String(values[5]),
              entityId: String(values[6]),
              operation: String(values[7]),
              version: Number(values[8]),
              payload: JSON.parse(String(values[9])),
              occurredAt: new Date().toISOString()
            });
          }
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("SELECT migration_run_id FROM public.shop_sync_snapshots")) {
          const existing = state.snapshots[0];
          return {
            rows: existing ? [{ migration_run_id: "50000000-0000-0000-0000-000000000001" } as unknown as Row] : [],
            rowCount: existing ? 1 : 0
          };
        }
        if (q.startsWith("INSERT INTO public.shop_sync_snapshots")) {
          state.snapshots.push({ clientId: values[3], syncSeq: values[9] });
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.audit_logs")) {
          state.auditLogs.push({ action: values[3] });
          return { rows: [], rowCount: 1 };
        }
        if (q.includes("FROM public.sync_inbox i LEFT JOIN public.sync_change_log c")) {
          const hit = state.inbox.get(String(values[2]));
          const serverVersion = hit?.syncSeq === null || hit?.syncSeq === undefined
            ? null
            : state.changeLog.find(change => change.syncSeq === hit.syncSeq)?.version ?? null;
          return {
            rows: hit ? [{
              payload_hash: hit.payloadHash, status: hit.status, sync_seq: hit.syncSeq,
              error_code: hit.errorCode, server_version: serverVersion
            } as unknown as Row] : [],
            rowCount: hit ? 1 : 0
          };
        }
        if (q.includes("FROM public.liquor_daily_closings")) {
          const isClosed = state.closedDates.has(String(values[2]));
          return { rows: isClosed ? [{ id: "close-1" } as unknown as Row] : [], rowCount: isClosed ? 1 : 0 };
        }
        if (q.includes("COALESCE(MAX(version), 0) AS version FROM public.sync_change_log")) {
          const maxV = state.changeLog
            .filter(c => c.entityType === values[2] && c.entityId === values[3])
            .reduce((max, c) => Math.max(max, c.version), 0);
          return { rows: [{ version: maxV } as unknown as Row], rowCount: 1 };
        }
        if (q.startsWith("INSERT INTO public.sync_inbox")) {
          const mutationId = String(values[4]);
          if (q.includes("'rejected', 'DAY_CLOSED'")) {
            state.inbox.set(mutationId, { payloadHash: String(values[9]), status: "rejected", syncSeq: null, errorCode: "DAY_CLOSED" });
          } else if (q.includes("'conflict', 'VERSION_CONFLICT'")) {
            state.inbox.set(mutationId, { payloadHash: String(values[9]), status: "conflict", syncSeq: null, errorCode: "VERSION_CONFLICT" });
          } else {
            state.inbox.set(mutationId, { payloadHash: String(values[9]), status: "applied", syncSeq: Number(values[10]), errorCode: null });
          }
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("UPDATE public.client_sync_devices SET last_pushed_at")) {
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("UPDATE public.client_sync_devices SET last_pulled_seq")) {
          const dev = state.devices.get(String(values[2]));
          if (dev) dev.lastPulledSeq = Math.max(dev.lastPulledSeq, Number(values[3]));
          return { rows: [], rowCount: 1 };
        }
        if (q.startsWith("SELECT sync_seq, mutation_id, device_id")) {
          const afterSeq = Number(values[2]);
          const limit = Number(values[3]);
          const excludeSelf = Boolean(values[4]);
          const selfDeviceId = String(values[5] || "");
          const matching = state.changeLog
            .filter(c => c.syncSeq > afterSeq && (!excludeSelf || c.deviceId !== selfDeviceId))
            .slice(0, limit)
            .map(c => ({
              sync_seq: c.syncSeq,
              mutation_id: c.mutationId,
              device_id: c.deviceId,
              entity_type: c.entityType,
              entity_id: c.entityId,
              operation: c.operation,
              version: c.version,
              payload: c.payload,
              occurred_at: c.occurredAt
            }));
          return { rows: matching as unknown as Row[], rowCount: matching.length };
        }
        throw new Error(`Unhandled mock SQL: ${q}`);
      },
      release() {}
    };
  }
}

async function withTestSyncServer(state: MockDbState, run: (baseUrl: string) => Promise<void>) {
  const pool = new MockSyncPool(state);
  const app = express();
  app.use(express.json());
  app.use("/api/v2", createSyncRouter(pool));
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof CloudSubscriptionError) {
      res.status(403).json({ error: err.message, code: err.code });
      return;
    }
    if (err instanceof CloudAuthorizationError) {
      res.status(403).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : "Server error" });
  });

  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(e => (e ? reject(e) : resolve())));
  }
}

const cookieHeaders = {
  "Content-Type": "application/json",
  Origin: "https://app.example.test",
  Cookie: `__Host-boh_session=${SESSION_TOKEN}; __Host-boh_csrf=${CSRF_TOKEN}`,
  "X-CSRF-Token": CSRF_TOKEN
};

test("non-remote / local-only tenant is strictly blocked from cloud sync & bootstrap", async () => {
  const state = createInitialState(); // planTier = 'local', cloudSyncEnabled = false
  await withTestSyncServer(state, async baseUrl => {
    const statusRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/status`, {
      headers: { Cookie: cookieHeaders.Cookie }
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json() as Record<string, unknown>;
    assert.equal(statusBody.eligibleForCloudSync, false);
    assert.equal(statusBody.planTier, "local");

    const regRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/devices/register`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-LOCAL-1", deviceName: "Local PC" })
    });
    assert.equal(regRes.status, 403);
    assert.equal((await regRes.json() as Record<string, unknown>).code, "REMOTE_SUBSCRIPTION_REQUIRED");

    const bootRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
      method: "POST",
      headers: { ...cookieHeaders, "Idempotency-Key": "boot-local-blocked-0001" },
      body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-LOCAL-1", snapshot: { items: [] } })
    });
    assert.equal(bootRes.status, 403);
    assert.equal(state.snapshots.length, 0);
    assert.equal(state.changeLog.length, 0);
  });
});

test("sync status denies tenant and shop contexts without active membership", async () => {
  const state = createInitialState();
  await withTestSyncServer(state, async baseUrl => {
    const otherTenant = "30000000-0000-0000-0000-000000000001";
    const otherShop = "40000000-0000-0000-0000-000000000001";
    const tenantDenied = await fetch(`${baseUrl}/api/v2/tenants/${otherTenant}/shops/${SHOP_ID}/sync/status`, {
      headers: { Cookie: cookieHeaders.Cookie }
    });
    assert.equal(tenantDenied.status, 403);

    const shopDenied = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${otherShop}/sync/status`, {
      headers: { Cookie: cookieHeaders.Cookie }
    });
    assert.equal(shopDenied.status, 403);
  });
});

test("remote subscriber performs idempotent bootstrap, delta push with conflict/closed-day guards, and multi-device pull", async () => {
  const state = createInitialState();
  state.planTier = "remote";
  state.cloudSyncEnabled = true;
  state.subscriptionStatus = "active";

  const snapshot = {
    business: { name: "Sahyadri Wines", businessType: "liquor_shop" },
    items: [{ id: "item_1", name: "Imperial Blue 750ml" }],
    parties: [{ id: "party_1", name: "Star Distributors" }],
    invoices: [{ id: "inv_1", total: 1500 }],
    liquorShop: {
      products: [{ id: "lq_prod_1", brandName: "Royal Stag" }],
      counterSales: [{ id: "lq_cs_1", totalAmount: 900 }]
    }
  };
  const counts = computeSnapshotEntityCounts(snapshot);
  const checksum = sha256Hex(snapshot);
  const uppercaseChecksum = checksum.toUpperCase();

  await withTestSyncServer(state, async baseUrl => {
    // Validation failures must not reserve the idempotency key; a corrected retry can use it.
    const invalidBootRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
      method: "POST",
      headers: { ...cookieHeaders, "Idempotency-Key": "boot-remote-tenant-0001" },
      body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-COUNTER-1", expectedCounts: { items: 999 }, snapshot })
    });
    assert.equal(invalidBootRes.status, 400);
    assert.equal((await invalidBootRes.json() as Record<string, unknown>).code, "RECONCILIATION_MISMATCH");

    for (const invalidInput of [
      { expectedCounts: { items: "1" }, code: "INVALID_EXPECTED_COUNTS" },
      { expectedCounts: { unknownCollection: 1 }, code: "INVALID_EXPECTED_COUNTS" },
      { expectedCounts: { items: -1 }, code: "INVALID_EXPECTED_COUNTS" },
      { expectedCounts: { items: 1.5 }, code: "INVALID_EXPECTED_COUNTS" },
      { sourceChecksum: "not-a-sha256-digest", code: "INVALID_CHECKSUM" }
    ]) {
      const invalidRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
        method: "POST",
        headers: { ...cookieHeaders, "Idempotency-Key": "boot-remote-tenant-0001" },
        body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-COUNTER-1", snapshot, ...invalidInput })
      });
      assert.equal(invalidRes.status, 400);
      assert.equal((await invalidRes.json() as Record<string, unknown>).code, invalidInput.code);
      assert.equal(state.idempotency.has("boot-remote-tenant-0001"), false);
    }

    // 1. Bootstrap full local database into shared cloud DB
    const bootRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
      method: "POST",
      headers: { ...cookieHeaders, "Idempotency-Key": "boot-remote-tenant-0001" },
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-1",
        deviceName: "Counter 1",
        platform: "desktop",
        sourceChecksum: uppercaseChecksum,
        expectedCounts: counts,
        snapshot
      })
    });
    assert.equal(bootRes.status, 201);
    const bootBody = await bootRes.json() as { bootstrap: { syncSeq: number; mappedRecordCount: number; sourceChecksum: string } };
    assert.equal(bootBody.bootstrap.syncSeq, 1);
    assert.equal(bootBody.bootstrap.mappedRecordCount, 5);
    assert.equal(bootBody.bootstrap.sourceChecksum, checksum); // Server persists and returns canonical lowercase SHA-256.

    // 2. Duplicate bootstrap retry returns identical cached result without duplicating rows
    const retryRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
      method: "POST",
      headers: { ...cookieHeaders, "Idempotency-Key": "boot-remote-tenant-0001" },
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-1",
        deviceName: "Counter 1",
        platform: "desktop",
        sourceChecksum: uppercaseChecksum,
        expectedCounts: counts,
        snapshot
      })
    });
    assert.equal(retryRes.status, 201);
    assert.equal(state.snapshots.length, 1);

    // A second registered device must not replace the established shop snapshot.
    const secondDeviceRegistration = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/devices/register`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-COUNTER-2", deviceName: "Counter 2" })
    });
    assert.equal(secondDeviceRegistration.status, 200);
    const secondBootstrapRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
      method: "POST",
      headers: { ...cookieHeaders, "Idempotency-Key": "boot-secondary-device-0001" },
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-2",
        snapshot: { business: { name: "Empty secondary database" }, items: [], parties: [], invoices: [] }
      })
    });
    assert.equal(secondBootstrapRes.status, 409);
    assert.equal((await secondBootstrapRes.json() as Record<string, unknown>).code, "SHOP_ALREADY_BOOTSTRAPPED");
    assert.equal(state.snapshots.length, 1);
    assert.equal(state.changeLog.length, 1);
    assert.equal(state.idempotency.has("boot-secondary-device-0001"), false);

    // 3. Unregistered devices cannot bypass the licensed device-registration limit.
    const unregisteredPushRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-UNREGISTERED-3",
        mutations: [{
          mutationId: "mut-unregistered-0001",
          entityType: "item",
          entityId: "item_1",
          operation: "upsert",
          payload: { name: "Should not be accepted" }
        }]
      })
    });
    assert.equal(unregisteredPushRes.status, 403);
    assert.equal((await unregisteredPushRes.json() as Record<string, unknown>).code, "DEVICE_NOT_REGISTERED");
    assert.equal(state.inbox.has("mut-unregistered-0001"), false);

    // Register the second terminal explicitly before it can push or pull.
    const secondDeviceRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/devices/register`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-COUNTER-2", deviceName: "Counter 2" })
    });
    assert.equal(secondDeviceRes.status, 200);

    // 4. Push delta batch: applied + closed-day rejection
    const pushRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-1",
        mutations: [
          {
            mutationId: "mut-item-upsert-0001",
            entityType: "item",
            entityId: "item_1",
            operation: "upsert",
            baseVersion: 0,
            payload: { name: "Imperial Blue 750ml", salePrice: 780 }
          },
          {
            mutationId: "mut-closed-day-0001",
            entityType: "liquor_counter_sale",
            entityId: "cs-closed-1",
            operation: "post",
            payload: { businessDate: "2026-12-01", grandTotal: 500 }
          }
        ]
      })
    });
    assert.equal(pushRes.status, 200);
    const pushBody = await pushRes.json() as { latestSeq: number; results: Array<{ mutationId: string; status: string; errorCode: string | null; syncSeq: number | null; version: number | null }> };
    assert.equal(pushBody.latestSeq, 2);
    assert.equal(pushBody.results[0]?.status, "applied");
    assert.equal(pushBody.results[0]?.syncSeq, 2);
    assert.equal(pushBody.results[0]?.version, 1);
    assert.equal(pushBody.results[1]?.status, "rejected");
    assert.equal(pushBody.results[1]?.errorCode, "DAY_CLOSED");

    // 4. Push duplicate mutationId + stale version conflict
    const pushConflictRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-2",
        mutations: [
          {
            mutationId: "mut-item-upsert-0001",
            entityType: "item",
            entityId: "item_1",
            operation: "upsert",
            payload: { name: "Imperial Blue 750ml", salePrice: 780 }
          },
          {
            mutationId: "mut-stale-item-0002",
            entityType: "item",
            entityId: "item_1",
            operation: "upsert",
            baseVersion: 0, // stale because server is now at version 1
            payload: { name: "Imperial Blue 750ml", salePrice: 790 }
          }
        ]
      })
    });
    assert.equal(pushConflictRes.status, 200);
    const conflictBody = await pushConflictRes.json() as { results: Array<{ status: string; errorCode: string | null; version: number | null }> };
    assert.equal(conflictBody.results[0]?.status, "deduplicated");
    assert.equal(conflictBody.results[0]?.version, 1);
    assert.equal(conflictBody.results[1]?.status, "conflict");
    assert.equal(conflictBody.results[1]?.errorCode, "VERSION_CONFLICT");
    assert.equal(conflictBody.results[1]?.version, 1);

    // Unregistered devices cannot read shop-wide sync changes.
    const unregisteredPullRes = await fetch(
      `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/pull?afterSeq=0&deviceId=DEV-UNREGISTERED-3`,
      { headers: { Cookie: cookieHeaders.Cookie } }
    );
    assert.equal(unregisteredPullRes.status, 403);
    assert.equal((await unregisteredPullRes.json() as Record<string, unknown>).code, "DEVICE_NOT_REGISTERED");

    // Cursor and page-size parameters must be scalar decimal integers.
    for (const invalidQuery of [
      "afterSeq=-1&deviceId=DEV-COUNTER-2",
      "afterSeq=1.5&deviceId=DEV-COUNTER-2",
      "afterSeq=1e2&deviceId=DEV-COUNTER-2",
      "afterSeq=1&afterSeq=2&deviceId=DEV-COUNTER-2",
      "afterSeq=1&limit=0&deviceId=DEV-COUNTER-2",
      "afterSeq=1&limit=501&deviceId=DEV-COUNTER-2",
      "afterSeq=1&limit=2.5&deviceId=DEV-COUNTER-2",
      "afterSeq=1&limit=2&limit=3&deviceId=DEV-COUNTER-2"
    ]) {
      const invalidPullRes = await fetch(
        `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/pull?${invalidQuery}`,
        { headers: { Cookie: cookieHeaders.Cookie } }
      );
      assert.equal(invalidPullRes.status, 400, invalidQuery);
    }

    // Pull requires an explicit device identity.
    const missingDevicePullRes = await fetch(
      `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/pull?afterSeq=0`,
      { headers: { Cookie: cookieHeaders.Cookie } }
    );
    assert.equal(missingDevicePullRes.status, 400);

    // 5. Device 2 pulls delta after seq 1 (receives item upsert at seq 2)
    const pullRes = await fetch(
      `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/pull?afterSeq=1&deviceId=DEV-COUNTER-2&excludeSelf=1`,
      { headers: { Cookie: cookieHeaders.Cookie } }
    );
    assert.equal(pullRes.status, 200);
    const pullBody = await pullRes.json() as { latestSeq: number; changes: Array<{ syncSeq: number; entityId: string }> };
    assert.equal(pullBody.latestSeq, 2);
    assert.equal(pullBody.changes.length, 1);
    assert.equal(pullBody.changes[0]?.entityId, "item_1");

    // Inactive and revoked devices must be denied both delta pull and push.
    const secondDevice = state.devices.get("DEV-COUNTER-2");
    assert.ok(secondDevice);
    secondDevice.status = "inactive";

    const inactivePullRes = await fetch(
      `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/pull?afterSeq=0&deviceId=DEV-COUNTER-2`,
      { headers: { Cookie: cookieHeaders.Cookie } }
    );
    assert.equal(inactivePullRes.status, 403);
    assert.equal((await inactivePullRes.json() as Record<string, unknown>).code, "DEVICE_INACTIVE");

    const inactivePushRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-2",
        mutations: [{ mutationId: "mut-inactive-device-0001", entityType: "item", entityId: "item_1", operation: "upsert", payload: { name: "Blocked inactive device" } }]
      })
    });
    assert.equal(inactivePushRes.status, 403);
    assert.equal((await inactivePushRes.json() as Record<string, unknown>).code, "DEVICE_INACTIVE");
    assert.equal(state.inbox.has("mut-inactive-device-0001"), false);

    const inactiveBootstrapRes = await fetch(
      `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`,
      {
        method: "POST",
        headers: { ...cookieHeaders, "Idempotency-Key": "boot-inactive-device-0001" },
        body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-COUNTER-2", snapshot })
      }
    );
    assert.equal(inactiveBootstrapRes.status, 403);
    assert.equal((await inactiveBootstrapRes.json() as Record<string, unknown>).code, "DEVICE_INACTIVE");
    assert.equal(state.idempotency.has("boot-inactive-device-0001"), false);

    secondDevice.status = "revoked";
    const revokedPullRes = await fetch(
      `${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/pull?afterSeq=0&deviceId=DEV-COUNTER-2`,
      { headers: { Cookie: cookieHeaders.Cookie } }
    );
    assert.equal(revokedPullRes.status, 403);
    assert.equal((await revokedPullRes.json() as Record<string, unknown>).code, "DEVICE_REVOKED");

    const revokedPushRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-COUNTER-2",
        mutations: [{ mutationId: "mut-revoked-device-0001", entityType: "item", entityId: "item_1", operation: "upsert", payload: { name: "Blocked revoked device" } }]
      })
    });
    assert.equal(revokedPushRes.status, 403);
    assert.equal((await revokedPushRes.json() as Record<string, unknown>).code, "DEVICE_REVOKED");
    assert.equal(state.inbox.has("mut-revoked-device-0001"), false);
  });
});


test("device registration serializes licensed device quota checks on the tenant row", async () => {
  const statements: string[] = [];
  const client: CloudPgClient = {
    async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
      statements.push(sql.trim());
      if (sql.includes("FROM public.tenants t LEFT JOIN public.tenant_subscriptions s") && sql.includes("max_devices")) {
        return { rows: [{ client_id: CLIENT_ID, max_devices: 1 } as unknown as Row], rowCount: 1 };
      }
      if (sql.startsWith("SELECT id, status FROM public.client_sync_devices")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith("SELECT COUNT(*) AS cnt FROM public.client_sync_devices")) {
        return { rows: [{ cnt: 1 } as unknown as Row], rowCount: 1 };
      }
      throw new Error("Unexpected SQL in device quota test: " + sql);
    },
    release() {}
  };

  const result = await registerDeviceInTransaction(client, TENANT_ID, SHOP_ID, {
    clientId: CLIENT_ID,
    deviceId: "DEV-QUOTA-OVERFLOW",
    deviceName: "Extra Terminal",
    platform: "desktop",
    appVersion: "1.1.55"
  });

  assert.equal(result.status, 403);
  assert.equal(result.body.code, "DEVICE_QUOTA_EXCEEDED");
  assert.match(statements[0] ?? "", /FOR UPDATE OF t/);
  assert.ok(statements.indexOf(statements.find(s => s.startsWith("SELECT COUNT(*)")) ?? "") > 0);
  assert.equal(statements.some(s => s.startsWith("INSERT INTO public.client_sync_devices")), false);
});

test("privileged provisioning rejects local tier and transitions clientId subscription lifecycle", async () => {
  const executedSql: string[] = [];
  const fakePool: CloudPgPool = {
    async connect(): Promise<CloudPgClient> {
      return {
        async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
          executedSql.push(sql.trim());
          if (sql.includes("FROM public.tenants WHERE client_id")) {
            return { rows: [], rowCount: 0 };
          }
          if (sql.includes("INSERT INTO public.tenants")) {
            return { rows: [{ id: TENANT_ID } as unknown as Row], rowCount: 1 };
          }
          if (sql.includes("FROM public.shops WHERE tenant_id")) {
            return { rows: [], rowCount: 0 };
          }
          if (sql.includes("INSERT INTO public.shops")) {
            return { rows: [{ id: SHOP_ID } as unknown as Row], rowCount: 1 };
          }
          if (sql.includes("UPDATE public.tenant_subscriptions")) {
            return { rows: [{ tenant_id: TENANT_ID } as unknown as Row], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        },
        release() {}
      };
    }
  };

  await assert.rejects(
    () =>
      provisionRemoteSubscriber(fakePool, {
        clientId: CLIENT_ID,
        tenantName: "Test Store",
        tenantSlug: "test-store",
        shopName: "Main Branch",
        shopCode: "MAIN",
        businessType: "liquor_shop",
        ownerUserId: USER_ID,
        planTier: "local" as unknown as "remote"
      }),
    /remote/
  );

  const provisioned = await provisionRemoteSubscriber(fakePool, {
    clientId: CLIENT_ID,
    tenantName: "Test Store",
    tenantSlug: "test-store",
    shopName: "Main Branch",
    shopCode: "MAIN",
    businessType: "liquor_shop",
    ownerUserId: USER_ID
  });
  assert.equal(provisioned.cloudSyncEnabled, true);
  assert.equal(provisioned.clientId, CLIENT_ID);

  await updateRemoteSubscriptionState(fakePool, {
    clientId: CLIENT_ID,
    planTier: "local",
    status: "cancelled"
  });
  assert.ok(executedSql.some(s => s.includes("UPDATE public.tenant_subscriptions")));
});


test("sync routes reject excessive bootstrap nesting and mutation payload structure", async () => {
  const state = createInitialState();
  await withTestSyncServer(state, async baseUrl => {
    const snapshot: Record<string, unknown> = {};
    let cursor = snapshot;
    for (let index = 0; index < 45; index += 1) {
      const child: Record<string, unknown> = {};
      cursor.child = child;
      cursor = child;
    }
    const bootstrapRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/bootstrap`, {
      method: "POST",
      headers: { ...cookieHeaders, "Idempotency-Key": "boot-deep-snapshot-0001" },
      body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-DEEP-SNAPSHOT", snapshot })
    });
    assert.equal(bootstrapRes.status, 400);
    assert.equal((await bootstrapRes.json() as Record<string, unknown>).code, "INVALID_SNAPSHOT_SHAPE");
    assert.equal(state.snapshots.length, 0);

    const deepPayload: Record<string, unknown> = {};
    let payloadCursor = deepPayload;
    for (let index = 0; index < 28; index += 1) {
      const child: Record<string, unknown> = {};
      payloadCursor.child = child;
      payloadCursor = child;
    }
    const pushRes = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({
        clientId: CLIENT_ID,
        deviceId: "DEV-BOUNDED-PUSH",
        mutations: [{ mutationId: "mutation-deep-payload-0001", entityType: "item", entityId: "item-1", operation: "upsert", payload: deepPayload }]
      })
    });
    assert.equal(pushRes.status, 400);
    assert.equal((await pushRes.json() as Record<string, unknown>).code, "INVALID_SYNC_PAYLOAD");
    assert.equal(state.inbox.size, 0);
  });
});

test("sync push enforces strict mutation DTO fields before database writes", async () => {
  const invalidMutations = [
    { mutationId: "mutation-invalid-entity-0001", entityType: "ITEM", entityId: "item-1", operation: "upsert", payload: { name: "Item" } },
    { mutationId: "mutation-invalid-version-0001", entityType: "item", entityId: "item-1", operation: "upsert", baseVersion: "2", payload: { name: "Item" } },
    { mutationId: "mutation-invalid-time-0001", entityType: "item", entityId: "item-1", operation: "upsert", clientTimestamp: "yesterday", payload: { name: "Item" } }
  ];
  for (const mutation of invalidMutations) {
    const state = createInitialState();
    await withTestSyncServer(state, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/v2/tenants/${TENANT_ID}/shops/${SHOP_ID}/sync/push`, {
        method: "POST",
        headers: cookieHeaders,
        body: JSON.stringify({ clientId: CLIENT_ID, deviceId: "DEV-STRICT-DTO", mutations: [mutation] })
      });
      assert.equal(response.status, 400);
      assert.equal(state.inbox.size, 0);
      assert.equal(state.changeLog.length, 0);
    });
  }
});
