import { createHash, randomUUID } from "node:crypto";
import type { CloudPgClient } from "./tenantTransaction.ts";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CLIENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/;
export const DEVICE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,80}$/;
export const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

export type SyncOperation = "upsert" | "post" | "void" | "adjust" | "bootstrap";

export interface SyncOutboxMutationInput {
  mutationId: string;
  entityType: string;
  entityId: string;
  operation: SyncOperation;
  baseVersion?: number | null;
  payload: Record<string, unknown>;
  clientTimestamp?: string | null;
}

export interface SyncPushItemResult {
  mutationId: string;
  status: "applied" | "conflict" | "rejected" | "deduplicated";
  syncSeq: number | null;
  errorCode: string | null;
  version: number | null;
}

export interface BootstrapSnapshotInput {
  clientId: string;
  deviceId: string;
  deviceName?: string;
  platform?: "desktop" | "web" | "mobile" | "server";
  appVersion?: string;
  sourceChecksum?: string;
  expectedCounts?: Record<string, number>;
  snapshot: Record<string, unknown>;
}

export interface BootstrapEntityMappingRecord {
  sourceCollection: string;
  sourceLegacyId: string;
  targetTable: string;
  payloadHash: string;
}

const MUTABLE_VERSIONED_ENTITIES = new Set([
  "business_profile",
  "settings",
  "item",
  "party",
  "restaurant_table",
  "restaurant_order",
  "service_job",
  "liquor_product",
  "liquor_rate_card"
]);

const CLOSED_DAY_GUARDED_ENTITIES = new Set([
  "liquor_purchase",
  "liquor_counter_sale",
  "liquor_wholesale_sale",
  "liquor_return"
]);

export type SyncEntityReviewCategory = "versioned_master" | "closed_day_guarded" | "unclassified";

/** Classifies an inbound change for human review only; it never authorizes applying it. */
export function classifySyncEntityForReview(entityType: string): SyncEntityReviewCategory {
  if (MUTABLE_VERSIONED_ENTITIES.has(entityType)) return "versioned_master";
  if (CLOSED_DAY_GUARDED_ENTITIES.has(entityType)) return "closed_day_guarded";
  return "unclassified";
}

export function sha256Hex(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function extractLegacyUuidMappings(snapshot: Record<string, unknown>): BootstrapEntityMappingRecord[] {
  const mappings: BootstrapEntityMappingRecord[] = [];
  const collectArray = (key: string, targetTable: string, idField = "id") => {
    const arr = snapshot[key];
    if (!Array.isArray(arr)) return;
    for (const entry of arr) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      const rawId = rec[idField];
      if (typeof rawId === "string" && rawId.trim().length > 0) {
        mappings.push({
          sourceCollection: key,
          sourceLegacyId: rawId.trim(),
          targetTable,
          payloadHash: sha256Hex(rec)
        });
      }
    }
  };

  collectArray("items", "items");
  collectArray("parties", "parties");
  collectArray("invoices", "invoices");
  collectArray("transactions", "misc_transactions");
  collectArray("godowns", "godowns");
  collectArray("stockTransfers", "stock_transfers");
  collectArray("quotations", "quotations");
  collectArray("challans", "delivery_challans");
  collectArray("offers", "offer_schemes");
  collectArray("tables", "restaurant_tables");
  collectArray("kitchenConsumptions", "kitchen_stock_issues");
  collectArray("serviceJobs", "service_jobs");

  const liquor = snapshot.liquorShop;
  if (liquor && typeof liquor === "object" && !Array.isArray(liquor)) {
    const lq = liquor as Record<string, unknown>;
    const collectLiquor = (key: string, targetTable: string) => {
      const arr = lq[key];
      if (!Array.isArray(arr)) return;
      for (const entry of arr) {
        if (!entry || typeof entry !== "object") continue;
        const rec = entry as Record<string, unknown>;
        const rawId = rec.id;
        if (typeof rawId === "string" && rawId.trim().length > 0) {
          mappings.push({
            sourceCollection: `liquorShop.${key}`,
            sourceLegacyId: rawId.trim(),
            targetTable,
            payloadHash: sha256Hex(rec)
          });
        }
      }
    };
    collectLiquor("products", "liquor_item_profiles");
    collectLiquor("suppliers", "parties");
    collectLiquor("purchases", "liquor_purchase_receipts");
    collectLiquor("wholesaleParties", "parties");
    collectLiquor("rateCards", "liquor_rate_cards");
    collectLiquor("wholesaleSales", "liquor_wholesale_sales");
    collectLiquor("counterSales", "liquor_counter_sales");
    collectLiquor("returns", "liquor_returns");
    collectLiquor("payments", "liquor_payments");
    collectLiquor("dailyClosings", "liquor_daily_closings");
  }

  return mappings;
}

