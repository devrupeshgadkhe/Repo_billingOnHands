/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import type { DatabaseState } from "../types.js";
import {
  CLIENT_ID_PATTERN,
  DEVICE_ID_PATTERN,
  computeSnapshotEntityCounts,
  sha256Hex
} from "./cloud/syncService.ts";

export type LocalPlanTier = "local" | "remote" | "remote_enterprise";
export type LocalMigrationStatus = "not_started" | "ready" | "in_progress" | "completed" | "failed";

export interface LocalCloudSyncConfig {
  clientId: string;
  deviceId: string;
  deviceName: string;
  planTier: LocalPlanTier;
  cloudSyncEnabled: boolean;
  subscriptionStatus: "inactive" | "active" | "grace" | "suspended" | "cancelled";
  migrationStatus: LocalMigrationStatus;
  cloudApiBaseUrl: string;
  tenantId: string;
  shopId: string;
  lastSyncedSeq: number;
  lastBootstrapAt: string | null;
  lastBootstrapChecksum: string | null;
  updatedAt: string;
}

export interface LocalOutboxEntry {
  mutationId: string;
  clientId: string;
  deviceId: string;
  entityType: string;
  entityId: string;
  operation: "upsert" | "post" | "void" | "adjust" | "bootstrap";
  baseVersion: number | null;
  payload: Record<string, unknown>;
  payloadHash: string;
  clientTimestamp: string;
  status: "pending" | "synced" | "conflict" | "rejected";
  syncSeq: number | null;
  errorCode: string | null;
}

export interface CloudMigrationValidationResult {
  ready: boolean;
  blockers: string[];
  warnings: string[];
  entityCounts: Record<string, number>;
  sourceChecksum: string;
  estimatedPayloadBytes: number;
  validatedAt: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveWithinDir(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Invalid path outside data directory.");
  }
  return resolvedTarget;
}

function generateClientId(): string {
  const token = randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  return `BOH-${token}`;
}

function generateDeviceId(): string {
  const token = randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  return `DEV-${token}`;
}

export function isValidCloudEndpointUrl(rawUrl: string): boolean {
  if (!rawUrl) return true; // empty allowed when local/unconfigured
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === "https:") {
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata / private IPv4 ranges on HTTPS endpoints
    if (
      host === "169.254.169.254" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  }
  // Allow loopback HTTP only for local integration testing
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
  ) {
    return true;
  }
  return false;
}

export function readLocalCloudSyncConfig(dbDir: string): LocalCloudSyncConfig {
  const configPath = resolveWithinDir(dbDir, "cloud-sync-config.json");
  try {
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf8")) as Partial<LocalCloudSyncConfig>;
      const planTier: LocalPlanTier =
        parsed.planTier === "remote" || parsed.planTier === "remote_enterprise"
          ? parsed.planTier
          : "local";
      const cloudSyncEnabled = planTier !== "local" && Boolean(parsed.cloudSyncEnabled);
      return {
        clientId:
          typeof parsed.clientId === "string" && CLIENT_ID_PATTERN.test(parsed.clientId)
            ? parsed.clientId
            : generateClientId(),
        deviceId:
          typeof parsed.deviceId === "string" && DEVICE_ID_PATTERN.test(parsed.deviceId)
            ? parsed.deviceId
            : generateDeviceId(),
        deviceName:
          typeof parsed.deviceName === "string" && parsed.deviceName.trim()
            ? parsed.deviceName.trim().slice(0, 100)
            : "Primary Store Terminal",
        planTier,
        cloudSyncEnabled,
        subscriptionStatus:
          parsed.subscriptionStatus &&
          ["inactive", "active", "grace", "suspended", "cancelled"].includes(parsed.subscriptionStatus)
            ? parsed.subscriptionStatus
            : cloudSyncEnabled
              ? "active"
              : "inactive",
        migrationStatus:
          parsed.migrationStatus &&
          ["not_started", "ready", "in_progress", "completed", "failed"].includes(parsed.migrationStatus)
            ? parsed.migrationStatus
            : "not_started",
        cloudApiBaseUrl: typeof parsed.cloudApiBaseUrl === "string" ? parsed.cloudApiBaseUrl : "",
        tenantId: typeof parsed.tenantId === "string" && UUID_PATTERN.test(parsed.tenantId) ? parsed.tenantId : "",
        shopId: typeof parsed.shopId === "string" && UUID_PATTERN.test(parsed.shopId) ? parsed.shopId : "",
        lastSyncedSeq: Number.isSafeInteger(parsed.lastSyncedSeq) && Number(parsed.lastSyncedSeq) >= 0 ? Number(parsed.lastSyncedSeq) : 0,
        lastBootstrapAt: typeof parsed.lastBootstrapAt === "string" ? parsed.lastBootstrapAt : null,
        lastBootstrapChecksum: typeof parsed.lastBootstrapChecksum === "string" ? parsed.lastBootstrapChecksum : null,
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString()
      };
    }
  } catch (err) {
    console.warn("[CloudSyncReadiness] Unable to parse cloud-sync-config.json, initializing defaults:", err);
  }

  const initial: LocalCloudSyncConfig = {
    clientId: generateClientId(),
    deviceId: generateDeviceId(),
    deviceName: "Primary Store Terminal",
    planTier: "local",
    cloudSyncEnabled: false,
    subscriptionStatus: "inactive",
    migrationStatus: "not_started",
    cloudApiBaseUrl: process.env.BOH_CLOUD_API_BASE_URL?.trim() || "",
    tenantId: "",
    shopId: "",
    lastSyncedSeq: 0,
    lastBootstrapAt: null,
    lastBootstrapChecksum: null,
    updatedAt: new Date().toISOString()
  };

  writeLocalCloudSyncConfig(dbDir, initial);
  return initial;
}

