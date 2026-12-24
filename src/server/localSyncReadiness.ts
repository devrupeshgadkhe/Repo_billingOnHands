/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from "node:crypto";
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
import { buildLocalSyncInboxReviewPage } from "./localSyncInboxReview.ts";
import {
  computeEntitlementSeal,
  hasConfiguredLicenseSigningSecret,
  verifyActivationToken,
  verifyEntitlementSeal
} from "./licenseService.ts";

export type LocalPlanTier = "local" | "remote" | "remote_enterprise";
export type LocalMigrationStatus = "not_started" | "ready" | "in_progress" | "completed" | "failed";
export type EntitlementSource = "default_local" | "signed_activation_key" | "developer_portal" | "cloud_sync";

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
  lastSyncAttemptAt?: string | null;
  lastSyncError?: string | null;
  licenseKey?: string | null;
  licensedBusinessType?: string | null;
  maxShops?: number;
  maxDevices?: number;
  expiresAt?: string | null;
  entitlementSource?: EntitlementSource;
  entitlementSig?: string | null;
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
  /** Last authoritative entity version returned by Cloud after a successful push. */
  serverVersion?: number | null;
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

/**
 * Resolve the initial delta-pull cursor from the bootstrap API response.
 * Only the nested bootstrap.syncSeq is authoritative; a push acknowledgement
 * must never advance this cursor because other devices' changes may be earlier.
 */
export function resolveBootstrapSyncCursor(
  currentSeq: number,
  response: { bootstrap?: { syncSeq?: unknown } } | null | undefined
): number {
  const safeCurrent = Number.isSafeInteger(currentSeq) && currentSeq >= 0 ? currentSeq : 0;
  const bootstrapSeq = response?.bootstrap?.syncSeq;
  if (typeof bootstrapSeq !== "number" || !Number.isSafeInteger(bootstrapSeq) || bootstrapSeq < 0) {
    return safeCurrent;
  }
  return Math.max(safeCurrent, bootstrapSeq);
}

export interface CloudSyncPullChange {
  syncSeq: number;
  mutationId: string | null;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  operation: "upsert" | "post" | "void" | "adjust" | "bootstrap";
  version: number;
  payload: Record<string, unknown>;
  occurredAt: string;
}

export interface CloudSyncPullBatchResult {
  valid: boolean;
  changes: CloudSyncPullChange[];
  nextSeq: number;
  hasMore: boolean;
  errorCode: string | null;
}

export interface LocalSyncInboxEntry extends CloudSyncPullChange {
  payloadHash: string;
  receivedAt: string;
  status: "pending";
}

const MAX_PULL_PAGE_BYTES = 20 * 1024 * 1024;
const MAX_LOCAL_SYNC_INBOX_ENTRIES = 5000;
const MAX_LOCAL_SYNC_INBOX_BYTES = 50 * 1024 * 1024;
const MAX_LOCAL_SYNC_OUTBOX_ENTRIES = 5000;
const MAX_LOCAL_SYNC_OUTBOX_BYTES = 25 * 1024 * 1024;


/**
 * Validate an entire cloud pull page before the caller mutates local JSON.
 * The cursor advances only to the last validated row, never to an untrusted
 * response-level latestSeq. A malformed page is rejected atomically.
 */
export function validateCloudSyncPullBatch(
  currentSeq: number,
  response: unknown,
  maxChanges = 100
): CloudSyncPullBatchResult {
  const safeCurrent = Number.isSafeInteger(currentSeq) && currentSeq >= 0 ? currentSeq : 0;
  const invalid = (errorCode: string): CloudSyncPullBatchResult => ({
    valid: false,
    changes: [],
    nextSeq: safeCurrent,
    hasMore: false,
    errorCode
  });

  if (!Number.isSafeInteger(maxChanges) || maxChanges < 1 || maxChanges > 500) {
    return invalid("INVALID_PULL_LIMIT");
  }
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return invalid("INVALID_PULL_RESPONSE");
  }

  const body = response as Record<string, unknown>;
  if (
    (body.afterSeq !== undefined && body.afterSeq !== safeCurrent) ||
    !Array.isArray(body.changes) ||
    typeof body.hasMore !== "boolean"
  ) {
    return invalid("INVALID_PULL_RESPONSE");
  }
  if (body.changes.length > maxChanges) {
    return invalid("PULL_BATCH_TOO_LARGE");
  }
  try {
    if (Buffer.byteLength(JSON.stringify(body.changes), "utf8") > MAX_PULL_PAGE_BYTES) {
      return invalid("PULL_BATCH_TOO_LARGE");
    }
  } catch {
    return invalid("INVALID_PULL_RESPONSE");
  }

  const allowedOperations = new Set(["upsert", "post", "void", "adjust", "bootstrap"]);
  const changes: CloudSyncPullChange[] = [];
  let previousSeq = safeCurrent;

  for (const candidate of body.changes) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      return invalid("INVALID_PULL_CHANGE");
    }
    const row = candidate as Record<string, unknown>;
    if (
      typeof row.syncSeq !== "number" ||
      !Number.isSafeInteger(row.syncSeq) ||
      row.syncSeq <= previousSeq ||
      (row.mutationId !== null && typeof row.mutationId !== "string") ||
      (row.deviceId !== null && typeof row.deviceId !== "string") ||
      typeof row.entityType !== "string" ||
      !/^[a-z][a-z0-9_.-]{0,79}$/.test(row.entityType) ||
      typeof row.entityId !== "string" ||
      !row.entityId.trim() ||
      row.entityId.length > 120 ||
      /[\u0000-\u001f\u007f]/.test(row.entityId) ||
      (row.mutationId !== null && (typeof row.mutationId !== "string" || !row.mutationId.trim() || row.mutationId.length > 128)) ||
      (row.deviceId !== null && (typeof row.deviceId !== "string" || !DEVICE_ID_PATTERN.test(row.deviceId))) ||
      typeof row.operation !== "string" ||
      !allowedOperations.has(row.operation) ||
      typeof row.version !== "number" ||
      !Number.isSafeInteger(row.version) ||
      row.version < 0 ||
      !row.payload ||
      typeof row.payload !== "object" ||
      Array.isArray(row.payload) ||
      typeof row.occurredAt !== "string" ||
      !Number.isFinite(Date.parse(row.occurredAt))
    ) {
      return invalid("INVALID_PULL_CHANGE");
    }

    changes.push({
      syncSeq: row.syncSeq,
      mutationId: row.mutationId as string | null,
      deviceId: row.deviceId as string | null,
      entityType: row.entityType,
      entityId: row.entityId,
      operation: row.operation as CloudSyncPullChange["operation"],
      version: row.version,
      payload: row.payload as Record<string, unknown>,
      occurredAt: row.occurredAt
    });
    previousSeq = row.syncSeq;
  }

  const expectedLatest = changes.length > 0 ? previousSeq : safeCurrent;
  if (
    typeof body.latestSeq !== "number" ||
    !Number.isSafeInteger(body.latestSeq) ||
    body.latestSeq !== expectedLatest ||
    (body.hasMore === true && changes.length === 0)
  ) {
    return invalid("INVALID_PULL_CURSOR");
  }

  return {
    valid: true,
    changes,
    nextSeq: expectedLatest,
    hasMore: body.hasMore,
    errorCode: null
  };
}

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
      const rawPlanTier: LocalPlanTier =
        parsed.planTier === "remote" || parsed.planTier === "remote_enterprise"
          ? parsed.planTier
          : "local";
      const rawStatus: LocalCloudSyncConfig["subscriptionStatus"] =
        parsed.subscriptionStatus &&
        ["inactive", "active", "grace", "suspended", "cancelled"].includes(parsed.subscriptionStatus)
          ? parsed.subscriptionStatus
          : rawPlanTier !== "local"
            ? "active"
            : "inactive";
      const clientId =
        typeof parsed.clientId === "string" && CLIENT_ID_PATTERN.test(parsed.clientId)
          ? parsed.clientId
          : generateClientId();
      const tenantId = typeof parsed.tenantId === "string" && UUID_PATTERN.test(parsed.tenantId) ? parsed.tenantId : "";
      const shopId = typeof parsed.shopId === "string" && UUID_PATTERN.test(parsed.shopId) ? parsed.shopId : "";
      const maxShops = Number.isInteger(parsed.maxShops) && Number(parsed.maxShops) > 0 ? Number(parsed.maxShops) : 1;
      const maxDevices = Number.isInteger(parsed.maxDevices) && Number(parsed.maxDevices) > 0 ? Number(parsed.maxDevices) : 3;
      const licensedBusinessType =
        typeof parsed.licensedBusinessType === "string" && parsed.licensedBusinessType.trim()
          ? parsed.licensedBusinessType.trim()
          : null;

      // Enforce tamper protection when persistent signing secret is configured
      let planTier: LocalPlanTier = rawPlanTier;
      let subscriptionStatus = rawStatus;
      let entitlementSource: EntitlementSource =
        parsed.entitlementSource === "signed_activation_key" ||
        parsed.entitlementSource === "developer_portal" ||
        parsed.entitlementSource === "cloud_sync"
          ? parsed.entitlementSource
          : "default_local";

      if (planTier !== "local" && hasConfiguredLicenseSigningSecret()) {
        const sealOk = verifyEntitlementSeal(
          {
            clientId,
            tenantId,
            shopId,
            planTier: rawPlanTier,
            subscriptionStatus: rawStatus,
            licensedBusinessType,
            maxShops,
            maxDevices
          },
          parsed.entitlementSig
        );
        if (!sealOk) {
          planTier = "local";
          subscriptionStatus = "inactive";
          entitlementSource = "default_local";
        }
      }

      const cloudSyncEnabled =
        planTier !== "local" &&
        Boolean(parsed.cloudSyncEnabled) &&
        ["active", "grace"].includes(subscriptionStatus);

      return {
        clientId,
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
        subscriptionStatus,
        migrationStatus:
          parsed.migrationStatus &&
          ["not_started", "ready", "in_progress", "completed", "failed"].includes(parsed.migrationStatus)
            ? parsed.migrationStatus
            : "not_started",
        cloudApiBaseUrl: typeof parsed.cloudApiBaseUrl === "string" ? parsed.cloudApiBaseUrl : "",
        tenantId,
        shopId,
        lastSyncedSeq: Number.isSafeInteger(parsed.lastSyncedSeq) && Number(parsed.lastSyncedSeq) >= 0 ? Number(parsed.lastSyncedSeq) : 0,
        lastBootstrapAt: typeof parsed.lastBootstrapAt === "string" ? parsed.lastBootstrapAt : null,
        lastBootstrapChecksum: typeof parsed.lastBootstrapChecksum === "string" ? parsed.lastBootstrapChecksum : null,
        lastSyncAttemptAt: typeof parsed.lastSyncAttemptAt === "string" ? parsed.lastSyncAttemptAt : null,
        lastSyncError: typeof parsed.lastSyncError === "string" ? parsed.lastSyncError : null,
        licenseKey: typeof parsed.licenseKey === "string" ? parsed.licenseKey : null,
        licensedBusinessType,
        maxShops,
        maxDevices,
        expiresAt: typeof parsed.expiresAt === "string" ? parsed.expiresAt : null,
        entitlementSource,
        entitlementSig: typeof parsed.entitlementSig === "string" ? parsed.entitlementSig : null,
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
    lastSyncAttemptAt: null,
    lastSyncError: null,
    licenseKey: null,
    licensedBusinessType: null,
    maxShops: 1,
    maxDevices: 3,
    expiresAt: null,
    entitlementSource: "default_local",
    entitlementSig: null,
    updatedAt: new Date().toISOString()
  };

  writeLocalCloudSyncConfig(dbDir, initial);
  return initial;
}