export function computeSnapshotEntityCounts(snapshot: Record<string, unknown>): Record<string, number> {
  const arrLen = (obj: Record<string, unknown>, key: string): number =>
    Array.isArray(obj[key]) ? (obj[key] as unknown[]).length : 0;

  const liquor =
    snapshot.liquorShop && typeof snapshot.liquorShop === "object" && !Array.isArray(snapshot.liquorShop)
      ? (snapshot.liquorShop as Record<string, unknown>)
      : {};

  return {
    items: arrLen(snapshot, "items"),
    parties: arrLen(snapshot, "parties"),
    invoices: arrLen(snapshot, "invoices"),
    transactions: arrLen(snapshot, "transactions"),
    godowns: arrLen(snapshot, "godowns"),
    stockTransfers: arrLen(snapshot, "stockTransfers"),
    quotations: arrLen(snapshot, "quotations"),
    challans: arrLen(snapshot, "challans"),
    offers: arrLen(snapshot, "offers"),
    tables: arrLen(snapshot, "tables"),
    kitchenConsumptions: arrLen(snapshot, "kitchenConsumptions"),
    serviceJobs: arrLen(snapshot, "serviceJobs"),
    liquorProducts: arrLen(liquor, "products"),
    liquorSuppliers: arrLen(liquor, "suppliers"),
    liquorPurchases: arrLen(liquor, "purchases"),
    liquorWholesaleParties: arrLen(liquor, "wholesaleParties"),
    liquorRateCards: arrLen(liquor, "rateCards"),
    liquorWholesaleSales: arrLen(liquor, "wholesaleSales"),
    liquorCounterSales: arrLen(liquor, "counterSales"),
    liquorReturns: arrLen(liquor, "returns"),
    liquorPayments: arrLen(liquor, "payments"),
    liquorDailyClosings: arrLen(liquor, "dailyClosings")
  };
}

export async function getSyncStatusInTransaction(
  client: CloudPgClient,
  tenantId: string,
  shopId: string
): Promise<Record<string, unknown>> {
  const row = await client.query<{
    client_id: string;
    plan_tier: string;
    cloud_sync_enabled: boolean;
    subscription_status: string;
    migration_status: string;
    expires_at: string | null;
    initial_migrated_at: string | null;
  }>(
    "SELECT t.client_id, COALESCE(s.plan_tier, 'local') AS plan_tier, " +
      "COALESCE(s.cloud_sync_enabled, false) AS cloud_sync_enabled, " +
      "COALESCE(s.status, 'inactive') AS subscription_status, " +
      "COALESCE(s.migration_status, 'not_started') AS migration_status, " +
      "s.expires_at::text, s.initial_migrated_at::text " +
      "FROM public.tenants t LEFT JOIN public.tenant_subscriptions s ON s.tenant_id = t.id " +
      "WHERE t.id = $1 LIMIT 1",
    [tenantId]
  );

  const info = row.rows[0];
  if (!info) {
    throw new Error("Tenant record was not found.");
  }

  let nextSeq = 1;
  let lastBootstrapAt: string | null = null;
  if (info.cloud_sync_enabled && ["active", "grace"].includes(info.subscription_status)) {
    const watermark = await client.query<{ next_seq: string | number; last_bootstrap_at: string | null }>(
      "SELECT next_seq, last_bootstrap_at::text FROM public.sync_shop_watermarks " +
        "WHERE tenant_id = $1 AND shop_id = $2 LIMIT 1",
      [tenantId, shopId]
    );
    if (watermark.rows[0]) {
      nextSeq = Number(watermark.rows[0].next_seq) || 1;
      lastBootstrapAt = watermark.rows[0].last_bootstrap_at;
    }
  }

  return {
    clientId: info.client_id,
    tenantId,
    shopId,
    planTier: info.plan_tier,
    cloudSyncEnabled: info.cloud_sync_enabled,
    subscriptionStatus: info.subscription_status,
    eligibleForCloudSync: info.cloud_sync_enabled && ["active", "grace"].includes(info.subscription_status),
    migrationStatus: info.migration_status,
    expiresAt: info.expires_at,
    initialMigratedAt: info.initial_migrated_at,
    latestSeq: Math.max(0, nextSeq - 1),
    lastBootstrapAt
  };
}

