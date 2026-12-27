/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import { createVerifiedPostgresPool } from "./cloud/postgresTls.ts";
import type { Pool } from "pg";
import type { DatabaseState } from "../types.js";
import { CLIENT_ID_PATTERN } from "./cloud/syncService.ts";
import { hashCloudPassword, verifyCloudPassword } from "./cloud/passwordService.ts";
import { provisionRemoteSubscriber, updateRemoteSubscriptionState } from "./cloud/provisioningService.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./cloud/tenantTransaction.ts";
import {
  signActivationToken,
  signDeveloperSessionToken,
  type LicensePlanTier,
  type LicenseStatus
} from "./licenseService.ts";
import { DeveloperSessionStore } from "./developerSessionStore.ts";
import {
  applyEntitlementToLocalConfig,
  readLocalCloudSyncConfig,
  readLocalOutbox
} from "./localSyncReadiness.ts";

export type EnrollmentPlanTier = LicensePlanTier;
export type EnrollmentStatus = LicenseStatus;

export interface EnrolledCustomerRecord {
  clientId: string;
  tenantId: string;
  shopId: string;
  licenseKey: string;
  activationToken?: string;
  customerName: string;
  tenantSlug: string;
  shopName: string;
  shopCode: string;
  businessType: string;
  operationMode: "retail" | "wholesale" | "both";
  planTier: EnrollmentPlanTier;
  status: EnrollmentStatus;
  ownerName: string;
  ownerEmail: string;
  ownerUsername?: string;
  ownerPasswordHash: string;
  maxShops: number;
  maxDevices: number;
  expiresAt?: string | null;
  cloudProvisioned: boolean;
  provisioningNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalInstanceControlCallbacks {
  getInstallLock: () => { businessModeLocked: boolean; businessType: string | null };
  setInstallLock: (businessType: string | null) => { businessModeLocked: boolean; businessType: string | null };
  updateBusinessModeInDb: (businessType: string) => void;
}

export interface CloudEnrollmentRouterDeps {
  getDbDir: () => string;
  readDb: () => DatabaseState;
  instanceControl?: LocalInstanceControlCallbacks;
  /** Cloud deployments use a separate privileged control-plane connection. */
  cloudOnly?: boolean;
  getCloudDatabaseUrl?: () => string;
}

const VALID_BUSINESS_TYPES = new Set([
  "kirana",
  "krishi_seva",
  "medical",
  "wine_shop",
  "liquor_shop",
  "restaurant",
  "garment",
  "electronics",
  "mall",
  "service_center",
  "general"
]);

function resolveWithinDir(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Invalid path outside data directory.");
  }
  return resolvedTarget;
}