export function writeLocalCloudSyncConfig(dbDir: string, config: LocalCloudSyncConfig): LocalCloudSyncConfig {
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const cloudSyncEnabled =
    config.planTier !== "local" &&
    Boolean(config.cloudSyncEnabled) &&
    ["active", "grace"].includes(config.subscriptionStatus);

  const normalized: LocalCloudSyncConfig = {
    ...config,
    cloudSyncEnabled,
    maxShops: config.maxShops || 1,
    maxDevices: config.maxDevices || 3,
    entitlementSource: config.entitlementSource || "default_local",
    entitlementSig: computeEntitlementSeal({
      clientId: config.clientId,
      tenantId: config.tenantId,
      shopId: config.shopId,
      planTier: config.planTier,
      subscriptionStatus: config.subscriptionStatus,
      licensedBusinessType: config.licensedBusinessType || null,
      maxShops: config.maxShops || 1,
      maxDevices: config.maxDevices || 3
    }),
    updatedAt: new Date().toISOString()
  };
  const configPath = resolveWithinDir(dbDir, "cloud-sync-config.json");
  fs.writeFileSync(configPath, JSON.stringify(normalized, null, 2), "utf8");
  return normalized;
}

export function applyEntitlementToLocalConfig(
  dbDir: string,
  params: {
    clientId?: string;
    tenantId?: string;
    shopId?: string;
    cloudApiBaseUrl?: string;
    planTier: LocalPlanTier;
    subscriptionStatus: LocalCloudSyncConfig["subscriptionStatus"];
    licenseKey?: string | null;
    licensedBusinessType?: string | null;
    maxShops?: number;
    maxDevices?: number;
    expiresAt?: string | null;
    entitlementSource: EntitlementSource;
  }
): LocalCloudSyncConfig {
  const current = readLocalCloudSyncConfig(dbDir);
  const nextClientId =
    params.clientId && CLIENT_ID_PATTERN.test(params.clientId) ? params.clientId : current.clientId;
  const nextTenantId =
    params.tenantId !== undefined
      ? UUID_PATTERN.test(params.tenantId) ? params.tenantId : current.tenantId
      : current.tenantId;
  const nextShopId =
    params.shopId !== undefined
      ? UUID_PATTERN.test(params.shopId) ? params.shopId : current.shopId
      : current.shopId;
  const nextBaseUrl =
    params.cloudApiBaseUrl !== undefined && isValidCloudEndpointUrl(params.cloudApiBaseUrl)
      ? params.cloudApiBaseUrl.replace(/\/+$/, "")
      : current.cloudApiBaseUrl;

  return writeLocalCloudSyncConfig(dbDir, {
    ...current,
    clientId: nextClientId,
    tenantId: nextTenantId,
    shopId: nextShopId,
    cloudApiBaseUrl: nextBaseUrl,
    planTier: params.planTier,
    subscriptionStatus: params.subscriptionStatus,
    cloudSyncEnabled:
      params.planTier !== "local" && ["active", "grace"].includes(params.subscriptionStatus),
    licenseKey: params.licenseKey !== undefined ? params.licenseKey : current.licenseKey,
    licensedBusinessType:
      params.licensedBusinessType !== undefined ? params.licensedBusinessType : current.licensedBusinessType,
    maxShops: params.maxShops ?? current.maxShops ?? 1,
    maxDevices: params.maxDevices ?? current.maxDevices ?? 3,
    expiresAt: params.expiresAt !== undefined ? params.expiresAt : current.expiresAt,
    entitlementSource: params.entitlementSource
  });
}

/**
 * Local outbox corruption must never be interpreted as an empty queue:
 * restore and sync callers rely on this reader as a data-loss safety gate.
 */
function validateLocalOutboxEntries(value: unknown): LocalOutboxEntry[] {
  if (!Array.isArray(value) || value.length > MAX_LOCAL_SYNC_OUTBOX_ENTRIES) {
    throw new Error("Local cloud sync outbox has an invalid structure or exceeds its safety limit.");
  }
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Local cloud sync outbox contains an invalid entry.");
    }
    const row = entry as Record<string, unknown>;
    const validSyncSeq = row.syncSeq === null ||
      (Number.isSafeInteger(row.syncSeq) && Number(row.syncSeq) >= 1);
    if (
      typeof row.mutationId !== "string" || !/^[A-Za-z0-9._:-]{16,128}$/.test(row.mutationId) ||
      typeof row.clientId !== "string" || !CLIENT_ID_PATTERN.test(row.clientId) ||
      typeof row.deviceId !== "string" || !DEVICE_ID_PATTERN.test(row.deviceId) ||
      typeof row.entityType !== "string" || !/^[a-z][a-z0-9_.-]{0,79}$/.test(row.entityType) ||
      typeof row.entityId !== "string" || !row.entityId.trim() || row.entityId.length > 120 ||
      /[\u0000-\u001f\u007f]/.test(row.entityId) ||
      !["upsert", "post", "void", "adjust", "bootstrap"].includes(String(row.operation)) ||
      !(row.baseVersion === null || (Number.isSafeInteger(row.baseVersion) && Number(row.baseVersion) >= 0)) ||
      !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload) ||
      typeof row.payloadHash !== "string" || !/^[a-f0-9]{64}$/i.test(row.payloadHash) ||
      typeof row.clientTimestamp !== "string" || !Number.isFinite(Date.parse(row.clientTimestamp)) ||
      !["pending", "synced", "conflict", "rejected"].includes(String(row.status)) ||
      !validSyncSeq ||
      !(row.errorCode === null || (typeof row.errorCode === "string" && row.errorCode.length <= 100)) ||
      !(row.serverVersion === undefined || row.serverVersion === null || (Number.isSafeInteger(row.serverVersion) && Number(row.serverVersion) >= 0))
    ) {
      throw new Error("Local cloud sync outbox contains an invalid entry.");
    }
  }
  return value as LocalOutboxEntry[];
}

