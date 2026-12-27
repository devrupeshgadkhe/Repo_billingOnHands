/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Express, Request, Response } from "express";
import { assertCloudRuntimeDatabaseRole, createCloudApplication, type CloudApplication } from "./cloud/cloudServer.ts";
import { readCloudServerConfig, type CloudServerConfig } from "./cloud/cloudServerConfig.ts";
import { flushServerlessStateToPg, syncServerlessStateFromPg } from "./serverlessWorkspaceStore.ts";
import { isLegacyVercelWorkspaceEnabled } from "./vercelWorkspacePolicy.ts";

interface VercelNodeRequest extends IncomingMessage {
  body?: unknown;
  _body?: boolean;
  query?: Record<string, string | string[] | undefined>;
}

interface LocalAppHandle {
  app: Express;
  dbDir: string;
  invalidateServerCaches: () => void;
}

let cachedCloudApp: CloudApplication | null = null;
let cachedCloudConfigError: string | null = null;
let cachedCloudKey = "";
let cachedCloudRoleCheck: Promise<void> | null = null;
let cachedLocalAppPromise: Promise<LocalAppHandle> | null = null;

function buildVercelNormalizedEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };

  // Support both explicit CLOUD_DATABASE_URL and Vercel/Supabase Postgres env vars
  let dbUrl = env.CLOUD_DATABASE_URL?.trim() || "";
  if (!dbUrl && env.VERCEL === "1") {
    dbUrl = (env.POSTGRES_URL || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL || "").trim();
  }
  if (dbUrl) {
    try {
      const parsed = new URL(dbUrl);
      const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
      if ((parsed.protocol === "postgres:" || parsed.protocol === "postgresql:") && !sslMode) {
        parsed.searchParams.set("sslmode", "require");
        dbUrl = parsed.toString();
      }
    } catch {
      // Leave validation to readCloudServerConfig
    }
    env.CLOUD_DATABASE_URL = dbUrl;
  }

  // Derive strict HTTPS origins automatically from Vercel deployment variables if omitted
  const explicitOrigins = (env.CLOUD_ALLOWED_ORIGINS || "")
    .split(",")
    .map(v => v.trim())
    .filter(Boolean);

  const vercelHostCandidates = [
    env.VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_BRANCH_URL,
    env.VERCEL_URL
  ]
    .map(v => (typeof v === "string" ? v.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "") : ""))
    .filter(Boolean)
    .map(host => `https://${host}`);

  const mergedOrigins = [...new Set([...explicitOrigins, ...vercelHostCandidates])];
  if (mergedOrigins.length > 0) {
    env.CLOUD_ALLOWED_ORIGINS = mergedOrigins.join(",");
  }

  if (!env.CLOUD_TRUST_PROXY_HOPS?.trim()) {
    env.CLOUD_TRUST_PROXY_HOPS = "1";
  }

  return env;
}

function getCloudAppState(): { app: Express | null; configError: string | null } {
  const env = buildVercelNormalizedEnv();
  const cacheKey = `${env.CLOUD_DATABASE_URL || ""}|${env.CLOUD_ALLOWED_ORIGINS || ""}|${env.CLOUD_TRUST_PROXY_HOPS || ""}`;

  if (cachedCloudKey === cacheKey && (cachedCloudApp || cachedCloudConfigError)) {
    return { app: cachedCloudApp?.app ?? null, configError: cachedCloudConfigError };
  }

  cachedCloudKey = cacheKey;
  cachedCloudApp = null;
  cachedCloudConfigError = null;
  cachedCloudRoleCheck = null;

  try {
    const config: CloudServerConfig = readCloudServerConfig(env);
    cachedCloudApp = createCloudApplication(config);
    return { app: cachedCloudApp.app, configError: null };
  } catch (err) {
    cachedCloudConfigError = err instanceof Error ? err.message : "Cloud database configuration is missing.";
    return { app: null, configError: cachedCloudConfigError };
  }
}