export async function registerDeviceInTransaction(
  client: CloudPgClient,
  tenantId: string,
  shopId: string,
  params: {
    clientId: string;
    deviceId: string;
    deviceName: string;
    platform: "desktop" | "web" | "mobile" | "server";
    appVersion: string;
  }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const tenantRow = await client.query<{ client_id: string; max_devices: number }>(
    "SELECT t.client_id, COALESCE(s.max_devices, 3) AS max_devices " +
      "FROM public.tenants t LEFT JOIN public.tenant_subscriptions s ON s.tenant_id = t.id " +
      "WHERE t.id = $1 FOR UPDATE OF t",
    [tenantId]
  );
  const tenantInfo = tenantRow.rows[0];
  if (!tenantInfo || tenantInfo.client_id !== params.clientId) {
    return { status: 403, body: { error: "Client ID does not match the authorized tenant." } };
  }

  const existing = await client.query<{ id: string; status: string }>(
    "SELECT id, status FROM public.client_sync_devices WHERE tenant_id = $1 AND shop_id = $2 AND device_id = $3 LIMIT 1 FOR UPDATE",
    [tenantId, shopId, params.deviceId]
  );

  if (!existing.rows[0]) {
    const activeCount = await client.query<{ cnt: string | number }>(
      "SELECT COUNT(*) AS cnt FROM public.client_sync_devices WHERE tenant_id = $1 AND status = 'active'",
      [tenantId]
    );
    const currentCount = Number(activeCount.rows[0]?.cnt ?? 0);
    if (currentCount >= Number(tenantInfo.max_devices || 3)) {
      return {
        status: 403,
        body: {
          error: "Maximum licensed sync devices reached for this Remote Cloud subscription.",
          code: "DEVICE_QUOTA_EXCEEDED"
        }
      };
    }
  } else if (existing.rows[0].status === "revoked") {
    return { status: 403, body: { error: "This sync device has been revoked.", code: "DEVICE_REVOKED" } };
  } else if (existing.rows[0].status !== "active") {
    return { status: 403, body: { error: "This sync device is not active.", code: "DEVICE_INACTIVE" } };
  }

  const upserted = await client.query<{
    id: string;
    device_id: string;
    last_pulled_seq: string | number;
    status: string;
  }>(
    "INSERT INTO public.client_sync_devices (tenant_id, shop_id, client_id, device_id, device_name, platform, app_version, last_seen_at) " +
      "VALUES ($1, $2, $3, $4, $5, $6, $7, now()) " +
      "ON CONFLICT (tenant_id, shop_id, device_id) DO UPDATE " +
      "SET device_name = EXCLUDED.device_name, platform = EXCLUDED.platform, app_version = EXCLUDED.app_version, last_seen_at = now() " +
      "RETURNING id, device_id, last_pulled_seq, status",
    [tenantId, shopId, params.clientId, params.deviceId, params.deviceName, params.platform, params.appVersion]
  );

  return {
    status: 200,
    body: {
      device: {
        id: upserted.rows[0]?.id,
        deviceId: params.deviceId,
        clientId: params.clientId,
        lastPulledSeq: Number(upserted.rows[0]?.last_pulled_seq ?? 0),
        status: upserted.rows[0]?.status ?? "active"
      }
    }
  };
}

async function allocateNextSyncSeq(client: CloudPgClient, tenantId: string, shopId: string): Promise<number> {
  await client.query(
    "INSERT INTO public.sync_shop_watermarks (tenant_id, shop_id, next_seq) VALUES ($1, $2, 1) " +
      "ON CONFLICT (tenant_id, shop_id) DO NOTHING",
    [tenantId, shopId]
  );
  const seqRow = await client.query<{ next_seq: string | number }>(
    "UPDATE public.sync_shop_watermarks SET next_seq = next_seq + 1, updated_at = now() " +
      "WHERE tenant_id = $1 AND shop_id = $2 RETURNING next_seq - 1 AS next_seq",
    [tenantId, shopId]
  );
  const seq = Number(seqRow.rows[0]?.next_seq ?? 0);
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new Error("Unable to allocate monotonic sync sequence.");
  }
  return seq;
}