export function readLocalOutbox(dbDir: string): LocalOutboxEntry[] {
  const outboxPath = resolveWithinDir(dbDir, "sync-outbox.json");
  let raw: string;
  try {
    const stats = fs.lstatSync(outboxPath);
    if (!stats.isFile() || stats.size > MAX_LOCAL_SYNC_OUTBOX_BYTES) {
      throw new Error("Local cloud sync outbox is not a regular file or exceeds its safety limit.");
    }
    raw = fs.readFileSync(outboxPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
    throw new Error("Local cloud sync outbox cannot be read; cloud sync and snapshot restore are blocked.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Local cloud sync outbox is corrupt; cloud sync and snapshot restore are blocked.");
  }
  return validateLocalOutboxEntries(parsed);
}

export function writeLocalOutbox(dbDir: string, entries: LocalOutboxEntry[]): void {
  const validated = validateLocalOutboxEntries(entries);
  const serialized = JSON.stringify(validated, null, 2);
  if (Buffer.byteLength(serialized, "utf8") > MAX_LOCAL_SYNC_OUTBOX_BYTES) {
    throw new Error("Local cloud sync outbox reached its 25 MB safety limit.");
  }
  fs.mkdirSync(dbDir, { recursive: true, mode: 0o700 });
  const outboxPath = resolveWithinDir(dbDir, "sync-outbox.json");
  const temporaryPath = `${outboxPath}.${process.pid}.${randomUUID().replace(/-/g, "")}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, serialized, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temporaryPath, outboxPath);
  } finally {
    if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath, { force: true });
  }
}

/**
 * Remote changes are durably staged for review; they are deliberately NOT
 * merged into the live business database until entity-specific conflict and
 * accounting rules are implemented and verified.
 */
export function readLocalSyncInbox(dbDir: string): LocalSyncInboxEntry[] {
  const inboxPath = resolveWithinDir(dbDir, "sync-inbox.json");
  let stats: fs.Stats;
  try {
    stats = fs.lstatSync(inboxPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
    throw new Error("Local cloud sync inbox cannot be read; pull is blocked until it is repaired.");
  }
  if (!stats.isFile() || stats.size > MAX_LOCAL_SYNC_INBOX_BYTES) {
    throw new Error("Local cloud sync inbox is not a regular file or exceeds its 50 MB safety limit.");
  }
  let raw: string;
  try {
    raw = fs.readFileSync(inboxPath, "utf8");
  } catch {
    throw new Error("Local cloud sync inbox cannot be read; pull is blocked until it is repaired.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Local cloud sync inbox is corrupt; pull is blocked until it is repaired.");
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_LOCAL_SYNC_INBOX_ENTRIES) {
    throw new Error("Local cloud sync inbox has an invalid structure or exceeds its safety limit.");
  }
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Local cloud sync inbox contains an invalid entry.");
    }
    const row = entry as Record<string, unknown>;
    if (!Number.isSafeInteger(row.syncSeq) || Number(row.syncSeq) < 1 ||
        (row.mutationId !== null && (typeof row.mutationId !== "string" || !row.mutationId.trim() || row.mutationId.length > 128)) ||
        (row.deviceId !== null && (typeof row.deviceId !== "string" || !DEVICE_ID_PATTERN.test(row.deviceId))) ||
        typeof row.entityType !== "string" || !/^[a-z][a-z0-9_.-]{0,79}$/.test(row.entityType) ||
        typeof row.entityId !== "string" || !row.entityId.trim() || row.entityId.length > 120 ||
        /[\u0000-\u001f\u007f]/.test(row.entityId) ||
        !["upsert", "post", "void", "adjust", "bootstrap"].includes(String(row.operation)) ||
        !Number.isSafeInteger(row.version) || Number(row.version) < 0 ||
        !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload) ||
        typeof row.occurredAt !== "string" || !Number.isFinite(Date.parse(row.occurredAt)) ||
        typeof row.payloadHash !== "string" || !/^[a-f0-9]{64}$/i.test(row.payloadHash) ||
        typeof row.receivedAt !== "string" || !Number.isFinite(Date.parse(row.receivedAt)) ||
        row.status !== "pending") {
      throw new Error("Local cloud sync inbox contains an invalid entry.");
    }
  }
  return parsed as LocalSyncInboxEntry[];
}

export function writeLocalSyncInbox(dbDir: string, entries: LocalSyncInboxEntry[]): void {
  if (entries.length > MAX_LOCAL_SYNC_INBOX_ENTRIES) {
    throw new Error("Local cloud sync inbox reached its 5,000-entry safety limit.");
  }
  const serialized = JSON.stringify(entries, null, 2);
  if (Buffer.byteLength(serialized, "utf8") > MAX_LOCAL_SYNC_INBOX_BYTES) {
    throw new Error("Local cloud sync inbox reached its 50 MB safety limit.");
  }
  fs.mkdirSync(dbDir, { recursive: true, mode: 0o700 });
  const inboxPath = resolveWithinDir(dbDir, "sync-inbox.json");
  const temporaryPath = `${inboxPath}.${process.pid}.${randomUUID().replace(/-/g, "")}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, serialized, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temporaryPath, inboxPath);
  } finally {
    if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath, { force: true });
  }
}

export function stageCloudSyncPullBatch(
  dbDir: string,
  changes: CloudSyncPullChange[],
  receivedAt = new Date().toISOString()
): number {
  if (!Number.isFinite(Date.parse(receivedAt))) {
    throw new Error("A valid inbox receive timestamp is required.");
  }
  const existing = readLocalSyncInbox(dbDir);
  const bySeq = new Map(existing.map(entry => [entry.syncSeq, entry]));
  let added = 0;
  for (const change of changes) {
    const payloadHash = sha256Hex(change);
    const previous = bySeq.get(change.syncSeq);
    if (previous) {
      if (previous.payloadHash !== payloadHash) {
        throw new Error(`Cloud sync sequence ${change.syncSeq} changed content; inbox cursor cannot advance.`);
      }
      continue;
    }
    bySeq.set(change.syncSeq, {
      ...change,
      payloadHash,
      receivedAt,
      status: "pending"
    });
    added++;
  }
  const merged = [...bySeq.values()].sort((a, b) => a.syncSeq - b.syncSeq);
  writeLocalSyncInbox(dbDir, merged);
  return added;
}

/**
 * Only records outbox mutations when this client has an active Remote Cloud Plan.
 * Local-only tenants keep zero sync outbox backlog and zero cloud state.
 */
const TRANSACTIONAL_SYNC_ENTITY_TYPES = new Set([
  "invoice", "misc_transaction", "stock_transfer", "delivery_challan", "kitchen_stock_issue",
  "liquor_purchase", "liquor_counter_sale", "liquor_wholesale_sale", "liquor_return",
  "liquor_payment", "liquor_stock_movement", "liquor_daily_closing", "liquor_audit_log"
]);
const VERSIONED_OUTBOX_ENTITY_TYPES = new Set([
  "business_profile", "settings", "item", "party", "restaurant_table",
  "restaurant_order", "service_job", "liquor_product", "liquor_rate_card"
]);

interface LocalSyncEntityChange {
  entityType: string;
  entityId: string;
  operation: LocalOutboxEntry["operation"];
  payload: Record<string, unknown>;
}

function entityRows(value: unknown, label: string): Map<string, Record<string, unknown>> {
  if (value == null) return new Map();
  if (!Array.isArray(value)) throw new Error(`Local ${label} collection is invalid; cloud sync was not queued.`);
  const result = new Map<string, Record<string, unknown>>();
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new Error(`Local ${label} contains an invalid record; cloud sync was not queued.`);
    }
    const row = candidate as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    if (!id || id.length > 120 || /[\u0000-\u001f\u007f]/.test(id) || result.has(id)) {
      throw new Error(`Local ${label} contains a missing, invalid or duplicate ID; cloud sync was not queued.`);
    }
    result.set(id, row);
  }
  return result;
}