function hashEnrollmentSecret(secret: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(secret, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyEnrollmentSecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const derived = scryptSync(secret, salt, 64);
    const expected = Buffer.from(hexDigest, "hex");
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeCompareText(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function adaptPgPool(pool: Pool): CloudPgPool {
  return {
    async connect(): Promise<CloudPgClient> {
      const client = await pool.connect();
      return {
        async query<Row = unknown>(
          sql: string,
          values?: readonly unknown[]
        ): Promise<CloudQueryResult<Row>> {
          const result = await client.query(sql, values ? [...values] : undefined);
          return {
            rows: result.rows as Row[],
            rowCount: result.rowCount
          };
        },
        release: () => client.release()
      };
    }
  };
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || `tenant-${randomBytes(3).toString("hex")}`;
}

function generateClientId(): string {
  return `BOH-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

function generateLicenseKey(planTier: EnrollmentPlanTier): string {
  const tierTag = planTier === "remote_enterprise" ? "ENT" : planTier === "remote" ? "REM" : "LOC";
  const segA = randomBytes(2).toString("hex").toUpperCase();
  const segB = randomBytes(2).toString("hex").toUpperCase();
  return `BOH-${tierTag}-${segA}-${segB}`;
}

function buildRecordActivationToken(record: EnrolledCustomerRecord): string {
  return signActivationToken({
    clientId: record.clientId,
    tenantId: record.tenantId,
    shopId: record.shopId,
    licenseKey: record.licenseKey,
    planTier: record.planTier,
    status: record.status,
    businessType: record.businessType,
    operationMode: record.operationMode,
    maxShops: record.maxShops,
    maxDevices: record.maxDevices,
    expiresAt: record.expiresAt ?? null
  });
}

function sanitizeEnrollmentForResponse(record: EnrolledCustomerRecord) {
  const { ownerPasswordHash: _omitted, ...safeRecord } = record;
  return {
    ...safeRecord,
    activationToken: record.activationToken || buildRecordActivationToken(record)
  };
}

function readEnrollments(dbDir: string): EnrolledCustomerRecord[] {
  const filePath = resolveWithinDir(dbDir, "enrollments.json");
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? (parsed as EnrolledCustomerRecord[]) : [];
  } catch {
    return [];
  }
}

function writeEnrollments(dbDir: string, records: EnrolledCustomerRecord[]): void {
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const filePath = resolveWithinDir(dbDir, "enrollments.json");
  fs.writeFileSync(filePath, JSON.stringify(records, null, 2), "utf8");
}

interface ClaimedDeveloperAdmin {
  username?: string;
  passcodeHash: string;
  createdAt?: string;
}

function readClaimedAdminRecord(dbDir: string): ClaimedDeveloperAdmin | null {
  const adminPath = resolveWithinDir(dbDir, "enrollment-admin.json");
  try {
    if (!fs.existsSync(adminPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(adminPath, "utf8")) as Partial<ClaimedDeveloperAdmin>;
    if (typeof parsed.passcodeHash !== "string" || !parsed.passcodeHash) return null;
    return {
      username: typeof parsed.username === "string" && parsed.username.trim() ? parsed.username.trim().toLowerCase() : "developer",
      passcodeHash: parsed.passcodeHash,
      createdAt: parsed.createdAt
    };
  } catch {
    return null;
  }
}

function isPgMissingRelation(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: string }).code === "42P01");
}

async function hasCloudPlatformAdmin(cloudDbUrl: string): Promise<boolean> {
  const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 1, connectionTimeoutMillis: 3500 });
  try {
    const res = await pgPool.query<{ cnt: string | number }>(
      "SELECT COUNT(*) AS cnt FROM public.platform_admins WHERE status = 'active'"
    );
    return Number(res.rows[0]?.cnt ?? 0) > 0;
  } catch (err) {
    if (!isPgMissingRelation(err)) {
      console.warn("[DeveloperAuth] platform_admins lookup skipped:", err instanceof Error ? err.message : err);
    }
    return false;
  } finally {
    await pgPool.end().catch(() => {});
  }
}

async function persistRemoteDeveloperRegistry(
  pgPool: Pool,
  record: EnrolledCustomerRecord,
  activationToken: string,
  actor: string
): Promise<void> {
  try {
    await pgPool.query(
      "INSERT INTO public.developer_enrollments_registry " +
        "(client_id, tenant_id, shop_id, license_key, customer_name, tenant_slug, shop_name, shop_code, " +
        "business_type, operation_mode, plan_tier, status, owner_name, owner_email, owner_username, owner_password_hash, " +
        "max_shops, max_devices, cloud_provisioned, provisioning_note, expires_at, created_at, updated_at) " +
        "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) " +
        "ON CONFLICT (client_id) DO UPDATE SET " +
        "tenant_id = EXCLUDED.tenant_id, shop_id = EXCLUDED.shop_id, license_key = EXCLUDED.license_key, " +
        "business_type = EXCLUDED.business_type, operation_mode = EXCLUDED.operation_mode, " +
        "plan_tier = EXCLUDED.plan_tier, status = EXCLUDED.status, max_shops = EXCLUDED.max_shops, " +
        "max_devices = EXCLUDED.max_devices, cloud_provisioned = EXCLUDED.cloud_provisioned, " +
        "provisioning_note = EXCLUDED.provisioning_note, expires_at = EXCLUDED.expires_at, updated_at = EXCLUDED.updated_at",
      [
        record.clientId,
        record.tenantId,
        record.shopId,
        record.licenseKey,
        record.customerName,
        record.tenantSlug,
        record.shopName,
        record.shopCode,
        record.businessType,
        record.operationMode,
        record.planTier,
        record.status,
        record.ownerName,
        record.ownerEmail || null,
        record.ownerUsername || null,
        record.ownerPasswordHash,
        record.maxShops,
        record.maxDevices,
        record.cloudProvisioned,
        record.provisioningNote,
        record.expiresAt ?? null,
        record.createdAt,
        record.updatedAt
      ]
    );

    await pgPool.query(
      "INSERT INTO public.developer_issued_licenses " +
        "(client_id, tenant_id, shop_id, license_key, activation_token, plan_tier, business_type, " +
        "operation_mode, max_shops, max_devices, status, issued_by, expires_at) " +
        "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
      [
        record.clientId,
        record.tenantId,
        record.shopId,
        record.licenseKey,
        activationToken,
        record.planTier,
        record.businessType,
        record.operationMode,
        record.maxShops,
        record.maxDevices,
        record.status,
        actor,
        record.expiresAt ?? null
      ]
    );
  } catch (err) {
    console.error("[DeveloperPortal] Unable to persist developer registry:", err instanceof Error ? err.message : err);
    throw err;
  }
}

export interface DeveloperSessionRegistry {
  isAuthorizedRequest: (req: Request) => string | null;
}

export function createCloudEnrollmentRouter(deps: CloudEnrollmentRouterDeps) {
  const router = Router();
  const developerSessions = new DeveloperSessionStore();
  const getCloudDatabaseUrl = (): string => {
    const configured = deps.getCloudDatabaseUrl
      ? deps.getCloudDatabaseUrl()
      : deps.cloudOnly
        ? process.env.BOH_CONTROL_DATABASE_URL
        : process.env.CLOUD_DATABASE_URL;
    return typeof configured === "string" ? configured.trim() : "";
  };

  const issueDeveloperToken = (actor: string): string => {
    const token = signDeveloperSessionToken(actor, 12 * 60 * 60 * 1000);
    developerSessions.issue(token, actor, 12 * 60 * 60 * 1000);
    return token;
  };

  const extractBearerToken = (req: Request): string => {
    const auth = req.get("authorization") || "";
    if (auth.toLowerCase().startsWith("bearer ")) {
      return auth.slice(7).trim();
    }
    return (
      req.get("x-developer-token") ||
      req.get("x-enrollment-token") ||
      ""
    ).trim();
  };

  const resolveAuthorizedDeveloper = (req: Request): string | null => {
    const token = extractBearerToken(req);
    if (token) {
      return developerSessions.resolve(token);
    }

    const envKey = process.env.BOH_ENROLLMENT_ADMIN_KEY?.trim();
    const headerKey = (req.get("x-enrollment-key") || req.get("x-developer-key") || "").trim();
    if (envKey && headerKey && safeCompareText(headerKey, envKey)) {
      return "env_admin";
    }

    return null;
  };

  const requireAuthorizedDeveloper = (req: Request, res: Response): string | null => {
    const actor = resolveAuthorizedDeveloper(req);
    if (actor) return actor;
    res.status(401).json({
      error: "Developer super-admin authentication required."
    });
    return null;
  };

  // Revoke the current in-memory developer session. Tokens are not accepted
  // statelessly, so revocation and process restarts both invalidate access.
  router.post("/logout", (req, res) => {
    const token = extractBearerToken(req);
    const revoked = developerSessions.revoke(token);
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, revoked });
  });

  // Expose request verifier for localSyncReadiness / server.ts gates
  (router as Router & { isDeveloperAuthorized?: (req: Request) => string | null }).isDeveloperAuthorized =
    resolveAuthorizedDeveloper;

  router.get("/status", async (_req, res) => {
    const dbDir = deps.getDbDir();
    const cloudDbUrl = getCloudDatabaseUrl();
    const envPasscodeConfigured = Boolean(process.env.BOH_ENROLLMENT_ADMIN_KEY?.trim());
    const envDevConfigured = Boolean(
      process.env.BOH_DEV_USERNAME?.trim() && process.env.BOH_DEV_PASSWORD?.trim()
    );
    const localClaimed = deps.cloudOnly ? null : readClaimedAdminRecord(dbDir);
    const pgAdminExists = cloudDbUrl ? await hasCloudPlatformAdmin(cloudDbUrl) : false;
    const adminClaimed = Boolean(localClaimed) || pgAdminExists;

    res.json({
      cloudDatabaseConfigured: Boolean(cloudDbUrl),
      cloudOnly: Boolean(deps.cloudOnly),
      requiresDeveloperEnvSetup: Boolean(deps.cloudOnly && !cloudDbUrl && !envPasscodeConfigured && !envDevConfigured && !adminClaimed),
      envDevConfigured,
      envPasscodeConfigured,
      adminClaimed,
      claimedUsername: localClaimed?.username || (envDevConfigured ? process.env.BOH_DEV_USERNAME?.trim() : null),
      requiresFirstRunClaim: !envPasscodeConfigured && !envDevConfigured && !adminClaimed && (!deps.cloudOnly || Boolean(cloudDbUrl))
    });
  });

  // One-time atomic first-run developer super-admin claim when env credentials are not set
  router.post("/claim-admin", async (req, res) => {
    if (deps.cloudOnly) {
      const cloudDbUrl = getCloudDatabaseUrl();
      if (!cloudDbUrl) {
        res.status(503).json({ error: "Developer control database is not configured. Set BOH_CONTROL_DATABASE_URL before creating the first Developer account." });
        return;
      }

      const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "developer";
      const username = rawUsername || "developer";
      const passcode = typeof req.body?.passcode === "string" ? req.body.passcode : "";
      if (!/^[a-z0-9._@-]{3,80}$/.test(username)) {
        res.status(400).json({ error: "Developer username must be 3-80 characters (letters, numbers, ., _, -, @)." });
        return;
      }
      if (passcode.length < 12 || passcode.length > 128) {
        res.status(400).json({ error: "Choose a Developer password between 12 and 128 characters." });
        return;
      }

      const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 1, connectionTimeoutMillis: 5000 });
      let client: import("pg").PoolClient | null = null;
      try {
        client = await pgPool.connect();
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["billing-on-hands-developer-admin-bootstrap"]);
        const existingAdmin = await client.query("SELECT id FROM public.platform_admins WHERE status = 'active' LIMIT 1");
        if (existingAdmin.rows.length > 0) {
          await client.query("ROLLBACK");
          res.status(409).json({ error: "Developer Super-Admin has already been created." });
          return;
        }
        const argonHash = await hashCloudPassword(passcode);
        await client.query(
          "INSERT INTO public.platform_admins (username, email, password_hash, display_name, status) " +
            "VALUES ($1, $2, $3, 'Developer Super Admin', 'active')",
          [username, username.includes("@") ? username : null, argonHash]
        );
        await client.query("COMMIT");
        const token = issueDeveloperToken(`dev:${username}`);
        res.status(201).json({ authenticated: true, token, actor: `dev:${username}`, username });
      } catch (err) {
        if (client) await client.query("ROLLBACK").catch(() => {});
        console.error("[DeveloperClaim] Persistent Cloud bootstrap failed:", err instanceof Error ? err.message : err);
        res.status(503).json({ error: "Unable to create Developer Super-Admin in the control database. Verify BOH_CONTROL_DATABASE_URL and applied database migrations." });
      } finally {
        client?.release();
        await pgPool.end().catch(() => {});
      }
      return;
    }
    const dbDir = deps.getDbDir();
    const envPasscodeConfigured = Boolean(process.env.BOH_ENROLLMENT_ADMIN_KEY?.trim());
    const envDevConfigured = Boolean(
      process.env.BOH_DEV_USERNAME?.trim() && process.env.BOH_DEV_PASSWORD?.trim()
    );
    if (envPasscodeConfigured || envDevConfigured) {
      res.status(409).json({
        error: "Developer credentials are already configured via environment variables."
      });
      return;
    }

    const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "developer";
    const username = rawUsername || "developer";
    if (!/^[a-z0-9._@-]{3,80}$/.test(username)) {
      res.status(400).json({ error: "Developer username must be 3-80 characters (letters, numbers, ., _, -, @)." });
      return;
    }

    const passcode = typeof req.body?.passcode === "string" ? req.body.passcode.trim() : "";
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: "Choose a developer password/passcode between 6 and 128 characters." });
      return;
    }

    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    const adminPath = resolveWithinDir(dbDir, "enrollment-admin.json");
    const passcodeHash = hashEnrollmentSecret(passcode);

    try {
      fs.writeFileSync(
        adminPath,
        JSON.stringify({ username, passcodeHash, createdAt: new Date().toISOString() }, null, 2),
        { encoding: "utf8", flag: "wx" }
      );
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === "EEXIST") {
        res.status(409).json({ error: "Developer super-admin account has already been claimed." });
        return;
      }
      throw err;
    }

    const cloudDbUrl = getCloudDatabaseUrl();
    if (cloudDbUrl) {
      const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 1, connectionTimeoutMillis: 4000 });
      try {
        const argonHash = await hashCloudPassword(passcode);
        await pgPool.query(
          "INSERT INTO public.platform_admins (username, email, password_hash, display_name, status) " +
            "VALUES ($1, $2, $3, 'Developer Super Admin', 'active') ON CONFLICT (username) DO NOTHING",
          [username, username.includes("@") ? username : null, argonHash]
        );
      } catch (err) {
        if (!isPgMissingRelation(err)) {
          console.warn("[DeveloperClaim] Could not mirror developer account to PostgreSQL:", err instanceof Error ? err.message : err);
        }
      } finally {
        await pgPool.end().catch(() => {});
      }
    }

    const token = issueDeveloperToken(`dev:${username}`);
    res.status(201).json({
      authenticated: true,
      token,
      actor: `dev:${username}`,
      username
    });
  });

  // Strictly Developer / Super-Admin authentication (never accepts customer Store Owner passwords)
  router.post("/unlock", async (req, res) => {
    const dbDir = deps.getDbDir();
    const body = (req.body || {}) as {
      username?: unknown;
      password?: unknown;
      passcode?: unknown;
    };

    const usernameInput = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const passwordInput =
      typeof body.password === "string" && body.password
        ? body.password
        : typeof body.passcode === "string"
          ? body.passcode.trim()
          : "";

    if (!passwordInput) {
      res.status(400).json({ error: "Developer password or passcode is required." });
      return;
    }

    // 1. Check dedicated env developer username + password (works globally across any device)
    const envDevUser = process.env.BOH_DEV_USERNAME?.trim().toLowerCase();
    const envDevPass = process.env.BOH_DEV_PASSWORD?.trim();
    if (envDevUser && envDevPass) {
      if (
        (!usernameInput || safeCompareText(usernameInput, envDevUser)) &&
        safeCompareText(passwordInput, envDevPass)
      ) {
        const token = issueDeveloperToken(`dev:${envDevUser}`);
        res.json({ authenticated: true, token, actor: `dev:${envDevUser}`, username: envDevUser });
        return;
      }
    }

    // 2. Check legacy/direct BOH_ENROLLMENT_ADMIN_KEY
    const envKey = process.env.BOH_ENROLLMENT_ADMIN_KEY?.trim();
    if (envKey && safeCompareText(passwordInput, envKey)) {
      const token = issueDeveloperToken("dev:env_admin");
      res.json({ authenticated: true, token, actor: "dev:env_admin", username: usernameInput || "developer" });
      return;
    }

    // 3. Check Cloud PostgreSQL public.platform_admins (multi-device cloud developer login)
    const cloudDbUrl = getCloudDatabaseUrl();
    if (cloudDbUrl) {
      const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 1, connectionTimeoutMillis: 4000 });
      try {
        const query = usernameInput
          ? "SELECT id, username, password_hash FROM public.platform_admins WHERE status = 'active' AND (lower(username) = $1 OR lower(coalesce(email,'')) = $1) LIMIT 1"
          : "SELECT id, username, password_hash FROM public.platform_admins WHERE status = 'active' ORDER BY created_at ASC LIMIT 1";
        const params = usernameInput ? [usernameInput] : [];
        const adminRow = await pgPool.query<{ id: string; username: string; password_hash: string }>(query, params);
        const found = adminRow.rows[0];
        if (found && (await verifyCloudPassword(passwordInput, found.password_hash))) {
          await pgPool.query("UPDATE public.platform_admins SET last_login_at = now() WHERE id = $1", [found.id]);
          const token = issueDeveloperToken(`dev:${found.username}`);
          res.json({ authenticated: true, token, actor: `dev:${found.username}`, username: found.username });
          return;
        }
      } catch (err) {
        if (!isPgMissingRelation(err)) {
          console.warn("[DeveloperAuth] PostgreSQL admin check failed:", err instanceof Error ? err.message : err);
        }
      } finally {
        await pgPool.end().catch(() => {});
      }
    }

    // 4. Fallback to locally claimed developer admin hash
    const claimed = deps.cloudOnly ? null : readClaimedAdminRecord(dbDir);
    if (claimed) {
      const userMatches = !usernameInput || !claimed.username || safeCompareText(usernameInput, claimed.username);
      if (userMatches && verifyEnrollmentSecret(passwordInput, claimed.passcodeHash)) {
        const token = issueDeveloperToken(`dev:${claimed.username || "claimed_admin"}`);
        res.json({
          authenticated: true,
          token,
          actor: `dev:${claimed.username || "claimed_admin"}`,
          username: claimed.username || "developer"
        });
        return;
      }
      res.status(401).json({ error: "Invalid developer credentials." });
      return;
    }

    if (envDevUser || envKey) {
      res.status(401).json({ error: "Invalid developer credentials." });
      return;
    }

    res.status(409).json({ error: "Developer super-admin account has not been set up yet." });
  });

  // List enrolled customers (Cloud DB registry when connected + local registry merged)
  router.get("/customers", async (req, res) => {
    const actor = requireAuthorizedDeveloper(req, res);
    if (!actor) return;

    const cloudDbUrl = getCloudDatabaseUrl();
    if (deps.cloudOnly && !cloudDbUrl) {
      res.status(503).json({ error: "Developer control database is not configured. Set BOH_CONTROL_DATABASE_URL before managing businesses." });
      return;
    }
    const dbDir = deps.getDbDir();
    const localRecords = deps.cloudOnly ? [] : readEnrollments(dbDir);
    const mergedByClient = new Map<string, EnrolledCustomerRecord>();
    for (const r of localRecords) {
      mergedByClient.set(r.clientId, r);
    }

    if (cloudDbUrl) {
      const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 1, connectionTimeoutMillis: 4500 });
      try {
        const rows = await pgPool.query<{
          client_id: string;
          tenant_id: string;
          shop_id: string;
          license_key: string;
          customer_name: string;
          tenant_slug: string;
          shop_name: string;
          shop_code: string;
          business_type: string;
          operation_mode: "retail" | "wholesale" | "both";
          plan_tier: EnrollmentPlanTier;
          status: EnrollmentStatus;
          owner_name: string;
          owner_email: string | null;
          owner_username: string | null;
          owner_password_hash: string;
          max_shops: number;
          max_devices: number;
          cloud_provisioned: boolean;
          provisioning_note: string;
          expires_at: string | null;
          created_at: string;
          updated_at: string;
        }>(
          "SELECT client_id, tenant_id, shop_id, license_key, customer_name, tenant_slug, shop_name, shop_code, " +
            "business_type, operation_mode, plan_tier, status, owner_name, owner_email, owner_username, owner_password_hash, " +
            "max_shops, max_devices, cloud_provisioned, provisioning_note, expires_at::text, created_at::text, updated_at::text " +
            "FROM public.developer_enrollments_registry ORDER BY created_at DESC"
        );
        for (const r of rows.rows) {
          const mapped: EnrolledCustomerRecord = {
            clientId: r.client_id,
            tenantId: r.tenant_id,
            shopId: r.shop_id,
            licenseKey: r.license_key,
            customerName: r.customer_name,
            tenantSlug: r.tenant_slug,
            shopName: r.shop_name,
            shopCode: r.shop_code,
            businessType: r.business_type,
            operationMode: r.operation_mode,
            planTier: r.plan_tier,
            status: r.status,
            ownerName: r.owner_name,
            ownerEmail: r.owner_email || "",
            ownerUsername: r.owner_username || undefined,
            ownerPasswordHash: r.owner_password_hash,
            maxShops: r.max_shops,
            maxDevices: r.max_devices,
            expiresAt: r.expires_at,
            cloudProvisioned: r.cloud_provisioned,
            provisioningNote: r.provisioning_note,
            createdAt: r.created_at,
            updatedAt: r.updated_at
          };
          mapped.activationToken = buildRecordActivationToken(mapped);
          mergedByClient.set(mapped.clientId, mapped);
        }
      } catch (err) {
        console.error("[DeveloperPortal] Registry query failed:", err instanceof Error ? err.message : err);
        if (deps.cloudOnly) {
          res.status(503).json({ error: "Developer registry is unavailable. Verify the control database connection and migrations." });
          return;
        }
      } finally {
        await pgPool.end().catch(() => {});
      }
    }

    res.json({
      cloudDatabaseConfigured: Boolean(cloudDbUrl),
      customers: [...mergedByClient.values()].map(sanitizeEnrollmentForResponse)
    });
  });

  // Enroll new customer & issue signed Activation Key
  router.post("/customers", async (req, res) => {
    const actor = requireAuthorizedDeveloper(req, res);
    if (!actor) return;

    const cloudDbUrl = getCloudDatabaseUrl();
    if (deps.cloudOnly && !cloudDbUrl) {
      res.status(503).json({ error: "Developer control database is not configured. Set BOH_CONTROL_DATABASE_URL before creating a business." });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
    const shopName = typeof body.shopName === "string" ? body.shopName.trim() : customerName;
    const shopCodeRaw = typeof body.shopCode === "string" ? body.shopCode.trim() : "MAIN-01";
    const shopCode = shopCodeRaw.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20) || "MAIN-01";
    const businessType = typeof body.businessType === "string" ? body.businessType.trim() : "general";
    const operationMode =
      body.operationMode === "retail" || body.operationMode === "wholesale" || body.operationMode === "both"
        ? body.operationMode
        : "both";
    const planTier: EnrollmentPlanTier =
      body.planTier === "remote" || body.planTier === "remote_enterprise"
        ? body.planTier
        : "local";
    const ownerName = typeof body.ownerName === "string" ? body.ownerName.trim() : customerName;
    const ownerEmail = typeof body.ownerEmail === "string" ? body.ownerEmail.trim().toLowerCase() : "";
    const ownerUsername = typeof body.ownerUsername === "string" ? body.ownerUsername.trim().toLowerCase() : "";
    const ownerPassword = typeof body.ownerPassword === "string" ? body.ownerPassword : "";
    const maxShops = Math.max(1, Math.min(100, Number(body.maxShops) || 1));
    const maxDevices = Math.max(1, Math.min(500, Number(body.maxDevices) || (planTier === "remote_enterprise" ? 10 : 3)));
    const customClientId = typeof body.clientId === "string" ? body.clientId.trim().toUpperCase() : "";
    const expiresAt =
      typeof body.expiresAt === "string" && body.expiresAt.trim() ? new Date(body.expiresAt).toISOString() : null;

    if (!customerName || customerName.length < 2) {
      res.status(400).json({ error: "Customer / business name is required." });
      return;
    }
    if (!VALID_BUSINESS_TYPES.has(businessType)) {
      res.status(400).json({ error: "Unsupported business type selected." });
      return;
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(ownerUsername)) {
      res.status(400).json({ error: "Owner username must be 3–32 characters using letters, numbers, dot, underscore or hyphen." });
      return;
    }
    if (ownerEmail && (ownerEmail.length > 200 || !ownerEmail.includes("@"))) {
      res.status(400).json({ error: "Owner email address is invalid." });
      return;
    }
    if (ownerPassword.length < 12) {
      res.status(400).json({ error: "Owner password must be at least 12 characters long." });
      return;
    }
    if (customClientId && !CLIENT_ID_PATTERN.test(customClientId)) {
      res.status(400).json({ error: "Client ID format is invalid." });
      return;
    }

    const dbDir = deps.getDbDir();
    const existing = deps.cloudOnly ? [] : readEnrollments(dbDir);
    const clientId = customClientId || generateClientId();
    if (existing.some(c => c.clientId.toLowerCase() === clientId.toLowerCase())) {
      res.status(409).json({ error: `Client ID "${clientId}" is already enrolled.` });
      return;
    }

    const tenantSlug = slugify(`${customerName}-${clientId.slice(-4)}`);
    let tenantId: string = randomUUID();
    let shopId: string = randomUUID();
    let cloudProvisioned = false;
    let provisioningNote =
      planTier === "local"
        ? "Enrolled as Local-Only license. Customer data stays strictly offline on customer PC/server."
        : deps.cloudOnly
          ? "Provisioning uses the private Developer Control Database connection."
          : "Saved with signed Activation Key. Configure CLOUD_DATABASE_URL (migrations 001–017) to provision live Cloud PostgreSQL.";

    const now = new Date().toISOString();
    const record: EnrolledCustomerRecord = {
      clientId,
      tenantId,
      shopId,
      licenseKey: generateLicenseKey(planTier),
      customerName,
      tenantSlug,
      shopName: shopName || customerName,
      shopCode,
      businessType,
      operationMode,
      planTier,
      status: "active",
      ownerName: ownerName || customerName,
      ownerEmail,
      ownerUsername,
      ownerPasswordHash: hashEnrollmentSecret(ownerPassword),
      maxShops,
      maxDevices,
      expiresAt,
      cloudProvisioned,
      provisioningNote,
      createdAt: now,
      updatedAt: now
    };

    if (cloudDbUrl) {
      const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 2,
        connectionTimeoutMillis: 5000
      });
      try {
        if (planTier === "remote" || planTier === "remote_enterprise") {
          const argonHash = await hashCloudPassword(ownerPassword);
          const userResult = await pgPool.query<{ id: string }>(
            "INSERT INTO public.app_users(email, username, password_hash, display_name, status) " +
              "VALUES ($1, $2, $3, $4, 'active') " +
              "RETURNING id",
            [ownerEmail || null, ownerUsername, argonHash, ownerName || customerName]
          );
          const ownerUserId = userResult.rows[0]?.id;
          if (!ownerUserId) {
            throw new Error("Unable to create or resolve cloud owner account.");
          }

          const provisioned = await provisionRemoteSubscriber(adaptPgPool(pgPool), {
            clientId,
            tenantName: customerName,
            tenantSlug,
            shopName: shopName || customerName,
            shopCode,
            businessType,
            operationMode,
            ownerUserId,
            planTier,
            maxShops,
            maxDevices,
            expiresAt
          });
          tenantId = provisioned.tenantId;
          shopId = provisioned.shopId;
          cloudProvisioned = true;
          provisioningNote = "Provisioned on live Cloud PostgreSQL database with RLS tenant isolation.";
          record.tenantId = tenantId;
          record.shopId = shopId;
          record.cloudProvisioned = true;
          record.provisioningNote = provisioningNote;
        }

        record.activationToken = buildRecordActivationToken(record);
        await persistRemoteDeveloperRegistry(pgPool, record, record.activationToken, actor);
      } catch (err: unknown) {
        if (err && typeof err === "object" && (err as { code?: string }).code === "23505") {
          res.status(409).json({ error: "Owner username or email is already assigned to another account. Use a new owner identity." });
          return;
        }
        const reason = err instanceof Error ? err.message : "Cloud database provisioning error.";
        res.status(502).json({
          error: `Cloud database provisioning failed: ${reason}`
        });
        return;
      } finally {
        await pgPool.end().catch(() => {});
      }
    }

    record.activationToken = buildRecordActivationToken(record);
    if (!deps.cloudOnly) {
      existing.unshift(record);
      writeEnrollments(dbDir, existing);
    }

    res.status(201).json({
      customer: sanitizeEnrollmentForResponse(record)
    });
  });

  // Update customer mode / plan / status & re-issue signed Activation Key
  router.patch("/customers/:clientId", async (req, res) => {
    const actor = requireAuthorizedDeveloper(req, res);
    if (!actor) return;

    if (deps.cloudOnly && !getCloudDatabaseUrl()) {
      res.status(503).json({ error: "Developer control database is not configured. Set BOH_CONTROL_DATABASE_URL before changing a business." });
      return;
    }
    const targetClientId = req.params.clientId.trim();
    const dbDir = deps.getDbDir();
    const records = deps.cloudOnly ? [] : readEnrollments(dbDir);
    let idx = records.findIndex(r => r.clientId.toLowerCase() === targetClientId.toLowerCase());
    let current: EnrolledCustomerRecord | undefined = idx >= 0 ? records[idx] : undefined;

    const cloudDbUrlForLookup = getCloudDatabaseUrl();
    if (!current && cloudDbUrlForLookup) {
      const lookupPool = createVerifiedPostgresPool(cloudDbUrlForLookup, { max: 1, connectionTimeoutMillis: 4500 });
      try {
        const pgFound = await lookupPool.query<{
          client_id: string;
          tenant_id: string;
          shop_id: string;
          license_key: string;
          customer_name: string;
          tenant_slug: string;
          shop_name: string;
          shop_code: string;
          business_type: string;
          operation_mode: "retail" | "wholesale" | "both";
          plan_tier: EnrollmentPlanTier;
          status: EnrollmentStatus;
          owner_name: string;
          owner_email: string | null;
          owner_username: string | null;
          owner_password_hash: string;
          max_shops: number;
          max_devices: number;
          cloud_provisioned: boolean;
          provisioning_note: string;
          expires_at: string | null;
          created_at: string;
          updated_at: string;
        }>(
          "SELECT client_id, tenant_id, shop_id, license_key, customer_name, tenant_slug, shop_name, shop_code, " +
            "business_type, operation_mode, plan_tier, status, owner_name, owner_email, owner_username, owner_password_hash, " +
            "max_shops, max_devices, cloud_provisioned, provisioning_note, expires_at::text, created_at::text, updated_at::text " +
            "FROM public.developer_enrollments_registry WHERE lower(client_id) = lower($1) LIMIT 1",
          [targetClientId]
        );
        const r = pgFound.rows[0];
        if (r) {
          current = {
            clientId: r.client_id,
            tenantId: r.tenant_id,
            shopId: r.shop_id,
            licenseKey: r.license_key,
            customerName: r.customer_name,
            tenantSlug: r.tenant_slug,
            shopName: r.shop_name,
            shopCode: r.shop_code,
            businessType: r.business_type,
            operationMode: r.operation_mode,
            planTier: r.plan_tier,
            status: r.status,
            ownerName: r.owner_name,
            ownerEmail: r.owner_email || "",
            ownerUsername: r.owner_username || undefined,
            ownerPasswordHash: r.owner_password_hash,
            maxShops: r.max_shops,
            maxDevices: r.max_devices,
            expiresAt: r.expires_at,
            cloudProvisioned: r.cloud_provisioned,
            provisioningNote: r.provisioning_note,
            createdAt: r.created_at,
            updatedAt: r.updated_at
          };
          records.unshift(current);
          idx = 0;
        }
      } catch (err) {
        console.error("[DeveloperPortal] Developer registry lookup failed:", err instanceof Error ? err.message : err);
        if (deps.cloudOnly) {
          res.status(503).json({ error: "Developer registry is unavailable. Verify the control database connection and migrations." });
          return;
        }
      } finally {
        await lookupPool.end().catch(() => {});
      }
    }

    if (!current || idx < 0) {
      res.status(404).json({ error: "Enrolled customer not found." });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const nextPlanTier: EnrollmentPlanTier =
      body.planTier === "local" || body.planTier === "remote" || body.planTier === "remote_enterprise"
        ? body.planTier
        : current.planTier;
    const nextStatus: EnrollmentStatus =
      body.status === "active" || body.status === "grace" || body.status === "suspended" || body.status === "cancelled"
        ? body.status
        : current.status;
    const nextBusinessType =
      typeof body.businessType === "string" && VALID_BUSINESS_TYPES.has(body.businessType.trim())
        ? body.businessType.trim()
        : current.businessType;
    const nextMaxShops = body.maxShops !== undefined ? Math.max(1, Math.min(100, Number(body.maxShops) || 1)) : current.maxShops;
    const nextMaxDevices =
      body.maxDevices !== undefined ? Math.max(1, Math.min(500, Number(body.maxDevices) || 1)) : current.maxDevices;

    const updated: EnrolledCustomerRecord = {
      ...current,
      planTier: nextPlanTier,
      status: nextStatus,
      businessType: nextBusinessType,
      maxShops: nextMaxShops,
      maxDevices: nextMaxDevices,
      updatedAt: new Date().toISOString()
    };

    const cloudDbUrl = getCloudDatabaseUrl();
    if (cloudDbUrl) {
      const pgPool = createVerifiedPostgresPool(cloudDbUrl, { max: 2, connectionTimeoutMillis: 5000 });
      try {
        if (current.cloudProvisioned) {
          await updateRemoteSubscriptionState(adaptPgPool(pgPool), {
            clientId: current.clientId,
            planTier: nextPlanTier,
            status: nextPlanTier === "local" ? "inactive" : nextStatus
          });
        } else if (nextPlanTier === "remote" || nextPlanTier === "remote_enterprise") {
          // Upgrade local -> remote subscriber in Cloud PostgreSQL
          const userResult = await pgPool.query<{ id: string }>(
            "INSERT INTO public.app_users(email, username, password_hash, display_name, status) " +
              "VALUES ($1, $2, $3, $4, 'active') " +
              "RETURNING id",
            [current.ownerEmail || null, current.ownerUsername, await hashCloudPassword(randomBytes(16).toString("hex")), current.ownerName]
          );
          const ownerUserId = userResult.rows[0]?.id;
          if (ownerUserId) {
            const provisioned = await provisionRemoteSubscriber(adaptPgPool(pgPool), {
              clientId: current.clientId,
              tenantName: current.customerName,
              tenantSlug: current.tenantSlug,
              shopName: current.shopName,
              shopCode: current.shopCode,
              businessType: nextBusinessType,
              operationMode: current.operationMode,
              ownerUserId,
              planTier: nextPlanTier,
              maxShops: nextMaxShops,
              maxDevices: nextMaxDevices,
              expiresAt: current.expiresAt ?? null
            });
            updated.tenantId = provisioned.tenantId;
            updated.shopId = provisioned.shopId;
            updated.cloudProvisioned = true;
            updated.provisioningNote = "Upgraded & provisioned on live Cloud PostgreSQL database.";
          }
        }
        updated.activationToken = buildRecordActivationToken(updated);
        await persistRemoteDeveloperRegistry(pgPool, updated, updated.activationToken, actor);
      } catch (err: unknown) {
        if (err && typeof err === "object" && (err as { code?: string }).code === "23505") {
          res.status(409).json({ error: "Owner username or email is already assigned to another account." });
          return;
        }
        const msg = err instanceof Error ? err.message : "Failed to update cloud subscription.";
        res.status(502).json({ error: msg });
        return;
      } finally {
        await pgPool.end().catch(() => {});
      }
    }

    updated.activationToken = buildRecordActivationToken(updated);
    if (!deps.cloudOnly) {
      records[idx] = updated;
      writeEnrollments(dbDir, records);
    }

    res.json({
      customer: sanitizeEnrollmentForResponse(updated)
    });
  });

  // Developer Super-Admin control over the running local installation instance
  router.get("/local-instance", (req, res) => {
    if (deps.cloudOnly) {
      res.status(404).json({ error: "Local installation controls are not available in the Cloud Developer Portal." });
      return;
    }
    const actor = requireAuthorizedDeveloper(req, res);
    if (!actor) return;

    const dbDir = deps.getDbDir();
    const syncConfig = readLocalCloudSyncConfig(dbDir);
    const outbox = readLocalOutbox(dbDir);
    const lock = deps.instanceControl?.getInstallLock() ?? {
      businessModeLocked: false,
      businessType: deps.readDb()?.business?.businessType || null
    };

    res.json({
      installLock: lock,
      cloudSync: {
        clientId: syncConfig.clientId,
        deviceId: syncConfig.deviceId,
        deviceName: syncConfig.deviceName,
        planTier: syncConfig.planTier,
        cloudSyncEnabled: syncConfig.cloudSyncEnabled,
        subscriptionStatus: syncConfig.subscriptionStatus,
        cloudApiBaseUrl: syncConfig.cloudApiBaseUrl,
        tenantId: syncConfig.tenantId,
        shopId: syncConfig.shopId,
        licenseKey: syncConfig.licenseKey || null,
        licensedBusinessType: syncConfig.licensedBusinessType || null,
        maxShops: syncConfig.maxShops ?? 1,
        maxDevices: syncConfig.maxDevices ?? 3,
        entitlementSource: syncConfig.entitlementSource || "default_local",
        outboxPendingCount: outbox.filter(e => e.status === "pending").length
      }
    });
  });

  router.post("/local-instance/apply", (req, res) => {
    if (deps.cloudOnly) {
      res.status(404).json({ error: "Local installation controls are not available in the Cloud Developer Portal." });
      return;
    }
    const actor = requireAuthorizedDeveloper(req, res);
    if (!actor) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const dbDir = deps.getDbDir();
    const records = readEnrollments(dbDir);

    // Either apply an enrolled customer profile directly or set explicit developer overrides
    const customerClientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
    const matchedCustomer = customerClientId
      ? records.find(r => r.clientId.toLowerCase() === customerClientId.toLowerCase())
      : undefined;

    if (customerClientId && !matchedCustomer) {
      res.status(404).json({ error: `Enrolled customer "${customerClientId}" not found.` });
      return;
    }

    const planTier: EnrollmentPlanTier = matchedCustomer
      ? matchedCustomer.planTier
      : body.planTier === "remote" || body.planTier === "remote_enterprise"
        ? body.planTier
        : "local";
    const status: EnrollmentStatus = matchedCustomer
      ? matchedCustomer.status
      : body.subscriptionStatus === "active" ||
          body.subscriptionStatus === "grace" ||
          body.subscriptionStatus === "suspended" ||
          body.subscriptionStatus === "cancelled"
        ? body.subscriptionStatus
        : planTier === "local"
          ? "cancelled"
          : "active";

    const nextBusinessType =
      matchedCustomer?.businessType ||
      (typeof body.businessType === "string" && VALID_BUSINESS_TYPES.has(body.businessType.trim())
        ? body.businessType.trim()
        : undefined);

    if (body.unlockBusinessMode === true && deps.instanceControl) {
      deps.instanceControl.setInstallLock(null);
    } else if (nextBusinessType && deps.instanceControl) {
      deps.instanceControl.setInstallLock(nextBusinessType);
      deps.instanceControl.updateBusinessModeInDb(nextBusinessType);
    }

    const updatedConfig = applyEntitlementToLocalConfig(dbDir, {
      clientId: matchedCustomer?.clientId || (typeof body.clientIdOverride === "string" ? body.clientIdOverride.trim() : undefined),
      tenantId: matchedCustomer?.tenantId || (typeof body.tenantId === "string" ? body.tenantId.trim() : undefined),
      shopId: matchedCustomer?.shopId || (typeof body.shopId === "string" ? body.shopId.trim() : undefined),
      cloudApiBaseUrl: typeof body.cloudApiBaseUrl === "string" ? body.cloudApiBaseUrl.trim() : undefined,
      planTier,
      subscriptionStatus: planTier === "local" ? "inactive" : status,
      licenseKey: matchedCustomer?.licenseKey || `DEV-${planTier.toUpperCase()}`,
      licensedBusinessType: nextBusinessType || null,
      maxShops: matchedCustomer?.maxShops || (typeof body.maxShops === "number" ? body.maxShops : 1),
      maxDevices: matchedCustomer?.maxDevices || (typeof body.maxDevices === "number" ? body.maxDevices : 3),
      expiresAt: matchedCustomer?.expiresAt ?? null,
      entitlementSource: "developer_portal"
    });

    const issuedToken = signActivationToken({
      clientId: updatedConfig.clientId,
      tenantId: updatedConfig.tenantId || randomUUID(),
      shopId: updatedConfig.shopId || randomUUID(),
      licenseKey: updatedConfig.licenseKey || generateLicenseKey(planTier),
      planTier: updatedConfig.planTier,
      status: updatedConfig.subscriptionStatus === "inactive" ? "active" : updatedConfig.subscriptionStatus,
      businessType: updatedConfig.licensedBusinessType || deps.readDb()?.business?.businessType || "general",
      operationMode: "both",
      maxShops: updatedConfig.maxShops ?? 1,
      maxDevices: updatedConfig.maxDevices ?? 3,
      expiresAt: updatedConfig.expiresAt ?? null
    });

    res.json({
      appliedBy: actor,
      installLock: deps.instanceControl?.getInstallLock() ?? null,
      config: {
        ...updatedConfig,
        entitlementSig: undefined
      },
      activationToken: issuedToken
    });
  });

  return router;
}