export function writeLocalCloudSyncConfig(dbDir: string, config: LocalCloudSyncConfig): LocalCloudSyncConfig {
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const normalized: LocalCloudSyncConfig = {
    ...config,
    cloudSyncEnabled:
      config.planTier !== "local" &&
      Boolean(config.cloudSyncEnabled) &&
      ["active", "grace"].includes(config.subscriptionStatus),
    updatedAt: new Date().toISOString()
  };
  const configPath = resolveWithinDir(dbDir, "cloud-sync-config.json");
  fs.writeFileSync(configPath, JSON.stringify(normalized, null, 2), "utf8");
  return normalized;
}

export function readLocalOutbox(dbDir: string): LocalOutboxEntry[] {
  const outboxPath = resolveWithinDir(dbDir, "sync-outbox.json");
  try {
    if (!fs.existsSync(outboxPath)) return [];
    const parsed = JSON.parse(fs.readFileSync(outboxPath, "utf8"));
    return Array.isArray(parsed) ? (parsed as LocalOutboxEntry[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalOutbox(dbDir: string, entries: LocalOutboxEntry[]): void {
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const outboxPath = resolveWithinDir(dbDir, "sync-outbox.json");
  fs.writeFileSync(outboxPath, JSON.stringify(entries, null, 2), "utf8");
}

/**
 * Only records outbox mutations when this client has an active Remote Cloud Plan.
 * Local-only tenants keep zero sync outbox backlog and zero cloud state.
 */
export function recordLocalWriteOutboxIfRemote(
  dbDir: string,
  db: DatabaseState
): LocalOutboxEntry | null {
  const config = readLocalCloudSyncConfig(dbDir);
  if (!config.cloudSyncEnabled || config.planTier === "local") {
    return null;
  }

  const counts = computeSnapshotEntityCounts(db as unknown as Record<string, unknown>);
  const snapshotDigest = sha256Hex({ business: db.business, counts });
  const existing = readLocalOutbox(dbDir);
  const last = existing[existing.length - 1];
  if (last && last.status === "pending" && last.payloadHash === snapshotDigest) {
    return null;
  }

  const entry: LocalOutboxEntry = {
    mutationId: randomUUID().replace(/-/g, ""),
    clientId: config.clientId,
    deviceId: config.deviceId,
    entityType: "store_state_delta",
    entityId: config.shopId || config.clientId,
    operation: "upsert",
    baseVersion: null,
    payload: {
      businessName: db.business?.name || "",
      businessType: db.business?.businessType || "general",
      entityCounts: counts,
      checksum: createHash("sha256").update(JSON.stringify(db)).digest("hex")
    },
    payloadHash: snapshotDigest,
    clientTimestamp: new Date().toISOString(),
    status: "pending",
    syncSeq: null,
    errorCode: null
  };

  existing.push(entry);
  // Keep bounded history of synced entries while preserving all pending/conflict records
  const bounded = existing.filter((item, idx) =>
    item.status !== "synced" || idx >= existing.length - 200
  );
  writeLocalOutbox(dbDir, bounded);
  return entry;
}

export function validateDatabaseForCloudMigration(db: DatabaseState): CloudMigrationValidationResult {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (!db || typeof db !== "object") {
    blockers.push("Local database payload is missing or corrupted.");
  }

  if (!db?.business?.name?.trim()) {
    blockers.push("Business profile name is required before cloud migration.");
  }
  if (!db?.business?.businessType) {
    blockers.push("Business type is not set.");
  }

  const checkDuplicateIds = (label: string, rows: Array<{ id?: string }> | undefined) => {
    if (!Array.isArray(rows)) return;
    const seen = new Set<string>();
    for (const row of rows) {
      const id = String(row?.id || "").trim();
      if (!id) {
        blockers.push(`${label} contains a record without an id.`);
        return;
      }
      if (seen.has(id)) {
        blockers.push(`${label} contains duplicate id "${id}".`);
        return;
      }
      seen.add(id);
    }
  };

  checkDuplicateIds("Items", db.items);
  checkDuplicateIds("Parties", db.parties);
  checkDuplicateIds("Invoices", db.invoices);
  checkDuplicateIds("Transactions", db.transactions);
  checkDuplicateIds("Service Jobs", db.serviceJobs);

  if (db.liquorShop) {
    checkDuplicateIds("Liquor Products", db.liquorShop.products);
    checkDuplicateIds("Liquor Suppliers", db.liquorShop.suppliers);
    checkDuplicateIds("Liquor Purchases", db.liquorShop.purchases);
    checkDuplicateIds("Liquor Counter Sales", db.liquorShop.counterSales);
    checkDuplicateIds("Liquor Wholesale Sales", db.liquorShop.wholesaleSales);
    checkDuplicateIds("Liquor Daily Closings", db.liquorShop.dailyClosings);

    const negProducts = (db.liquorShop.products || []).filter(p => Number(p.stockBottles || 0) < 0);
    if (negProducts.length > 0) {
      warnings.push(`${negProducts.length} liquor product(s) currently have negative stock; reconcile before finalizing cloud closing.`);
    }
  }

  const negItems = (db.items || []).filter(i => Number(i.stockQuantity || 0) < 0);
  if (negItems.length > 0) {
    warnings.push(`${negItems.length} catalog item(s) have negative stock quantity.`);
  }

  const sanitizedSnapshot = sanitizeDatabaseForCloudSnapshot(db);
  const entityCounts = computeSnapshotEntityCounts(sanitizedSnapshot);
  const serialized = JSON.stringify(sanitizedSnapshot);
  const sourceChecksum = sha256Hex(sanitizedSnapshot);

  return {
    ready: blockers.length === 0,
    blockers,
    warnings,
    entityCounts,
    sourceChecksum,
    estimatedPayloadBytes: Buffer.byteLength(serialized, "utf8"),
    validatedAt: new Date().toISOString()
  };
}

/**
 * Strips local plaintext credentials/tokens so local-only passwords are never
 * uploaded directly to the cloud PostgreSQL store; cloud accounts use Argon2id.
 */
export function sanitizeDatabaseForCloudSnapshot(db: DatabaseState): Record<string, unknown> {
  const { users: _omittedUsers, ...rest } = db as DatabaseState & Record<string, unknown>;
  return {
    ...rest,
    userDirectoryCount: Array.isArray(db.users) ? db.users.length : 0
  };
}

export function buildBootstrapMigrationPackage(dbDir: string, db: DatabaseState) {
  const config = readLocalCloudSyncConfig(dbDir);
  const validation = validateDatabaseForCloudMigration(db);
  const snapshot = sanitizeDatabaseForCloudSnapshot(db);
  return {
    config,
    validation,
    bootstrapPayload: {
      clientId: config.clientId,
      deviceId: config.deviceId,
      deviceName: config.deviceName,
      platform: "desktop" as const,
      sourceChecksum: validation.sourceChecksum,
      expectedCounts: validation.entityCounts,
      snapshot
    }
  };
}

export function createLocalSyncReadinessRouter(
  getDb: () => DatabaseState,
  getDbDir: () => string
) {
  const router = Router();

  router.get("/status", (_req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const outbox = readLocalOutbox(dbDir);
    const validation = validateDatabaseForCloudMigration(getDb());
    res.json({
      ...config,
      eligibleForCloudSync: config.cloudSyncEnabled && ["active", "grace"].includes(config.subscriptionStatus),
      outboxPendingCount: outbox.filter(e => e.status === "pending").length,
      outboxConflictCount: outbox.filter(e => e.status === "conflict" || e.status === "rejected").length,
      outboxTotalCount: outbox.length,
      validation
    });
  });

  router.post("/validate", (_req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const validation = validateDatabaseForCloudMigration(getDb());
    if (validation.ready && config.migrationStatus === "not_started") {
      writeLocalCloudSyncConfig(dbDir, { ...config, migrationStatus: "ready" });
    }
    res.json({
      clientId: config.clientId,
      deviceId: config.deviceId,
      planTier: config.planTier,
      cloudSyncEnabled: config.cloudSyncEnabled,
      validation
    });
  });

  router.post("/subscription", (req, res) => {
    const dbDir = getDbDir();
    const current = readLocalCloudSyncConfig(dbDir);
    const body = (req.body || {}) as Record<string, unknown>;

    const planTier: LocalPlanTier =
      body.planTier === "remote" || body.planTier === "remote_enterprise"
        ? body.planTier
        : body.planTier === "local"
          ? "local"
          : current.planTier;

    const subscriptionStatus =
      typeof body.subscriptionStatus === "string" &&
      ["inactive", "active", "grace", "suspended", "cancelled"].includes(body.subscriptionStatus)
        ? (body.subscriptionStatus as LocalCloudSyncConfig["subscriptionStatus"])
        : planTier === "local"
          ? "inactive"
          : "active";

    const cloudApiBaseUrl =
      typeof body.cloudApiBaseUrl === "string" ? body.cloudApiBaseUrl.trim() : current.cloudApiBaseUrl;
    if (!isValidCloudEndpointUrl(cloudApiBaseUrl)) {
      res.status(400).json({ error: "Cloud API endpoint URL must use HTTPS (or localhost for local test)." });
      return;
    }

    const clientId =
      typeof body.clientId === "string" && body.clientId.trim()
        ? body.clientId.trim()
        : current.clientId;
    if (!CLIENT_ID_PATTERN.test(clientId)) {
      res.status(400).json({ error: "clientId format is invalid." });
      return;
    }

    const tenantId =
      typeof body.tenantId === "string" ? body.tenantId.trim() : current.tenantId;
    const shopId =
      typeof body.shopId === "string" ? body.shopId.trim() : current.shopId;
    if (tenantId && !UUID_PATTERN.test(tenantId)) {
      res.status(400).json({ error: "tenantId must be a valid UUID." });
      return;
    }
    if (shopId && !UUID_PATTERN.test(shopId)) {
      res.status(400).json({ error: "shopId must be a valid UUID." });
      return;
    }

    const requestedSyncEnabled =
      body.cloudSyncEnabled !== undefined ? Boolean(body.cloudSyncEnabled) : planTier !== "local";

    const updated = writeLocalCloudSyncConfig(dbDir, {
      ...current,
      clientId,
      deviceName:
        typeof body.deviceName === "string" && body.deviceName.trim()
          ? body.deviceName.trim().slice(0, 100)
          : current.deviceName,
      planTier,
      subscriptionStatus,
      cloudSyncEnabled: planTier !== "local" && requestedSyncEnabled && ["active", "grace"].includes(subscriptionStatus),
      cloudApiBaseUrl,
      tenantId,
      shopId
    });

    res.json({ config: updated });
  });

  router.get("/outbox", (_req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const outbox = readLocalOutbox(dbDir);
    res.json({
      clientId: config.clientId,
      cloudSyncEnabled: config.cloudSyncEnabled,
      entries: outbox
    });
  });

  router.post("/bootstrap-package", (req, res) => {
    const dbDir = getDbDir();
    const pkg = buildBootstrapMigrationPackage(dbDir, getDb());
    if (!pkg.config.cloudSyncEnabled || pkg.config.planTier === "local") {
      res.status(403).json({
        error: "Cloud migration requires an active Remote Cloud Plan subscription. Local-only tenants stay strictly on local storage.",
        code: "REMOTE_SUBSCRIPTION_REQUIRED",
        validation: pkg.validation
      });
      return;
    }
    if (!pkg.validation.ready) {
      res.status(400).json({
        error: "Pre-migration validation found blockers that must be resolved before cloud upload.",
        validation: pkg.validation
      });
      return;
    }
    if (req.body?.markReady === true) {
      writeLocalCloudSyncConfig(dbDir, {
        ...pkg.config,
        migrationStatus: "ready",
        lastBootstrapChecksum: pkg.validation.sourceChecksum
      });
    }
    res.json({
      ready: true,
      validation: pkg.validation,
      bootstrapPayload: pkg.bootstrapPayload
    });
  });

  return router;
}