function buildEntityCollectionChanges(
  entityType: string, beforeValue: unknown, afterValue: unknown,
  output: LocalSyncEntityChange[], label: string
): void {
  const before = entityRows(beforeValue, label);
  const after = entityRows(afterValue, label);
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(id);
    const current = after.get(id);
    if (previous && current && sha256Hex(previous) === sha256Hex(current)) continue;
    if (!current) {
      const payload: Record<string, unknown> = { ...previous!, id, deleted: true };
      if (["liquor_purchase", "liquor_counter_sale", "liquor_wholesale_sale", "liquor_return"].includes(entityType)) {
        const date = [payload.businessDate, payload.saleDate, payload.receiptDate, payload.purchaseDate, payload.date]
          .find(value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
        if (typeof date === "string" && payload.businessDate === undefined) payload.businessDate = date;
      }
      output.push({ entityType, entityId: id, operation: "void", payload });
      continue;
    }
    const operation: LocalOutboxEntry["operation"] = TRANSACTIONAL_SYNC_ENTITY_TYPES.has(entityType)
      ? previous ? "adjust" : "post"
      : "upsert";
    const payload = JSON.parse(JSON.stringify(current)) as Record<string, unknown>;
    if (["liquor_purchase", "liquor_counter_sale", "liquor_wholesale_sale", "liquor_return"].includes(entityType)) {
      const date = [payload.businessDate, payload.saleDate, payload.receiptDate, payload.purchaseDate, payload.date]
        .find(value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
      if (typeof date === "string" && payload.businessDate === undefined) payload.businessDate = date;
    }
    output.push({ entityType, entityId: id, operation, payload });
  }
}

function buildLocalSyncEntityChanges(previous: DatabaseState, next: DatabaseState, shopId: string): LocalSyncEntityChange[] {
  const changes: LocalSyncEntityChange[] = [];
  if (sha256Hex(previous.business) !== sha256Hex(next.business)) {
    changes.push({ entityType: "business_profile", entityId: shopId, operation: "upsert",
      payload: JSON.parse(JSON.stringify(next.business)) as Record<string, unknown> });
  }
  const collections: Array<[string, unknown, unknown, string]> = [
    ["item", previous.items, next.items, "items"],
    ["party", previous.parties, next.parties, "parties"],
    ["invoice", previous.invoices, next.invoices, "invoices"],
    ["godown", previous.godowns, next.godowns, "godowns"],
    ["stock_transfer", previous.stockTransfers, next.stockTransfers, "stock transfers"],
    ["offer_scheme", previous.offers, next.offers, "offers"],
    ["delivery_challan", previous.challans, next.challans, "delivery challans"],
    ["misc_transaction", previous.transactions, next.transactions, "transactions"],
    ["restaurant_table", previous.tables, next.tables, "restaurant tables"],
    ["kitchen_stock_issue", previous.kitchenConsumptions, next.kitchenConsumptions, "kitchen stock issues"],
    ["service_job", previous.serviceJobs, next.serviceJobs, "service jobs"]
  ];
  for (const [type, before, after, label] of collections) buildEntityCollectionChanges(type, before, after, changes, label);
  const beforeLiquor = (previous.liquorShop ?? {}) as Partial<NonNullable<DatabaseState["liquorShop"]>>;
  const nextLiquor = (next.liquorShop ?? {}) as Partial<NonNullable<DatabaseState["liquorShop"]>>;
  if (sha256Hex(beforeLiquor.settings ?? null) !== sha256Hex(nextLiquor.settings ?? null) && nextLiquor.settings) {
    changes.push({ entityType: "settings", entityId: shopId, operation: "upsert",
      payload: JSON.parse(JSON.stringify(nextLiquor.settings)) as Record<string, unknown> });
  }
  const liquorCollections: Array<[string, unknown, unknown, string]> = [
    ["liquor_product", beforeLiquor.products, nextLiquor.products, "liquor products"],
    ["liquor_supplier", beforeLiquor.suppliers, nextLiquor.suppliers, "liquor suppliers"],
    ["liquor_purchase", beforeLiquor.purchases, nextLiquor.purchases, "liquor purchases"],
    ["liquor_wholesale_party", beforeLiquor.wholesaleParties, nextLiquor.wholesaleParties, "liquor wholesale parties"],
    ["liquor_rate_card", beforeLiquor.rateCards, nextLiquor.rateCards, "liquor rate cards"],
    ["liquor_rate_override", beforeLiquor.rateOverrides, nextLiquor.rateOverrides, "liquor rate overrides"],
    ["liquor_wholesale_sale", beforeLiquor.wholesaleSales, nextLiquor.wholesaleSales, "liquor wholesale sales"],
    ["liquor_counter_sale", beforeLiquor.counterSales, nextLiquor.counterSales, "liquor counter sales"],
    ["liquor_stock_movement", beforeLiquor.stockMovements, nextLiquor.stockMovements, "liquor stock movements"],
    ["liquor_return", beforeLiquor.returns, nextLiquor.returns, "liquor returns"],
    ["liquor_payment", beforeLiquor.payments, nextLiquor.payments, "liquor payments"],
    ["liquor_daily_closing", beforeLiquor.dailyClosings, nextLiquor.dailyClosings, "liquor daily closings"],
    ["liquor_audit_log", beforeLiquor.auditLogs, nextLiquor.auditLogs, "liquor audit logs"]
  ];
  for (const [type, before, after, label] of liquorCollections) buildEntityCollectionChanges(type, before, after, changes, label);
  return changes;
}

export function selectLocalOutboxBatch(entries: readonly LocalOutboxEntry[], limit = 100): LocalOutboxEntry[] {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("Cloud sync outbox batch limit must be between 1 and 100.");
  const seen = new Set<string>();
  const selected: LocalOutboxEntry[] = [];
  for (const entry of entries) {
    if (entry.status !== "pending") continue;
    const key = `${entry.entityType}:\u0000${entry.entityId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(entry);
    if (selected.length >= limit) break;
  }
  return selected;
}

export function applyLocalOutboxPushResults(
  entries: readonly LocalOutboxEntry[],
  results: readonly { mutationId: string; status: "applied" | "deduplicated" | "conflict" | "rejected"; syncSeq: number | null; errorCode: string | null; version?: number | null }[]
): LocalOutboxEntry[] {
  const resultById = new Map(results.map(result => [result.mutationId, result]));
  const next = entries.map(entry => ({ ...entry }));
  for (let i = 0; i < next.length; i++) {
    const entry = next[i]!;
    const result = resultById.get(entry.mutationId);
    if (!result) continue;
    if ((result.status === "applied" || result.status === "deduplicated") &&
        VERSIONED_OUTBOX_ENTITY_TYPES.has(entry.entityType) &&
        (!Number.isSafeInteger(result.version) || Number(result.version) < 1)) {
      throw new Error(`Cloud did not return an authoritative entity version for ${entry.entityType}/${entry.entityId}; the outbox was not acknowledged locally.`);
    }
    if (result.status === "applied" || result.status === "deduplicated") {
      next[i] = { ...entry, status: "synced", syncSeq: result.syncSeq, errorCode: null,
        serverVersion: Number.isSafeInteger(result.version) ? Number(result.version) : null };
      continue;
    }
    next[i] = { ...entry, status: result.status, syncSeq: result.syncSeq, errorCode: result.errorCode,
      serverVersion: Number.isSafeInteger(result.version) ? Number(result.version) : null };
    for (let j = i + 1; j < next.length; j++) {
      const later = next[j]!;
      if (later.entityType === entry.entityType && later.entityId === entry.entityId && later.status === "pending") {
        next[j] = { ...later, status: "conflict", errorCode: "BLOCKED_BY_PREVIOUS_CONFLICT" };
      }
    }
  }
  return next;
}

export function recordLocalWriteOutboxIfRemote(
  dbDir: string, previousDb: DatabaseState, nextDb: DatabaseState
): LocalOutboxEntry[] {
  const config = readLocalCloudSyncConfig(dbDir);
  if (!config.cloudSyncEnabled || config.planTier === "local" || !config.lastBootstrapAt) return [];
  const existing = readLocalOutbox(dbDir);
  const changes = buildLocalSyncEntityChanges(previousDb, nextDb, config.shopId || config.clientId);
  if (changes.length === 0) return [];
  const appended: LocalOutboxEntry[] = [];
  const now = new Date().toISOString();
  for (const change of changes) {
    const related = existing.filter(entry => entry.entityType === change.entityType && entry.entityId === change.entityId);
    const latest = related[related.length - 1];
    const unresolved = latest && (latest.status === "conflict" || latest.status === "rejected");
    const baseVersion = VERSIONED_OUTBOX_ENTITY_TYPES.has(change.entityType)
      ? unresolved ? latest?.serverVersion ?? latest?.baseVersion ?? 0
        : latest?.status === "pending" ? (latest.baseVersion ?? 0) + 1
          : latest?.serverVersion ?? 0
      : null;
    const entry: LocalOutboxEntry = {
      mutationId: randomUUID().replace(/-/g, ""), clientId: config.clientId, deviceId: config.deviceId,
      entityType: change.entityType, entityId: change.entityId, operation: change.operation, baseVersion,
      payload: change.payload,
      payloadHash: sha256Hex({ entityType: change.entityType, entityId: change.entityId, operation: change.operation, payload: change.payload }),
      clientTimestamp: now, status: unresolved ? "conflict" : "pending", syncSeq: null,
      errorCode: unresolved ? "PREVIOUS_MUTATION_UNRESOLVED" : null, serverVersion: latest?.serverVersion ?? null
    };
    existing.push(entry);
    appended.push(entry);
  }
  const recentSynced = new Set(existing.filter(entry => entry.status === "synced").slice(-200));
  const latestSynced = new Map<string, LocalOutboxEntry>();
  for (const entry of existing) if (entry.status === "synced") latestSynced.set(`${entry.entityType}:\u0000${entry.entityId}`, entry);
  const retained = existing.filter(entry => entry.status !== "synced" || recentSynced.has(entry) ||
    latestSynced.get(`${entry.entityType}:\u0000${entry.entityId}`) === entry);
  writeLocalOutbox(dbDir, retained);
  return appended;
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

function mergeResponseCookies(cookieJar: Map<string, string>, headers: Headers): void {
  const rawSetCookie =
    typeof (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === "function"
      ? (headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : [];
  for (const headerLine of rawSetCookie) {
    const firstPart = headerLine.split(";")[0];
    const sep = firstPart.indexOf("=");
    if (sep > 0) {
      const name = firstPart.slice(0, sep).trim();
      const val = firstPart.slice(sep + 1).trim();
      if (name) cookieJar.set(name, val);
    }
  }
}

function formatCookieHeader(cookieJar: Map<string, string>): string {
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

export interface CloudSnapshotEnvelope {
  snapshot: Record<string, unknown>;
  migrationRunId: string;
  sourceChecksum: string;
  entityCounts: Record<string, number>;
  syncSeq: number;
}

export function validateCloudSnapshotEnvelope(value: unknown): CloudSnapshotEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Cloud snapshot response is not an object.");
  }
  const body = value as Record<string, unknown>;
  const snapshot = body.snapshot;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new Error("Cloud snapshot payload is missing or invalid.");
  }
  if (typeof body.migrationRunId !== "string" || !UUID_PATTERN.test(body.migrationRunId)) {
    throw new Error("Cloud snapshot migration reference is invalid.");
  }
  if (typeof body.sourceChecksum !== "string" || !/^[a-f0-9]{64}$/i.test(body.sourceChecksum)) {
    throw new Error("Cloud snapshot checksum is invalid.");
  }
  if (sha256Hex(snapshot) !== body.sourceChecksum.toLowerCase()) {
    throw new Error("Cloud snapshot checksum verification failed.");
  }
  const computedCounts = computeSnapshotEntityCounts(snapshot as Record<string, unknown>);
  const suppliedCounts = body.entityCounts;
  if (!suppliedCounts || typeof suppliedCounts !== "object" || Array.isArray(suppliedCounts)) {
    throw new Error("Cloud snapshot entity counts are missing.");
  }
  const keys = Object.keys(computedCounts);
  const actualKeys = Object.keys(suppliedCounts);
  if (keys.length !== actualKeys.length || keys.some(key =>
    !Number.isSafeInteger((suppliedCounts as Record<string, unknown>)[key]) ||
    (suppliedCounts as Record<string, unknown>)[key] !== computedCounts[key]
  )) {
    throw new Error("Cloud snapshot entity counts do not match its payload.");
  }
  if (!Number.isSafeInteger(body.syncSeq) || Number(body.syncSeq) < 1) {
    throw new Error("Cloud snapshot sync cursor is invalid.");
  }
  return {
    snapshot: snapshot as Record<string, unknown>,
    migrationRunId: body.migrationRunId,
    sourceChecksum: body.sourceChecksum.toLowerCase(),
    entityCounts: computedCounts,
    syncSeq: Number(body.syncSeq)
  };
}

export interface LocalSyncReadinessOptions {
  isDeveloperAuthorized?: (req: import("express").Request) => string | null;
  onLicenseApplied?: (businessType: string) => void;
  requireAdministration?: import("express").RequestHandler;
  fetchImpl?: typeof fetch;
}

export function createLocalSyncReadinessRouter(
  getDb: () => DatabaseState,
  getDbDir: () => string,
  options: LocalSyncReadinessOptions = {}
) {
  const router = Router();
  let syncInProgress = false;

  const sanitizeConfigForClient = (config: LocalCloudSyncConfig) => {
    const { entitlementSig: _omitted, ...safeConfig } = config;
    return safeConfig;
  };
  const cloudFetch = options.fetchImpl || fetch;
  const requireAdministration: import("express").RequestHandler =
    options.requireAdministration || ((_req, res, _next) => res.status(403).json({ error: "Owner/admin access is required." }));
  let verifiedSnapshotPreview: (Pick<CloudSnapshotEnvelope, "sourceChecksum" | "entityCounts" | "syncSeq"> & { createdAt: number }) | null = null;

  // Owner/Admin-only, metadata-only view of inbound changes. This endpoint never applies changes.
  router.get("/inbox-review", requireAdministration, (req, res) => {
    const parseQueryInteger = (value: unknown, fallback: number): number | null => {
      if (value === undefined) return fallback;
      if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) return null;
      const parsed = Number(value);
      return Number.isSafeInteger(parsed) ? parsed : null;
    };
    const afterSeq = parseQueryInteger(req.query.afterSeq, 0);
    const limit = parseQueryInteger(req.query.limit, 25);
    if (afterSeq === null || limit === null || limit < 1 || limit > 100) {
      res.status(400).json({ error: "afterSeq must be a non-negative safe integer and limit must be between 1 and 100." });
      return;
    }
    try {
      const inbox = readLocalSyncInbox(getDbDir());
      res.json(buildLocalSyncInboxReviewPage(inbox, afterSeq, limit));
    } catch {
      res.status(503).json({
        error: "Local cloud sync inbox is corrupt or unreadable. Review is unavailable until it is repaired.",
        code: "SYNC_INBOX_CORRUPT"
      });
    }
  });

  router.get("/status", (_req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    let outbox: LocalOutboxEntry[];
    let inbox: LocalSyncInboxEntry[];
    try {
      outbox = readLocalOutbox(dbDir);
    } catch {
      res.status(503).json({
        error: "Local cloud sync outbox is corrupt or unreadable. Sync and snapshot restore are blocked until it is repaired.",
        code: "SYNC_OUTBOX_CORRUPT"
      });
      return;
    }
    try {
      inbox = readLocalSyncInbox(dbDir);
    } catch {
      res.status(503).json({
        error: "Local cloud sync inbox is corrupt or unreadable. Sync status is unavailable until it is repaired.",
        code: "SYNC_INBOX_CORRUPT"
      });
      return;
    }
    const outboxPendingByEntity = outbox
      .filter(entry => entry.status === "pending")
      .reduce<Record<string, number>>((counts, entry) => {
        counts[entry.entityType] = (counts[entry.entityType] || 0) + 1;
        return counts;
      }, {});
    const validation = validateDatabaseForCloudMigration(getDb());
    res.json({
      ...sanitizeConfigForClient(config),
      cloudDatabaseConfigured: Boolean(process.env.CLOUD_DATABASE_URL?.trim()),
      canSelfChangePlan: false,
      eligibleForCloudSync: config.cloudSyncEnabled && ["active", "grace"].includes(config.subscriptionStatus),
      outboxPendingCount: outbox.filter(e => e.status === "pending").length,
      outboxPendingByEntity,
      outboxConflictCount: outbox.filter(e => e.status === "conflict" || e.status === "rejected").length,
      outboxTotalCount: outbox.length,
      inboxPendingCount: inbox.filter(entry => entry.status === "pending").length,
      inboxTotalCount: inbox.length,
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

  // Store users can only update connection metadata (URL, device name, tenant/shop IDs).
  // Plan tier & subscription status changes are strictly restricted to Developer Auth or Signed Activation Keys.
  router.post("/subscription", (req, res) => {
    const dbDir = getDbDir();
    const current = readLocalCloudSyncConfig(dbDir);
    const body = (req.body || {}) as Record<string, unknown>;
    const devActor = options.isDeveloperAuthorized?.(req) || null;

    const requestedPlan =
      typeof body.planTier === "string" ? (body.planTier as LocalPlanTier) : undefined;
    const requestedStatus =
      typeof body.subscriptionStatus === "string"
        ? (body.subscriptionStatus as LocalCloudSyncConfig["subscriptionStatus"])
        : undefined;
    const requestedSyncEnabled =
      body.cloudSyncEnabled !== undefined ? Boolean(body.cloudSyncEnabled) : undefined;

    const triesToChangeMode =
      (requestedPlan !== undefined && requestedPlan !== current.planTier) ||
      (requestedStatus !== undefined && requestedStatus !== current.subscriptionStatus) ||
      (requestedSyncEnabled !== undefined && requestedSyncEnabled !== current.cloudSyncEnabled);

    if (triesToChangeMode && !devActor) {
      res.status(403).json({
        error: "Application mode and plan tier are controlled by your provider. Apply a Developer Activation Key or sign in to the Developer Portal (/dev).",
        code: "PROVIDER_CONTROLLED_MODE"
      });
      return;
    }

    const planTier: LocalPlanTier =
      devActor && (requestedPlan === "local" || requestedPlan === "remote" || requestedPlan === "remote_enterprise")
        ? requestedPlan
        : current.planTier;

    const subscriptionStatus: LocalCloudSyncConfig["subscriptionStatus"] =
      devActor &&
      requestedStatus &&
      ["inactive", "active", "grace", "suspended", "cancelled"].includes(requestedStatus)
        ? requestedStatus
        : devActor && requestedPlan
          ? planTier === "local"
            ? "inactive"
            : "active"
          : current.subscriptionStatus;

    const cloudApiBaseUrl =
      typeof body.cloudApiBaseUrl === "string" ? body.cloudApiBaseUrl.trim().replace(/\/+$/, "") : current.cloudApiBaseUrl;
    if (!isValidCloudEndpointUrl(cloudApiBaseUrl)) {
      res.status(400).json({ error: "Cloud API endpoint URL must use HTTPS (or localhost for local test)." });
      return;
    }

    const clientId =
      devActor && typeof body.clientId === "string" && body.clientId.trim()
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

    const effectiveSyncEnabled =
      devActor
        ? planTier !== "local" && (requestedSyncEnabled ?? true) && ["active", "grace"].includes(subscriptionStatus)
        : current.cloudSyncEnabled;

    const updated = writeLocalCloudSyncConfig(dbDir, {
      ...current,
      clientId,
      deviceName:
        typeof body.deviceName === "string" && body.deviceName.trim()
          ? body.deviceName.trim().slice(0, 100)
          : current.deviceName,
      planTier,
      subscriptionStatus,
      cloudSyncEnabled: effectiveSyncEnabled,
      cloudApiBaseUrl,
      tenantId,
      shopId,
      entitlementSource: devActor ? "developer_portal" : current.entitlementSource
    });

    res.json({ config: sanitizeConfigForClient(updated) });
  });

  // Customer-safe license activation endpoint: accepts ONLY cryptographically signed Developer Activation Keys (BOH1...)
  router.post("/activate-license", (req, res) => {
    const dbDir = getDbDir();
    const body = (req.body || {}) as Record<string, unknown>;
    const activationToken = typeof body.activationToken === "string" ? body.activationToken.trim() : "";
    const cloudApiBaseUrl =
      typeof body.cloudApiBaseUrl === "string" ? body.cloudApiBaseUrl.trim().replace(/\/+$/, "") : undefined;

    if (!activationToken) {
      res.status(400).json({ error: "Provide a signed Developer Activation Key (BOH1....)." });
      return;
    }
    if (cloudApiBaseUrl !== undefined && !isValidCloudEndpointUrl(cloudApiBaseUrl)) {
      res.status(400).json({ error: "Cloud API endpoint URL must use HTTPS (or localhost for local test)." });
      return;
    }

    const verified = verifyActivationToken(activationToken);
    if (verified.valid === false) {
      res.status(403).json({ error: verified.error, code: "INVALID_LICENSE_TOKEN" });
      return;
    }

    const p = verified.payload;
    const updated = applyEntitlementToLocalConfig(dbDir, {
      clientId: p.clientId,
      tenantId: p.tenantId,
      shopId: p.shopId,
      cloudApiBaseUrl,
      planTier: p.planTier,
      subscriptionStatus: p.planTier === "local" ? "inactive" : p.status,
      licenseKey: p.licenseKey,
      licensedBusinessType: p.businessType,
      maxShops: p.maxShops,
      maxDevices: p.maxDevices,
      expiresAt: p.expiresAt,
      entitlementSource: "signed_activation_key"
    });

    if (p.businessType && options.onLicenseApplied) {
      options.onLicenseApplied(p.businessType);
    }

    res.json({
      activated: true,
      config: sanitizeConfigForClient(updated),
      payload: p
    });
  });

  // Pull authoritative planTier & subscriptionStatus from Cloud PostgreSQL API
  router.post("/refresh-entitlement", async (req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const baseUrl = config.cloudApiBaseUrl.trim().replace(/\/+$/, "");
    if (!baseUrl || !isValidCloudEndpointUrl(baseUrl)) {
      res.status(400).json({ error: "Cloud Sync Endpoint URL is not configured." });
      return;
    }
    if (!UUID_PATTERN.test(config.tenantId) || !UUID_PATTERN.test(config.shopId)) {
      res.status(400).json({ error: "Tenant ID and Shop ID must be configured to check cloud entitlement." });
      return;
    }

    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || !password) {
      res.status(400).json({ error: "Cloud account email and password are required to refresh entitlement." });
      return;
    }

    const syncOrigin = new URL(baseUrl).origin;
    const cookieJar = new Map<string, string>();
    try {
      const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, {
        method: "GET",
        headers: { Origin: syncOrigin },
        signal: AbortSignal.timeout(8000)
      });
      mergeResponseCookies(cookieJar, csrfRes.headers);
      const csrfJson = await csrfRes.json().catch(() => ({})) as { csrfToken?: string; error?: string };
      if (!csrfRes.ok || !csrfJson.csrfToken) {
        throw new Error(csrfJson.error || `Cloud CSRF handshake failed (HTTP ${csrfRes.status}).`);
      }

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: syncOrigin,
          Cookie: formatCookieHeader(cookieJar),
          "X-CSRF-Token": csrfJson.csrfToken
        },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(8000)
      });
      mergeResponseCookies(cookieJar, loginRes.headers);
      const loginJson = await loginRes.json().catch(() => ({})) as { error?: string };
      if (!loginRes.ok) {
        throw new Error(loginJson.error || `Cloud sign-in failed (HTTP ${loginRes.status}).`);
      }

      const statusRes = await fetch(
        `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/status`,
        {
          method: "GET",
          headers: {
            Origin: syncOrigin,
            Cookie: formatCookieHeader(cookieJar)
          },
          signal: AbortSignal.timeout(8000)
        }
      );
      const remoteStatus = await statusRes.json().catch(() => ({})) as {
        error?: string;
        clientId?: string;
        planTier?: LocalPlanTier;
        subscriptionStatus?: LocalCloudSyncConfig["subscriptionStatus"];
        expiresAt?: string | null;
      };
      if (!statusRes.ok) {
        throw new Error(remoteStatus.error || `Entitlement status check failed (HTTP ${statusRes.status}).`);
      }

      const updated = applyEntitlementToLocalConfig(dbDir, {
        clientId: remoteStatus.clientId,
        planTier:
          remoteStatus.planTier === "remote" || remoteStatus.planTier === "remote_enterprise"
            ? remoteStatus.planTier
            : "local",
        subscriptionStatus:
          remoteStatus.subscriptionStatus &&
          ["inactive", "active", "grace", "suspended", "cancelled"].includes(remoteStatus.subscriptionStatus)
            ? remoteStatus.subscriptionStatus
            : "inactive",
        expiresAt: remoteStatus.expiresAt ?? null,
        entitlementSource: "cloud_sync"
      });

      res.json({
        refreshed: true,
        config: sanitizeConfigForClient(updated)
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to refresh cloud entitlement."
      });
    }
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

  router.post("/test-connection", async (req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const validation = validateDatabaseForCloudMigration(getDb());
    const overrideUrl =
      typeof req.body?.cloudApiBaseUrl === "string" ? req.body.cloudApiBaseUrl.trim().replace(/\/+$/, "") : "";
    const targetBaseUrl = overrideUrl || config.cloudApiBaseUrl;

    if (!isValidCloudEndpointUrl(targetBaseUrl)) {
      res.status(400).json({ error: "Cloud API endpoint URL must use HTTPS (or localhost for local test)." });
      return;
    }

    const checks = {
      cloudDatabaseEnvConfigured: Boolean(process.env.CLOUD_DATABASE_URL?.trim()),
      planTierRemote: config.planTier !== "local" && config.cloudSyncEnabled,
      endpointConfigured: Boolean(targetBaseUrl),
      tenantAndShopLinked: UUID_PATTERN.test(config.tenantId) && UUID_PATTERN.test(config.shopId),
      localValidationReady: validation.ready
    };

    if (!targetBaseUrl) {
      res.json({
        connected: false,
        databaseReady: false,
        reason: "Cloud Sync Endpoint URL is empty. Set the remote Cloud API URL and link your Tenant ID & Shop ID.",
        checks
      });
      return;
    }

    try {
      const readyRes = await fetch(`${targetBaseUrl}/health/ready`, {
        method: "GET",
        signal: AbortSignal.timeout(5000)
      });
      const healthBody = await readyRes.json().catch(() => ({})) as Record<string, unknown>;
      res.json({
        connected: readyRes.ok,
        databaseReady: readyRes.ok && healthBody.database === "connected",
        httpStatus: readyRes.status,
        reason: readyRes.ok
          ? "Connected to Cloud API and PostgreSQL database is ready."
          : String(healthBody.error || healthBody.database || `Cloud API responded with status ${readyRes.status}.`),
        health: healthBody,
        checks
      });
    } catch (err: unknown) {
      res.json({
        connected: false,
        databaseReady: false,
        reason: err instanceof Error ? `Unable to reach Cloud API: ${err.message}` : "Unable to reach Cloud API.",
        checks
      });
    }
  });

  // Preview a remote shop snapshot without mutating local business data.
  // Restore remains a separate, explicit Owner/Admin action in the UI.
  router.post("/snapshot-preview", requireAdministration, async (req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!config.cloudSyncEnabled || config.planTier === "local" ||
        !["active", "grace"].includes(config.subscriptionStatus)) {
      res.status(403).json({ error: "An active Remote Cloud Plan is required.", code: "REMOTE_SUBSCRIPTION_REQUIRED" });
      return;
    }
    if (!isValidCloudEndpointUrl(config.cloudApiBaseUrl) ||
        !UUID_PATTERN.test(config.tenantId) || !UUID_PATTERN.test(config.shopId) ||
        !DEVICE_ID_PATTERN.test(config.deviceId)) {
      res.status(400).json({ error: "Cloud endpoint, tenant, shop and device configuration must be valid." });
      return;
    }
    if (!email || !password) {
      res.status(400).json({ error: "Cloud account email and password are required." });
      return;
    }
    if (syncInProgress) {
      res.status(409).json({ error: "A cloud sync is already running.", code: "SYNC_ALREADY_RUNNING" });
      return;
    }
    const localCounts = computeSnapshotEntityCounts(getDb() as unknown as Record<string, unknown>);
    if (Object.values(localCounts).some(count => count > 0)) {
      res.status(409).json({
        error: "This device already contains operational records. Snapshot restore is blocked to protect local data; use a reviewed migration/merge process instead.",
        code: "LOCAL_DATA_PRESENT"
      });
      return;
    }
    let localOutbox: LocalOutboxEntry[];
    try {
      localOutbox = readLocalOutbox(dbDir);
    } catch {
      res.status(409).json({
        error: "The local cloud sync outbox is corrupt or unreadable. Snapshot restore is blocked to protect unsent local changes.",
        code: "LOCAL_OUTBOX_CORRUPT"
      });
      return;
    }
    if (localOutbox.some(entry => entry.status === "pending" || entry.status === "conflict" || entry.status === "rejected")) {
      res.status(409).json({
        error: "This device has unsent or conflicted local changes. Resolve or back them up before restoring a cloud snapshot.",
        code: "LOCAL_OUTBOX_NOT_EMPTY"
      });
      return;
    }

    syncInProgress = true;
    const baseUrl = config.cloudApiBaseUrl.trim().replace(/\/+$/, "");
    const origin = new URL(baseUrl).origin;
    const cookieJar = new Map<string, string>();
    try {
      const csrfRes = await cloudFetch(`${baseUrl}/api/auth/csrf`, {
        method: "GET",
        headers: { Origin: origin },
        signal: AbortSignal.timeout(8000)
      });
      mergeResponseCookies(cookieJar, csrfRes.headers);
      const csrfJson = await csrfRes.json().catch(() => ({})) as { csrfToken?: string; error?: string };
      if (!csrfRes.ok || !csrfJson.csrfToken) {
        throw new Error(csrfJson.error || `Cloud CSRF handshake failed (HTTP ${csrfRes.status}).`);
      }
      const loginRes = await cloudFetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          Cookie: formatCookieHeader(cookieJar),
          "X-CSRF-Token": csrfJson.csrfToken
        },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(8000)
      });
      mergeResponseCookies(cookieJar, loginRes.headers);
      const loginJson = await loginRes.json().catch(() => ({})) as { csrfToken?: string; error?: string };
      if (!loginRes.ok) throw new Error(loginJson.error || `Cloud sign-in failed (HTTP ${loginRes.status}).`);

      const snapshotUrl = new URL(
        `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/snapshot`
      );
      snapshotUrl.searchParams.set("deviceId", config.deviceId);
      const snapshotRes = await cloudFetch(snapshotUrl, {
        method: "GET",
        headers: {
          Origin: origin,
          Cookie: formatCookieHeader(cookieJar),
          "X-CSRF-Token": loginJson.csrfToken || csrfJson.csrfToken
        },
        signal: AbortSignal.timeout(20000)
      });
      const snapshotJson = await snapshotRes.json().catch(() => ({}));
      if (!snapshotRes.ok) {
        const error = snapshotJson && typeof snapshotJson === "object" && "error" in snapshotJson
          ? String((snapshotJson as { error?: unknown }).error || "")
          : "";
        throw new Error(error || `Cloud snapshot download failed (HTTP ${snapshotRes.status}).`);
      }
      const snapshot = validateCloudSnapshotEnvelope(snapshotJson);
      verifiedSnapshotPreview = {
        sourceChecksum: snapshot.sourceChecksum,
        entityCounts: snapshot.entityCounts,
        syncSeq: snapshot.syncSeq,
        createdAt: Date.now()
      };
      res.setHeader("Cache-Control", "no-store");
      res.json(snapshot);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : "Cloud snapshot preview failed.",
        code: "SNAPSHOT_PREVIEW_FAILED"
      });
    } finally {
      syncInProgress = false;
    }
  });

  router.post("/snapshot-restore-complete", requireAdministration, (req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const body = (req.body || {}) as Record<string, unknown>;
    if (!config.cloudSyncEnabled || config.planTier === "local") {
      res.status(403).json({ error: "An active Remote Cloud Plan is required.", code: "REMOTE_SUBSCRIPTION_REQUIRED" });
      return;
    }
    if (typeof body.sourceChecksum !== "string" || !/^[a-f0-9]{64}$/i.test(body.sourceChecksum) ||
        !Number.isSafeInteger(body.syncSeq) || Number(body.syncSeq) < 1) {
      res.status(400).json({ error: "A valid snapshot checksum and sync cursor are required." });
      return;
    }
    const expectedCounts = body.entityCounts;
    if (!expectedCounts || typeof expectedCounts !== "object" || Array.isArray(expectedCounts)) {
      res.status(400).json({ error: "Snapshot entity counts are required." });
      return;
    }
    const preview = verifiedSnapshotPreview;
    const previewIsCurrent = Boolean(
      preview &&
      Date.now() - preview.createdAt <= 15 * 60 * 1000 &&
      preview.sourceChecksum === body.sourceChecksum.toLowerCase() &&
      preview.syncSeq === body.syncSeq &&
      Object.keys(preview.entityCounts).length === Object.keys(expectedCounts).length &&
      Object.entries(preview.entityCounts).every(([key, count]) =>
        (expectedCounts as Record<string, unknown>)[key] === count
      )
    );
    if (!previewIsCurrent) {
      res.status(409).json({
        error: "A fresh authenticated cloud snapshot preview is required before committing the restore cursor.",
        code: "SNAPSHOT_PREVIEW_REQUIRED"
      });
      return;
    }
    const currentCounts = computeSnapshotEntityCounts(getDb() as unknown as Record<string, unknown>);
    const expected = expectedCounts as Record<string, unknown>;
    if (Object.keys(expected).length !== Object.keys(currentCounts).length ||
        Object.entries(currentCounts).some(([key, count]) => expected[key] !== count)) {
      res.status(409).json({
        error: "The restored local database does not match the verified cloud snapshot counts. Sync cursor was not advanced.",
        code: "RESTORE_RECONCILIATION_MISMATCH"
      });
      return;
    }
    const next = writeLocalCloudSyncConfig(dbDir, {
      ...config,
      migrationStatus: "completed",
      lastBootstrapAt: new Date().toISOString(),
      lastBootstrapChecksum: body.sourceChecksum.toLowerCase(),
      lastSyncedSeq: Number(body.syncSeq),
      lastSyncAttemptAt: new Date().toISOString(),
      lastSyncError: null
    });
    verifiedSnapshotPreview = null;
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, config: sanitizeConfigForClient(next) });
  });

  router.post("/sync-now", async (req, res) => {
    const dbDir = getDbDir();
    const config = readLocalCloudSyncConfig(dbDir);
    const db = getDb();
    const pkg = buildBootstrapMigrationPackage(dbDir, db);

    if (!config.cloudSyncEnabled || config.planTier === "local") {
      res.status(403).json({
        error: "Cloud sync requires an active Remote Cloud Plan. Local-only stores remain offline on local JSON.",
        code: "REMOTE_SUBSCRIPTION_REQUIRED"
      });
      return;
    }

    if (!pkg.validation.ready) {
      res.status(400).json({
        error: "Resolve pre-migration validation blockers before syncing to cloud.",
        validation: pkg.validation
      });
      return;
    }

    const baseUrl = config.cloudApiBaseUrl.trim().replace(/\/+$/, "");
    if (!baseUrl || !isValidCloudEndpointUrl(baseUrl)) {
      res.status(400).json({
        error: "A valid HTTPS Cloud Sync Endpoint URL is required before syncing."
      });
      return;
    }

    if (!UUID_PATTERN.test(config.tenantId) || !UUID_PATTERN.test(config.shopId)) {
      res.status(400).json({
        error: "Valid Tenant ID and Shop ID (UUIDs from Customer Enrollment) must be saved before syncing."
      });
      return;
    }

    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || !password) {
      res.status(400).json({
        error: "Cloud account email and password are required to authenticate this sync session."
      });
      return;
    }

    if (syncInProgress) {
      res.status(409).json({
        error: "A cloud sync is already running on this local installation. Wait for it to finish before retrying.",
        code: "SYNC_ALREADY_RUNNING"
      });
      return;
    }
    syncInProgress = true;

    const syncOrigin = new URL(baseUrl).origin;
    const cookieJar = new Map<string, string>();
    const attemptTime = new Date().toISOString();

    try {
      // 1. Fetch CSRF cookie + token
      const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, {
        method: "GET",
        headers: { Origin: syncOrigin },
        signal: AbortSignal.timeout(8000)
      });
      mergeResponseCookies(cookieJar, csrfRes.headers);
      const csrfJson = await csrfRes.json().catch(() => ({})) as { csrfToken?: string; error?: string };
      if (!csrfRes.ok || !csrfJson.csrfToken) {
        throw new Error(csrfJson.error || `Cloud CSRF handshake failed (HTTP ${csrfRes.status}).`);
      }

      // 2. Authenticate cloud operator session (memory-only for this push)
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: syncOrigin,
          Cookie: formatCookieHeader(cookieJar),
          "X-CSRF-Token": csrfJson.csrfToken
        },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(8000)
      });
      mergeResponseCookies(cookieJar, loginRes.headers);
      const loginJson = await loginRes.json().catch(() => ({})) as { csrfToken?: string; error?: string };
      if (!loginRes.ok) {
        throw new Error(loginJson.error || `Cloud sign-in failed (HTTP ${loginRes.status}).`);
      }
      const activeCsrf = loginJson.csrfToken || csrfJson.csrfToken;
      const syncHeaders = {
        "Content-Type": "application/json",
        Origin: syncOrigin,
        Cookie: formatCookieHeader(cookieJar),
        "X-CSRF-Token": activeCsrf
      };

      // 2.5 Check authoritative server entitlement (syncs remote downgrades/suspensions down immediately)
      const entRes = await fetch(
        `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/status`,
        {
          method: "GET",
          headers: { Origin: syncOrigin, Cookie: formatCookieHeader(cookieJar) },
          signal: AbortSignal.timeout(8000)
        }
      );
      if (entRes.ok) {
        const entBody = await entRes.json().catch(() => ({})) as {
          planTier?: LocalPlanTier;
          subscriptionStatus?: LocalCloudSyncConfig["subscriptionStatus"];
          eligibleForCloudSync?: boolean;
          expiresAt?: string | null;
        };
        if (entBody.planTier && entBody.subscriptionStatus) {
          applyEntitlementToLocalConfig(dbDir, {
            planTier:
              entBody.planTier === "remote" || entBody.planTier === "remote_enterprise"
                ? entBody.planTier
                : "local",
            subscriptionStatus: entBody.subscriptionStatus,
            expiresAt: entBody.expiresAt ?? null,
            entitlementSource: "cloud_sync"
          });
          if (entBody.eligibleForCloudSync === false) {
            res.status(403).json({
              error: `Cloud plan was updated by your provider (${entBody.planTier} / ${entBody.subscriptionStatus}). Local sync disabled.`,
              code: "REMOTE_SUBSCRIPTION_REQUIRED"
            });
            return;
          }
        }
      }

      // 3. Register terminal device
      const regRes = await fetch(
        `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/devices/register`,
        {
          method: "POST",
          headers: syncHeaders,
          body: JSON.stringify({
            clientId: config.clientId,
            deviceId: config.deviceId,
            deviceName: config.deviceName,
            platform: "desktop"
          }),
          signal: AbortSignal.timeout(8000)
        }
      );
      if (!regRes.ok) {
        const regErr = await regRes.json().catch(() => ({})) as { error?: string };
        throw new Error(regErr.error || `Device registration failed (HTTP ${regRes.status}).`);
      }

      let bootstrapped = false;
      let nextSeq = config.lastSyncedSeq;
      let bootstrapAt = config.lastBootstrapAt;

      // 4. Execute initial idempotent whole-DB bootstrap if not yet completed
      if (!bootstrapAt) {
        const idempotencyKey = `boot-${config.clientId}-${pkg.validation.sourceChecksum.slice(0, 16)}`;
        const bootRes = await fetch(
          `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/bootstrap`,
          {
            method: "POST",
            headers: {
              ...syncHeaders,
              "Idempotency-Key": idempotencyKey
            },
            body: JSON.stringify(pkg.bootstrapPayload),
            signal: AbortSignal.timeout(20000)
          }
        );
        const bootJson = await bootRes.json().catch(() => ({})) as {
          error?: string;
          code?: string;
          bootstrap?: { syncSeq?: number };
        };
        if (!bootRes.ok) {
          if (bootJson.code === "SHOP_ALREADY_BOOTSTRAPPED") {
            throw new Error(
              "This shop already has cloud data. This device's local database was not uploaded. Download and restore the existing cloud snapshot before syncing from this device."
            );
          }
          throw new Error(bootJson.error || `Cloud bootstrap failed (HTTP ${bootRes.status}).`);
        }
        bootstrapped = true;
        bootstrapAt = new Date().toISOString();
        nextSeq = resolveBootstrapSyncCursor(nextSeq, bootJson);
      }

      // 5. Push pending outbox batches
      const outbox = readLocalOutbox(dbDir);
      const pending = outbox.filter(e => e.status === "pending");
      let syncedCount = 0;
      let conflictCount = 0;
      let rejectedCount = 0;

      if (pending.length > 0) {
        // One mutation per entity per request; later edits cannot leapfrog a conflict.
        const batch = selectLocalOutboxBatch(outbox, 100);
        const pushRes = await fetch(
          `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/push`,
          {
            method: "POST",
            headers: syncHeaders,
            body: JSON.stringify({
              clientId: config.clientId,
              deviceId: config.deviceId,
              mutations: batch.map(item => ({
                mutationId: item.mutationId,
                entityType: item.entityType,
                entityId: item.entityId,
                operation: item.operation,
                baseVersion: item.baseVersion,
                payload: item.payload,
                clientTimestamp: item.clientTimestamp
              }))
            }),
            signal: AbortSignal.timeout(15000)
          }
        );
        const pushJson = await pushRes.json().catch(() => ({})) as {
          error?: string;
          results?: Array<{
            mutationId: string;
            status: "applied" | "conflict" | "rejected" | "deduplicated";
            syncSeq: number | null;
            errorCode: string | null;
            version?: number | null;
          }>;
        };
        if (!pushRes.ok) {
          throw new Error(pushJson.error || `Outbox push failed (HTTP ${pushRes.status}).`);
        }
        const results = pushJson.results || [];
        for (const result of results) {
          if (result.status === "applied" || result.status === "deduplicated") syncedCount++;
          else if (result.status === "conflict") conflictCount++;
          else rejectedCount++;
        }
        const updatedOutbox = applyLocalOutboxPushResults(outbox, results);
        writeLocalOutbox(dbDir, updatedOutbox);
      }

      // 6. Pull remote changes from other devices into a durable review inbox.
      // Never auto-apply remote payloads to live billing state without entity-specific merge rules.
      let pulledCount = 0;
      let pullHasMore = false;
      const pullPageSize = 10;
      const maxPullPagesPerRun = 10;
      for (let page = 0; page < maxPullPagesPerRun; page++) {
        const pullUrl = new URL(
          `${baseUrl}/api/v2/tenants/${config.tenantId}/shops/${config.shopId}/sync/pull`
        );
        pullUrl.searchParams.set("afterSeq", String(nextSeq));
        pullUrl.searchParams.set("limit", String(pullPageSize));
        pullUrl.searchParams.set("deviceId", config.deviceId);
        pullUrl.searchParams.set("excludeSelf", "1");
        const pullRes = await fetch(pullUrl, {
          method: "GET",
          headers: { Origin: syncOrigin, Cookie: formatCookieHeader(cookieJar) },
          signal: AbortSignal.timeout(12000)
        });
        const pullJson = await pullRes.json().catch(() => ({}));
        if (!pullRes.ok) {
          const pullError = pullJson && typeof pullJson === "object" && "error" in pullJson
            ? String((pullJson as { error?: unknown }).error || "")
            : "";
          throw new Error(pullError || `Cloud delta pull failed (HTTP ${pullRes.status}).`);
        }
        const validated = validateCloudSyncPullBatch(nextSeq, pullJson, pullPageSize);
        if (!validated.valid) {
          throw new Error(`Cloud delta pull failed validation (${validated.errorCode || "INVALID_PULL_RESPONSE"}).`);
        }
        if (validated.changes.length > 0) {
          pulledCount += stageCloudSyncPullBatch(dbDir, validated.changes);
          nextSeq = validated.nextSeq;
        }
        pullHasMore = validated.hasMore;
        if (!validated.hasMore) break;
        if (page === maxPullPagesPerRun - 1) pullHasMore = true;
      }

      const savedConfig = writeLocalCloudSyncConfig(dbDir, {
        ...config,
        migrationStatus: "completed",
        lastBootstrapAt: bootstrapAt,
        lastBootstrapChecksum: pkg.validation.sourceChecksum,
        lastSyncedSeq: nextSeq,
        lastSyncAttemptAt: attemptTime,
        lastSyncError: null
      });

      res.json({
        success: true,
        bootstrapped,
        syncedCount,
        conflictCount,
        rejectedCount,
        pulledCount,
        pullHasMore,
        inboxPendingCount: readLocalSyncInbox(dbDir).filter(entry => entry.status === "pending").length,
        pendingRemaining: readLocalOutbox(dbDir).filter(e => e.status === "pending").length,
        config: savedConfig
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Cloud sync request failed.";
      writeLocalCloudSyncConfig(dbDir, {
        ...config,
        migrationStatus: config.lastBootstrapAt ? config.migrationStatus : "failed",
        lastSyncAttemptAt: attemptTime,
        lastSyncError: msg
      });
      res.status(502).json({ error: msg });
    } finally {
      syncInProgress = false;
    }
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

