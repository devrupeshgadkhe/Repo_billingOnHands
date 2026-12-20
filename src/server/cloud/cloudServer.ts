import express, { type Express } from "express";
import { Pool, type PoolConfig } from "pg";
import { createCloudAuthRouter } from "./authRoutes.ts";
import { readCloudServerConfig, type CloudServerConfig } from "./cloudServerConfig.ts";
import { PostgresCloudRateLimitGate } from "./postgresRateLimit.ts";
import { createTenantContextRouter } from "./tenantContextRoutes.ts";
import { createShopProfileRouter } from "./shopProfileRoutes.ts";
import { createPartyRouter } from "./partyRoutes.ts";
import { createCatalogStockRouter } from "./catalogStockRoutes.ts";
import { createLiquorRouter } from "./liquorRoutes.ts";
import { createInvoiceRouter } from "./invoiceRoutes.ts";
import { createFinanceRouter } from "./financeRoutes.ts";
import { createRestaurantRouter } from "./restaurantRoutes.ts";
import { createServiceCentreRouter } from "./serviceCentreRoutes.ts";
import { createSyncRouter } from "./syncRoutes.ts";
import { createStaffRouter } from "./staffRoutes.ts";
import { CloudAuthorizationError, CloudSubscriptionError } from "./tenantTransaction.ts";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";

function adaptPool(pool: Pool): CloudPgPool {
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

export interface CloudApplication {
  app: Express;
  pool: Pool;
  close(): Promise<void>;
}

/**
 * Dedicated cloud-only application. It deliberately does not import the local
 * server, JSON persistence, Vite, Electron or any local business routes.
 */
export function createCloudApplication(
  config: CloudServerConfig = readCloudServerConfig()
): CloudApplication {
  let connectionString = config.databaseUrl;
  let sslConfig: PoolConfig["ssl"] | undefined;
  try {
    const parsedUrl = new URL(config.databaseUrl);
    const sslMode = (parsedUrl.searchParams.get("sslmode") || "").toLowerCase();
    const parsedHost = parsedUrl.hostname.toLowerCase();
    const isManagedSupabaseOnVercel =
      process.env.VERCEL === "1" &&
      (parsedHost.endsWith(".supabase.co") || parsedHost.endsWith(".supabase.com")) &&
      sslMode !== "verify-full" &&
      sslMode !== "verify-ca";
    if (process.env.CLOUD_PG_SSL_NO_VERIFY === "1" || isManagedSupabaseOnVercel) {
      for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) {
        parsedUrl.searchParams.delete(key);
      }
      connectionString = parsedUrl.toString();
      sslConfig = { rejectUnauthorized: false };
    }
  } catch {
    // Let Pool report invalid URL if malformed
  }

  const pool = new Pool({
    connectionString,
    ...(sslConfig ? { ssl: sslConfig } : {}),
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    application_name: "billing-on-hand-cloud-api"
  });
  const cloudPool = adaptPool(pool);
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxyHops);

  const allowedOrigins = new Set(config.allowedOrigins);
  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (origin && !allowedOrigins.has(origin)) {
      res.status(403).json({ error: "Origin is not allowed." });
      return;
    }
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") {
      if (!origin) {
        res.status(403).json({ error: "Origin is not allowed." });
        return;
      }
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token, Idempotency-Key");
      res.setHeader("Access-Control-Max-Age", "600");
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: "1mb", strict: true }));

  app.get("/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ status: "ok", service: "billing-on-hand-cloud-api" });
  });

  app.get("/health/ready", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ status: "ready", database: "connected" });
    } catch {
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ status: "not_ready", database: "unavailable" });
    }
  });

  app.use("/api/auth", createCloudAuthRouter({
    pool: cloudPool,
    allowedOrigins: config.allowedOrigins,
    rateLimiter: new PostgresCloudRateLimitGate(cloudPool)
  }));
  app.use("/api/context", createTenantContextRouter(cloudPool));
  app.use("/api/v2", createShopProfileRouter(cloudPool));
  app.use("/api/v2", createPartyRouter(cloudPool));
  app.use("/api/v2", createCatalogStockRouter(cloudPool));
  app.use("/api/v2", createLiquorRouter(cloudPool));
  app.use("/api/v2", createInvoiceRouter(cloudPool));
  app.use("/api/v2", createFinanceRouter(cloudPool));
  app.use("/api/v2", createRestaurantRouter(cloudPool));
  app.use("/api/v2", createServiceCentreRouter(cloudPool));
  app.use("/api/v2", createSyncRouter(cloudPool));
  app.use("/api/v2", createStaffRouter(cloudPool));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Cloud API endpoint not found." });
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof CloudSubscriptionError) {
      res.status(403).json({ error: error.message, code: error.code });
      return;
    }
    if (error instanceof CloudAuthorizationError) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.status(500).json({ error: "Cloud API request failed." });
  });

  return {
    app,
    pool,
    async close() {
      await pool.end();
    }
  };
}

/**
 * Verifies the supplied connection is a non-superuser, non-BYPASSRLS member
 * of the reviewed runtime role before the HTTP listener is opened.
 */
export async function assertCloudRuntimeDatabaseRole(pool: Pool): Promise<void> {
  const result = await pool.query<{
    role_name: string;
    is_superuser: boolean;
    bypasses_rls: boolean;
    runtime_member: boolean;
  }>(
    "SELECT r.rolname AS role_name, r.rolsuper AS is_superuser, " +
      "r.rolbypassrls AS bypasses_rls, " +
      "pg_has_role(current_user, 'billing_app_runtime', 'member') AS runtime_member " +
      "FROM pg_roles r WHERE r.rolname = current_user"
  );
  const role = result.rows[0];
  if (
    !role ||
    role.is_superuser ||
    role.bypasses_rls ||
    !role.runtime_member
  ) {
    throw new Error(
      "Cloud database login must be a non-superuser, NOBYPASSRLS member of billing_app_runtime."
    );
  }
}

export async function startCloudServer(
  config: CloudServerConfig = readCloudServerConfig()
): Promise<{ application: CloudApplication; port: number }> {
  const application = createCloudApplication(config);
  try {
    await application.pool.query("SELECT 1");
    await assertCloudRuntimeDatabaseRole(application.pool);
    const server = await new Promise<import("node:http").Server>((resolve, reject) => {
      const listener = application.app.listen(config.port, "0.0.0.0", () => resolve(listener));
      listener.once("error", reject);
    });
    server.on("close", () => {
      void application.close();
    });
    const address = server.address();
    const port = address && typeof address !== "string" ? address.port : config.port;
    console.info(`Billing On Hand cloud API listening on port ${port}`);
    return { application, port };
  } catch (error) {
    await application.close();
    throw error;
  }
}