export async function executeBootstrapInTransaction(
  client: CloudPgClient,
  context: { userId: string; tenantId: string; shopId: string; idempotencyKey: string },
  input: BootstrapSnapshotInput
): Promise<{ status: number; body: Record<string, unknown> }> {
  const canonicalHash = sha256Hex({
    clientId: input.clientId,
    deviceId: input.deviceId,
    snapshot: input.snapshot
  });

  // Serialize bootstrap attempts per shop. This prevents two newly enrolled
  // devices from both observing an empty snapshot table and racing to become
  // the primary source of truth.
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
    [`boh-sync-bootstrap:${context.tenantId}:${context.shopId}`]
  );

  const tenantRow = await client.query<{ client_id: string }>(
    "SELECT client_id FROM public.tenants WHERE id = $1 LIMIT 1",
    [context.tenantId]
  );
  if (tenantRow.rows[0]?.client_id !== input.clientId) {
    return { status: 403, body: { error: "Client ID does not match the authorized tenant." } };
  }

  const counts = computeSnapshotEntityCounts(input.snapshot);
  if (input.expectedCounts) {
    for (const [key, expected] of Object.entries(input.expectedCounts)) {
      if (!(key in counts) || !Number.isSafeInteger(expected) || expected < 0) {
        return {
          status: 400,
          body: {
            error: `Bootstrap expected count for ${key} must be a known entity count and a non-negative safe integer.`,
            code: "INVALID_EXPECTED_COUNTS"
          }
        };
      }
      if (counts[key] !== expected) {
        return {
          status: 400,
          body: {
            error: `Bootstrap reconciliation mismatch on ${key}: expected ${expected}, received ${counts[key]}.`,
            code: "RECONCILIATION_MISMATCH"
          }
        };
      }
    }
  }

  if (input.sourceChecksum && !/^[a-f0-9]{64}$/i.test(input.sourceChecksum)) {
    return {
      status: 400,
      body: { error: "Snapshot checksum must be a 64-character SHA-256 hex digest.", code: "INVALID_CHECKSUM" }
    };
  }
  const computedChecksum = sha256Hex(input.snapshot);
  if (input.sourceChecksum && input.sourceChecksum.toLowerCase() !== computedChecksum) {
    return {
      status: 400,
      body: {
        error: "Snapshot checksum verification failed during bootstrap upload.",
        code: "CHECKSUM_MISMATCH"
      }
    };
  }

  const deviceResult = await registerDeviceInTransaction(client, context.tenantId, context.shopId, {
    clientId: input.clientId,
    deviceId: input.deviceId,
    deviceName: input.deviceName || "Primary Terminal",
    platform: input.platform || "desktop",
    appVersion: input.appVersion || ""
  });
  if (deviceResult.status !== 200) {
    return deviceResult;
  }

  await client.query(
    "DELETE FROM public.idempotency_keys WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3 AND expires_at <= clock_timestamp()",
    [context.tenantId, context.shopId, context.idempotencyKey]
  );

  const reserved = await client.query<{ id: string }>(
    "INSERT INTO public.idempotency_keys (tenant_id, shop_id, idempotency_key, request_hash, expires_at) " +
      "VALUES ($1, $2, $3, $4, clock_timestamp() + interval '24 hours') ON CONFLICT DO NOTHING RETURNING id",
    [context.tenantId, context.shopId, context.idempotencyKey, canonicalHash]
  );

  if (!reserved.rows[0]) {
    const prior = await client.query<{
      request_hash: string;
      response_status: number | null;
      response_body: Record<string, unknown> | null;
    }>(
      "SELECT request_hash, response_status, response_body FROM public.idempotency_keys " +
        "WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3 FOR UPDATE",
      [context.tenantId, context.shopId, context.idempotencyKey]
    );
    const existing = prior.rows[0];
    if (existing?.request_hash === canonicalHash && existing.response_status && existing.response_body) {
      return { status: existing.response_status, body: existing.response_body };
    }
    return { status: 409, body: { error: "Idempotency key is already used or in progress." } };
  }

  // A different device must never replace an established shop snapshot with
  // its own (possibly empty) local database. Keep the idempotency retry above
  // replayable, but release this rejected request's reservation.
  const existingSnapshot = await client.query<{ migration_run_id: string }>(
    "SELECT migration_run_id FROM public.shop_sync_snapshots " +
      "WHERE tenant_id = $1 AND shop_id = $2 LIMIT 1 FOR UPDATE",
    [context.tenantId, context.shopId]
  );
  if (existingSnapshot.rows[0]) {
    await client.query(
      "DELETE FROM public.idempotency_keys WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3",
      [context.tenantId, context.shopId, context.idempotencyKey]
    );
    return {
      status: 409,
      body: {
        error: "This shop already has a cloud snapshot. Download and restore the existing snapshot on this device; a second bootstrap upload is blocked.",
        code: "SHOP_ALREADY_BOOTSTRAPPED"
      }
    };
  }

  const runInsert = await client.query<{ id: string }>(
    "INSERT INTO public.migration_runs (tenant_id, shop_id, source_system, status, source_backup_reference, started_at, summary) " +
      "VALUES ($1, $2, 'billing_on_hand_local_json', 'running', $3, now(), $4::jsonb) RETURNING id",
    [context.tenantId, context.shopId, input.deviceId, JSON.stringify({ counts, checksum: computedChecksum })]
  );
  const runId = runInsert.rows[0]?.id ?? randomUUID();

  const legacyMappings = extractLegacyUuidMappings(input.snapshot);
  let mappedCount = 0;
  for (const mapping of legacyMappings) {
    const targetUuid = randomUUID();
    await client.query(
      "INSERT INTO public.migration_record_mappings " +
        "(tenant_id, shop_id, source_system, source_collection, source_legacy_id, target_table, target_id, source_payload_hash) " +
        "VALUES ($1, $2, 'billing_on_hand_local_json', $3, $4, $5, $6, $7) " +
        "ON CONFLICT (tenant_id, shop_id, source_system, source_collection, source_legacy_id) " +
        "DO UPDATE SET source_payload_hash = EXCLUDED.source_payload_hash, imported_at = now()",
      [
        context.tenantId,
        context.shopId,
        mapping.sourceCollection,
        mapping.sourceLegacyId,
        mapping.targetTable,
        targetUuid,
        mapping.payloadHash
      ]
    );
    mappedCount++;
  }

  const seq = await allocateNextSyncSeq(client, context.tenantId, context.shopId);

  await client.query(
    "UPDATE public.sync_shop_watermarks SET bootstrap_run_id = $3, last_bootstrap_at = now(), updated_at = now() " +
      "WHERE tenant_id = $1 AND shop_id = $2",
    [context.tenantId, context.shopId, runId]
  );

  await client.query(
    "INSERT INTO public.sync_change_log (tenant_id, shop_id, sync_seq, mutation_id, device_id, entity_type, entity_id, operation, version, payload) " +
      "VALUES ($1, $2, $3, $4, $5, 'shop_bootstrap', $6, 'bootstrap', 1, $7::jsonb)",
    [
      context.tenantId,
      context.shopId,
      seq,
      context.idempotencyKey,
      input.deviceId,
      context.shopId,
      JSON.stringify({ checksum: computedChecksum, counts, mappedCount })
    ]
  );

  await client.query(
    "INSERT INTO public.shop_sync_snapshots " +
      "(tenant_id, shop_id, migration_run_id, client_id, device_id, source_checksum, entity_counts, reconciliation_summary, payload, sync_seq_at_snapshot) " +
      "VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10)",
    [
      context.tenantId,
      context.shopId,
      runId,
      input.clientId,
      input.deviceId,
      computedChecksum,
      JSON.stringify(counts),
      JSON.stringify({ mappedCount, verified: true }),
      JSON.stringify(input.snapshot),
      seq
    ]
  );

  await client.query(
    "UPDATE public.migration_runs SET status = 'completed', completed_at = now(), summary = $2::jsonb WHERE id = $1",
    [runId, JSON.stringify({ counts, mappedCount, syncSeq: seq, checksum: computedChecksum })]
  );

  await client.query(
    "INSERT INTO public.audit_logs (tenant_id, shop_id, actor_user_id, action, entity_type, entity_id, after_snapshot, request_id) " +
      "VALUES ($1, $2, $3, 'sync.bootstrap.completed', 'shop_bootstrap', $4, $5::jsonb, $6)",
    [
      context.tenantId,
      context.shopId,
      context.userId,
      runId,
      JSON.stringify({ clientId: input.clientId, deviceId: input.deviceId, counts, mappedCount, syncSeq: seq }),
      randomUUID()
    ]
  );

  const responseBody = {
    bootstrap: {
      migrationRunId: runId,
      clientId: input.clientId,
      shopId: context.shopId,
      syncSeq: seq,
      sourceChecksum: computedChecksum,
      entityCounts: counts,
      mappedRecordCount: mappedCount,
      status: "completed"
    }
  };

  await client.query(
    "UPDATE public.idempotency_keys SET response_status = 201, response_body = $4::jsonb " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND idempotency_key = $3",
    [context.tenantId, context.shopId, context.idempotencyKey, JSON.stringify(responseBody)]
  );

  return { status: 201, body: responseBody };
}