function logCloudRuntimeRoleFailure(error: unknown): void {
  const candidate = error && typeof error === "object" ? error as {
    name?: unknown;
    message?: unknown;
    code?: unknown;
  } : {};
  const rawMessage = typeof candidate.message === "string" ? candidate.message : String(error);
  const safeMessage = rawMessage
    .replace(/postgres(?:ql)?:\\/\\/[^\\s"'\x60]+/gi, "[redacted database URL]")
    .replace(/((?:password|passwd|pwd)\\s*[=:]\\s*)[^\\s,;]+/gi, "$1[redacted]");
  console.error("[BillingOnHand] Cloud runtime database role verification failed", {
    name: typeof candidate.name === "string" ? candidate.name : "Error",
    code: typeof candidate.code === "string" ? candidate.code : undefined,
    message: safeMessage.slice(0, 1000)
  });
}

async function verifyCloudRuntimeDatabaseRole(): Promise<void> {
  if (!cachedCloudApp) {
    throw new Error("Cloud application is not configured.");
  }
  if (!cachedCloudRoleCheck) {
    cachedCloudRoleCheck = assertCloudRuntimeDatabaseRole(cachedCloudApp.pool).catch(error => {
      cachedCloudRoleCheck = null;
      throw error;
    });
  }
  await cachedCloudRoleCheck;
}

async function getLocalAppState(): Promise<LocalAppHandle> {
  process.env.BOH_SERVERLESS = "1";
  if (!cachedLocalAppPromise) {
    cachedLocalAppPromise = import("../../server.ts").then(mod => ({
      app: mod.app as Express,
      dbDir: mod.getDbDir(),
      invalidateServerCaches: mod.invalidateServerCaches
    }));
  }
  return cachedLocalAppPromise;
}

function restoreRewrittenUrl(req: VercelNodeRequest): string {
  const rawUrl = req.url || "/";
  const parsed = new URL(rawUrl, "https://vercel.local");
  const rewrittenPath = parsed.searchParams.get("__boh_path");
  if (rewrittenPath) {
    parsed.searchParams.delete("__boh_path");
    const cleanPath = rewrittenPath.startsWith("/") ? rewrittenPath : `/${rewrittenPath}`;
    if (
      (cleanPath.startsWith("/api/") || cleanPath === "/api" || cleanPath === "/health" || cleanPath === "/health/ready") &&
      !cleanPath.includes("..")
    ) {
      const qs = parsed.searchParams.toString();
      const restored = qs ? `${cleanPath}?${qs}` : cleanPath;
      req.url = restored;
      return cleanPath;
    }
  }
  return parsed.pathname;
}

async function readLoginBodyIfUnparsed(req: VercelNodeRequest): Promise<Record<string, unknown>> {
  if (req.body !== undefined) {
    req._body = true;
    return (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 64 * 1024;
  await new Promise<void>((resolve) => {
    req.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes <= maxBytes) chunks.push(buf);
    });
    req.on("end", () => resolve());
    req.on("error", () => resolve());
  });

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  let parsedBody: Record<string, unknown> = {};
  if (raw) {
    try {
      const candidate = JSON.parse(raw);
      if (candidate && typeof candidate === "object") {
        parsedBody = candidate as Record<string, unknown>;
      }
    } catch {
      parsedBody = {};
    }
  }
  req.body = parsedBody;
  req._body = true;
  return parsedBody;
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function stripWildcardCorsForDeveloperRoutes(res: ServerResponse, req: VercelNodeRequest): void {
  const originalSetHeader = res.setHeader.bind(res);
  res.setHeader = ((name: string, value: number | string | readonly string[]) => {
    if (name.toLowerCase() === "access-control-allow-origin" && value === "*") {
      const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
      if (!origin) return res;
      const host = typeof req.headers.host === "string" ? req.headers.host : "";
      if (host && (origin === `https://${host}` || origin === `http://${host}`)) {
        return originalSetHeader(name, origin);
      }
      return res;
    }
    return originalSetHeader(name, value);
  }) as typeof res.setHeader;
}

export async function vercelHandler(req: VercelNodeRequest, res: ServerResponse): Promise<void> {
  // Ensure pre-parsed Vercel body skips duplicate stream reads inside Express body-parser
  if (req.body !== undefined) {
    req._body = true;
  }

  const pathname = restoreRewrittenUrl(req);
  const method = (req.method || "GET").toUpperCase();

  // 1. Platform health probes
  if (pathname === "/health" || pathname === "/health/ready") {
    const { app: cloudApp, configError } = getCloudAppState();
    if (cloudApp) {
      if (pathname === "/health/ready") {
        try {
          await verifyCloudRuntimeDatabaseRole();
        } catch (error) {
          logCloudRuntimeRoleFailure(error);
          sendJson(res, 503, { status: "not_ready", database: "runtime_role_unverified" });
          return;
        }
      }
      cloudApp(req as unknown as Request, res as unknown as Response);
      return;
    }
    if (pathname === "/health") {
      sendJson(res, 200, {
        status: "ok",
        service: "billing-on-hand-vercel",
        cloudDatabaseConfigured: false
      });
      return;
    }
    sendJson(res, 503, {
      status: "not_ready",
      database: "not_configured",
      error: configError || "CLOUD_DATABASE_URL is not configured."
    });
    return;
  }

  // 2. Cloud API routes (Supabase PostgreSQL + HttpOnly cookies)
  const isDefinitelyCloudRoute =
    pathname === "/api/auth/csrf" ||
    pathname === "/api/auth/logout" ||
    pathname.startsWith("/api/enrollment/") ||
    pathname === "/api/enrollment" ||
    pathname.startsWith("/api/developer/") ||
    pathname === "/api/developer" ||
    pathname.startsWith("/api/context/") ||
    pathname === "/api/context" ||
    pathname.startsWith("/api/v2/") ||
    pathname === "/api/v2";

  if (isDefinitelyCloudRoute) {
    const { app: cloudApp, configError } = getCloudAppState();
    if (!cloudApp) {
      sendJson(res, 503, {
        error: configError || "Cloud database is not configured in environment variables."
      });
      return;
    }
    // CSRF bootstrap is stateless; all other cloud API routes access PostgreSQL.
    if (pathname !== "/api/auth/csrf") {
      try {
        await verifyCloudRuntimeDatabaseRole();
      } catch (error) {
        logCloudRuntimeRoleFailure(error);
        sendJson(res, 503, { error: "Cloud database runtime role is not authorized." });
        return;
      }
    }
    cloudApp(req as unknown as Request, res as unknown as Response);
    return;
  }

  // Distinguish Cloud Workspace email login (CSRF + cookie) from Local POS username login
  if (pathname === "/api/auth/login" && method === "POST") {
    const body = await readLoginBodyIfUnparsed(req);
    const hasCloudSignals = Boolean(
      (typeof body.email === "string" && body.email.trim()) ||
        req.headers["x-csrf-token"]
    );
    if (hasCloudSignals) {
      const { app: cloudApp, configError } = getCloudAppState();
      if (!cloudApp) {
        sendJson(res, 503, {
          error: configError || "Cloud database is not configured in environment variables."
        });
        return;
      }
      try {
        await verifyCloudRuntimeDatabaseRole();
      } catch {
        sendJson(res, 503, { error: "Cloud database runtime role is not authorized." });
        return;
      }
      cloudApp(req as unknown as Request, res as unknown as Response);
      return;
    }
  }

  // 3. Legacy single-workspace APIs are not a multi-tenant SaaS data plane.
  // Keep the old JSON workspace disabled on Vercel unless an operator explicitly
  // enables a temporary migration window. Electron/local deployments are unaffected.
  if (!isLegacyVercelWorkspaceEnabled(process.env)) {
    sendJson(res, 503, {
      error: "Legacy single-workspace APIs are disabled on Vercel. Use the cloud workspace API; developer enrollment and public table ordering must be migrated before being re-enabled.",
      code: "LEGACY_WORKSPACE_DISABLED"
    });
    return;
  }

  // 3. Developer Portal, Licensing, Customer Table Order & Store App API routes
  if (pathname.startsWith("/api/developer") || pathname.startsWith("/api/enrollment")) {
    stripWildcardCorsForDeveloperRoutes(res, req);
  }

  const { app: localApp, dbDir, invalidateServerCaches } = await getLocalAppState();
  const syncCtx = await syncServerlessStateFromPg(dbDir, invalidateServerCaches);

  if (syncCtx.active) {
    const originalEnd = res.end.bind(res);
    let endFlushed = false;
    res.end = ((...args: any[]) => {
      if (endFlushed) {
        return originalEnd(...args);
      }
      endFlushed = true;
      void flushServerlessStateToPg(dbDir, syncCtx, method).finally(() => {
        originalEnd(...args);
      });
      return res;
    }) as typeof res.end;
  }

  localApp(req as unknown as Request, res as unknown as Response);
}