export function buildSyncAdvisoryLockKeys(
  tenantId: string,
  shopId: string,
  mutations: readonly Pick<SyncOutboxMutationInput, "mutationId" | "entityType" | "entityId">[]
): string[] {
  const keys = new Set<string>();
  for (const mutation of mutations) {
    keys.add(`boh-sync-mutation:${tenantId}:${shopId}:${mutation.mutationId}`);
    if (MUTABLE_VERSIONED_ENTITIES.has(mutation.entityType)) {
      keys.add(`boh-sync-entity:${tenantId}:${shopId}:${mutation.entityType}:${mutation.entityId}`);
    }
  }
  return [...keys].sort();
}

export async function pushSyncBatchInTransaction(
  client: CloudPgClient,
  context: { userId: string; tenantId: string; shopId: string },
  params: { clientId: string; deviceId: string; mutations: SyncOutboxMutationInput[] }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const tenantRow = await client.query<{ client_id: string }>(
    "SELECT client_id FROM public.tenants WHERE id = $1 LIMIT 1",
    [context.tenantId]
  );
  if (tenantRow.rows[0]?.client_id !== params.clientId) {
    return { status: 403, body: { error: "Client ID does not match the authorized tenant." } };
  }

  const deviceRow = await client.query<{ status: string }>(
    "SELECT status FROM public.client_sync_devices WHERE tenant_id = $1 AND shop_id = $2 AND device_id = $3 LIMIT 1 FOR UPDATE",
    [context.tenantId, context.shopId, params.deviceId]
  );
  if (deviceRow.rows[0]?.status === "revoked") {
    return { status: 403, body: { error: "This sync device has been revoked.", code: "DEVICE_REVOKED" } };
  }
  if (!deviceRow.rows[0]) {
    return {
      status: 403,
      body: {
        error: "This device is not registered for cloud sync. Register the device before pushing changes.",
        code: "DEVICE_NOT_REGISTERED"
      }
    };
  }
  if (deviceRow.rows[0].status !== "active") {
    return { status: 403, body: { error: "This sync device is not active.", code: "DEVICE_INACTIVE" } };
  }

  // Serialize duplicate mutation IDs and versioned entity writes inside this transaction.
  // Acquire every lock in a stable sorted order so multi-entity batches cannot deadlock
  // when two devices submit the same entities in a different order.
  for (const lockKey of buildSyncAdvisoryLockKeys(context.tenantId, context.shopId, params.mutations)) {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [lockKey]
    );
  }

  const results: SyncPushItemResult[] = [];
  let latestSeq = 0;

  for (const m of params.mutations) {
    const payloadHash = sha256Hex({
      entityType: m.entityType,
      entityId: m.entityId,
      operation: m.operation,
      payload: m.payload
    });

    const existing = await client.query<{
      payload_hash: string;
      status: string;
      sync_seq: string | number | null;
      error_code: string | null;
      server_version: number | null;
    }>(
      "SELECT i.payload_hash, i.status, i.sync_seq, i.error_code, c.version AS server_version " +
        "FROM public.sync_inbox i LEFT JOIN public.sync_change_log c " +
        "ON c.tenant_id = i.tenant_id AND c.shop_id = i.shop_id AND c.sync_seq = i.sync_seq " +
        "WHERE i.tenant_id = $1 AND i.shop_id = $2 AND i.mutation_id = $3 LIMIT 1",
      [context.tenantId, context.shopId, m.mutationId]
    );

    if (existing.rows[0]) {
      const prev = existing.rows[0];
      if (prev.payload_hash === payloadHash) {
        const seqVal = prev.sync_seq !== null ? Number(prev.sync_seq) : null;
        if (seqVal && seqVal > latestSeq) latestSeq = seqVal;
        results.push({
          mutationId: m.mutationId,
          status: "deduplicated",
          syncSeq: seqVal,
          errorCode: prev.error_code,
          version: prev.server_version === null ? null : Number(prev.server_version)
        });
      } else {
        results.push({
          mutationId: m.mutationId,
          status: "conflict",
          syncSeq: null,
          errorCode: "IDEMPOTENCY_HASH_MISMATCH",
          version: null
        });
      }
      continue;
    }

    // Closed-day guard for Liquor Shop backdated sales/purchases
    if (CLOSED_DAY_GUARDED_ENTITIES.has(m.entityType)) {
      const bDate =
        typeof m.payload.businessDate === "string"
          ? m.payload.businessDate
          : typeof m.payload.saleDate === "string"
            ? m.payload.saleDate
            : typeof m.payload.receiptDate === "string"
              ? m.payload.receiptDate
              : null;
      if (bDate && /^\d{4}-\d{2}-\d{2}$/.test(bDate)) {
        const closed = await client.query<{ id: string }>(
          "SELECT id FROM public.liquor_daily_closings " +
            "WHERE tenant_id = $1 AND shop_id = $2 AND business_date = $3 AND status = 'finalized' LIMIT 1",
          [context.tenantId, context.shopId, bDate]
        );
        if (closed.rows[0]) {
          await client.query(
            "INSERT INTO public.sync_inbox (tenant_id, shop_id, client_id, device_id, mutation_id, entity_type, entity_id, operation, base_version, payload_hash, status, error_code, client_timestamp) " +
              "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'rejected', 'DAY_CLOSED', $11)",
            [
              context.tenantId,
              context.shopId,
              params.clientId,
              params.deviceId,
              m.mutationId,
              m.entityType,
              m.entityId,
              m.operation,
              m.baseVersion ?? null,
              payloadHash,
              m.clientTimestamp ?? null
            ]
          );
          results.push({
            mutationId: m.mutationId,
            status: "rejected",
            syncSeq: null,
            errorCode: "DAY_CLOSED",
            version: null
          });
          continue;
        }
      }
    }

    // Optimistic version check on mutable master entities
    let nextVersion = 1;
    if (MUTABLE_VERSIONED_ENTITIES.has(m.entityType)) {
      const verRow = await client.query<{ version: number }>(
        "SELECT COALESCE(MAX(version), 0) AS version FROM public.sync_change_log " +
          "WHERE tenant_id = $1 AND shop_id = $2 AND entity_type = $3 AND entity_id = $4",
        [context.tenantId, context.shopId, m.entityType, m.entityId]
      );
      const serverVersion = Number(verRow.rows[0]?.version ?? 0);
      if (typeof m.baseVersion === "number" && m.baseVersion !== serverVersion) {
        await client.query(
          "INSERT INTO public.sync_inbox (tenant_id, shop_id, client_id, device_id, mutation_id, entity_type, entity_id, operation, base_version, payload_hash, status, error_code, client_timestamp) " +
            "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'conflict', 'VERSION_CONFLICT', $11)",
          [
            context.tenantId,
            context.shopId,
            params.clientId,
            params.deviceId,
            m.mutationId,
            m.entityType,
            m.entityId,
            m.operation,
            m.baseVersion,
            payloadHash,
            m.clientTimestamp ?? null
          ]
        );
        results.push({
          mutationId: m.mutationId,
          status: "conflict",
          syncSeq: null,
          errorCode: "VERSION_CONFLICT",
          version: serverVersion
        });
        continue;
      }
      nextVersion = serverVersion + 1;
    }

    const seq = await allocateNextSyncSeq(client, context.tenantId, context.shopId);
    if (seq > latestSeq) latestSeq = seq;

    await client.query(
      "INSERT INTO public.sync_change_log (tenant_id, shop_id, sync_seq, mutation_id, device_id, entity_type, entity_id, operation, version, payload) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)",
      [
        context.tenantId,
        context.shopId,
        seq,
        m.mutationId,
        params.deviceId,
        m.entityType,
        m.entityId,
        m.operation,
        nextVersion,
        JSON.stringify(m.payload)
      ]
    );

    await client.query(
      "INSERT INTO public.sync_inbox (tenant_id, shop_id, client_id, device_id, mutation_id, entity_type, entity_id, operation, base_version, payload_hash, status, sync_seq, client_timestamp) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'applied', $11, $12)",
      [
        context.tenantId,
        context.shopId,
        params.clientId,
        params.deviceId,
        m.mutationId,
        m.entityType,
        m.entityId,
        m.operation,
        m.baseVersion ?? null,
        payloadHash,
        seq,
        m.clientTimestamp ?? null
      ]
    );

    results.push({
      mutationId: m.mutationId,
      status: "applied",
      syncSeq: seq,
      errorCode: null,
      version: nextVersion
    });
  }

  await client.query(
    "UPDATE public.client_sync_devices SET last_pushed_at = now(), last_seen_at = now() " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND device_id = $3",
    [context.tenantId, context.shopId, params.deviceId]
  );

  return {
    status: 200,
    body: {
      clientId: params.clientId,
      deviceId: params.deviceId,
      latestSeq,
      results
    }
  };
}

export async function getLatestShopSnapshotInTransaction(
  client: CloudPgClient,
  context: { tenantId: string; shopId: string },
  deviceId: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const device = await client.query<{ status: string }>(
    "SELECT status FROM public.client_sync_devices WHERE tenant_id = $1 AND shop_id = $2 AND device_id = $3 LIMIT 1 FOR UPDATE",
    [context.tenantId, context.shopId, deviceId]
  );
  if (!device.rows[0]) return { status: 403, body: { error: "This device is not registered for cloud sync.", code: "DEVICE_NOT_REGISTERED" } };
  if (device.rows[0].status === "revoked") return { status: 403, body: { error: "This sync device has been revoked.", code: "DEVICE_REVOKED" } };
  if (device.rows[0].status !== "active") return { status: 403, body: { error: "This sync device is not active.", code: "DEVICE_INACTIVE" } };

  const result = await client.query<{
    migration_run_id: string; source_checksum: string; entity_counts: Record<string, number> | null;
    payload: Record<string, unknown>; sync_seq_at_snapshot: string | number;
  }>(
    "SELECT migration_run_id, source_checksum, entity_counts, payload, sync_seq_at_snapshot " +
      "FROM public.shop_sync_snapshots WHERE tenant_id = $1 AND shop_id = $2 " +
      "ORDER BY sync_seq_at_snapshot DESC LIMIT 1",
    [context.tenantId, context.shopId]
  );
  const snapshot = result.rows[0];
  if (!snapshot) return { status: 404, body: { error: "No completed cloud snapshot exists for this shop.", code: "SNAPSHOT_NOT_FOUND" } };
  if (!snapshot.payload || typeof snapshot.payload !== "object" || Array.isArray(snapshot.payload)) {
    return { status: 500, body: { error: "The stored cloud snapshot is invalid.", code: "SNAPSHOT_INVALID" } };
  }
  const checksum = sha256Hex(snapshot.payload);
  if (!/^[a-f0-9]{64}$/i.test(snapshot.source_checksum) || checksum !== snapshot.source_checksum.toLowerCase()) {
    return { status: 409, body: { error: "The stored cloud snapshot failed checksum verification.", code: "SNAPSHOT_CHECKSUM_MISMATCH" } };
  }
  const computedCounts = computeSnapshotEntityCounts(snapshot.payload);
  const storedCounts = snapshot.entity_counts;
  const countsMatch =
    storedCounts !== null &&
    typeof storedCounts === "object" &&
    !Array.isArray(storedCounts) &&
    Object.keys(computedCounts).length === Object.keys(storedCounts).length &&
    Object.entries(computedCounts).every(([key, count]) =>
      Number.isSafeInteger(storedCounts[key]) && storedCounts[key] === count
    );
  if (!countsMatch) {
    return { status: 409, body: { error: "The stored cloud snapshot entity counts failed reconciliation.", code: "SNAPSHOT_RECONCILIATION_MISMATCH" } };
  }
  const syncSeq = Number(snapshot.sync_seq_at_snapshot);
  if (!Number.isSafeInteger(syncSeq) || syncSeq < 1) {
    return { status: 409, body: { error: "The stored cloud snapshot cursor is invalid.", code: "SNAPSHOT_CURSOR_INVALID" } };
  }
  return {
    status: 200,
    body: {
      snapshot: snapshot.payload,
      migrationRunId: snapshot.migration_run_id,
      sourceChecksum: checksum,
      entityCounts: computedCounts,
      syncSeq
    }
  };
}

export async function pullSyncDeltaInTransaction(
  client: CloudPgClient,
  context: { tenantId: string; shopId: string },
  params: { afterSeq: number; limit: number; deviceId: string; excludeSelf?: boolean }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const device = await client.query<{ status: string }>(
    "SELECT status FROM public.client_sync_devices WHERE tenant_id = $1 AND shop_id = $2 AND device_id = $3 LIMIT 1 FOR UPDATE",
    [context.tenantId, context.shopId, params.deviceId]
  );
  if (!device.rows[0]) {
    return {
      status: 403,
      body: { error: "This device is not registered for cloud sync.", code: "DEVICE_NOT_REGISTERED" }
    };
  }
  if (device.rows[0].status === "revoked") {
    return { status: 403, body: { error: "This sync device has been revoked.", code: "DEVICE_REVOKED" } };
  }
  if (device.rows[0].status !== "active") {
    return { status: 403, body: { error: "This sync device is not active.", code: "DEVICE_INACTIVE" } };
  }

  const watermark = await client.query<{ next_seq: string | number }>(
    "SELECT next_seq FROM public.sync_shop_watermarks WHERE tenant_id = $1 AND shop_id = $2 LIMIT 1",
    [context.tenantId, context.shopId]
  );
  const serverLatestSeq = Math.max(0, Number(watermark.rows[0]?.next_seq ?? 1) - 1);
  if (!Number.isSafeInteger(serverLatestSeq) || params.afterSeq > serverLatestSeq) {
    return {
      status: 409,
      body: {
        error: "The requested sync cursor is ahead of the latest server sequence. Refresh the device cursor before pulling.",
        code: "SYNC_CURSOR_AHEAD",
        latestSeq: Number.isSafeInteger(serverLatestSeq) ? serverLatestSeq : 0
      }
    };
  }

  const rows = await client.query<{
    sync_seq: string | number;
    mutation_id: string | null;
    device_id: string | null;
    entity_type: string;
    entity_id: string;
    operation: string;
    version: number;
    payload: Record<string, unknown>;
    occurred_at: string;
  }>(
    "SELECT sync_seq, mutation_id, device_id, entity_type, entity_id, operation, version, payload, occurred_at::text " +
      "FROM public.sync_change_log " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND sync_seq > $3 " +
      "AND ($5 = false OR device_id IS NULL OR device_id <> $6) " +
      "ORDER BY sync_seq ASC LIMIT $4",
    [
      context.tenantId,
      context.shopId,
      params.afterSeq,
      params.limit + 1,
      Boolean(params.excludeSelf),
      params.deviceId
    ]
  );

  const hasMore = rows.rows.length > params.limit;
  const sliced = rows.rows.slice(0, params.limit);
  const latestSeq = sliced.length > 0 ? Number(sliced[sliced.length - 1]!.sync_seq) : params.afterSeq;

  if (params.deviceId) {
    await client.query(
      "UPDATE public.client_sync_devices SET last_pulled_seq = GREATEST(last_pulled_seq, $4), last_seen_at = now() " +
        "WHERE tenant_id = $1 AND shop_id = $2 AND device_id = $3",
      [context.tenantId, context.shopId, params.deviceId, latestSeq]
    );
  }

  return {
    status: 200,
    body: {
    tenantId: context.tenantId,
    shopId: context.shopId,
    afterSeq: params.afterSeq,
    latestSeq,
    hasMore,
    changes: sliced.map(row => ({
      syncSeq: Number(row.sync_seq),
      mutationId: row.mutation_id,
      deviceId: row.device_id,
      entityType: row.entity_type,
      entityId: row.entity_id,
      operation: row.operation,
      version: row.version,
      payload: row.payload,
      occurredAt: row.occurred_at
    }))
    }
  };
}
