import express, { type Express } from "express";
import { Pool } from "pg";
import type { DatabaseState } from "../../types.js";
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
import { createQuotationRouter } from "./quotationRoutes.ts";
import { createDeliveryChallanRouter } from "./deliveryChallanRoutes.ts";
import { createOffersRouter } from "./offersRoutes.ts";
import { createLoyaltySettingsRouter } from "./loyaltySettingsRoutes.ts";
import { createLiquorTaxSettingsRouter } from "./liquorTaxSettingsRoutes.ts";
import { createCloudMunimjiRouter } from "./cloudMunimjiRoutes.ts";
import { createCloudEnrollmentRouter } from "../cloudEnrollmentRouter.ts";
import { CloudAuthorizationError, CloudSubscriptionError } from "./tenantTransaction.ts";
import { prepareVerifiedPostgresConnection } from "./postgresTls.ts";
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
  const { connectionString, ssl } = prepareVerifiedPostgresConnection(
    config.databaseUrl,
    true
  );

  const pool = new Pool({
    connectionString,
    ssl,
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

  // Bootstrap uploads can represent a customer's complete local database. Keep
  // the larger allowance isolated to that endpoint; normal Cloud API requests
  // remain capped at 1 MB and incremental mutation batches at 2 MB.
  app.use((req, res, next) => {
    const pathname = req.path;
    if (req.method === "POST" &&
        (/^\/api\/v2\/tenants\/[^/]+\/shops\/[^/]+\/liquor\/purchases\/scan$/.test(pathname) ||
         /^\/api\/v2\/tenants\/[^/]+\/shops\/[^/]+\/liquor\/products\/scan$/.test(pathname) ||
         /^\/api\/v2\/tenants\/[^/]+\/shops\/[^/]+\/invoices\/scan$/.test(pathname))) {
      return express.json({ limit: "4mb", strict: true })(req, res, next);
    }

    if (req.method === "POST" &&
        /^\/api\/v2\/tenants\/[^/]+\/shops\/[^/]+\/sync\/bootstrap$/.test(pathname)) {
      return express.json({ limit: "50mb", strict: true })(req, res, next);
    }
    if (req.method === "POST" &&
        /^\/api\/v2\/tenants\/[^/]+\/shops\/[^/]+\/sync\/push$/.test(pathname)) {
      return express.json({ limit: "2mb", strict: true })(req, res, next);
    }
    return next();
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

  // Internal Pradipayan Developer Portal. Cloud deployments use a dedicated
  // control-plane DB credential; the customer-facing runtime role is never
  // granted access to platform_admins or developer registry tables.
  const developerPortalRouter = createCloudEnrollmentRouter({
    getDbDir: () => "/tmp/boh-developer-portal",
    readDb: () => ({} as DatabaseState),
    cloudOnly: true,
    getCloudDatabaseUrl: () => process.env.BOH_CONTROL_DATABASE_URL?.trim() || ""
  });
  app.use("/api/enrollment", developerPortalRouter);
  app.use("/api/developer", developerPortalRouter);

  const cloudRateLimiter = new PostgresCloudRateLimitGate(cloudPool);
  app.use("/api/auth", createCloudAuthRouter({
    pool: cloudPool,
    allowedOrigins: config.allowedOrigins,
    rateLimiter: cloudRateLimiter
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
  app.use("/api/v2", createQuotationRouter(cloudPool));
  app.use("/api/v2", createDeliveryChallanRouter(cloudPool));
  app.use("/api/v2", createOffersRouter(cloudPool));
  app.use("/api/v2", createLoyaltySettingsRouter(cloudPool));
  app.use("/api/v2", createLiquorTaxSettingsRouter(cloudPool));
  app.use("/api/v2", createCloudMunimjiRouter(cloudPool, undefined, undefined, cloudRateLimiter));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Cloud API endpoint not found." });
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const parserStatus = error && typeof error === "object" && "status" in error
      ? Number((error as { status?: unknown }).status)
      : 0;
    if (parserStatus === 413) {
      res.status(413).json({ error: "Request payload exceeds the endpoint size limit." });
      return;
    }
    if (parserStatus === 400) {
      res.status(400).json({ error: "Request body must contain valid JSON." });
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
 * Verifies the cloud connection uses a dedicated login role that inherits
 * only the reviewed runtime privileges. Privileged role membership, schema
 * creation, and ownership of application tables are rejected before listen.
 */
export async function assertCloudRuntimeDatabaseRole(pool: Pool): Promise<void> {
  const result = await pool.query<{
    role_name: string;
    can_login: boolean;
    is_superuser: boolean;
    bypasses_rls: boolean;
    can_create_role: boolean;
    can_create_db: boolean;
    can_replicate: boolean;
    runtime_usage: boolean;
    guard_member: boolean;
    migration_member: boolean;
    unexpected_role_membership: boolean;
    forbidden_table_privileges: boolean;
    owns_public_tables: boolean;
    public_schema_create: boolean;
    private_schema_create: boolean;
    database_create: boolean;
  }>(
    "SELECT r.rolname AS role_name, r.rolcanlogin AS can_login, " +
      "r.rolsuper AS is_superuser, r.rolbypassrls AS bypasses_rls, " +
      "r.rolcreaterole AS can_create_role, r.rolcreatedb AS can_create_db, " +
      "r.rolreplication AS can_replicate, " +
      "pg_has_role(current_user, 'billing_app_runtime', 'usage') AS runtime_usage, " +
      "pg_has_role(current_user, 'billing_rls_guard', 'member') AS guard_member, " +
      "pg_has_role(current_user, 'billing_migration_owner', 'member') AS migration_member, " +
      "EXISTS (SELECT 1 FROM pg_roles inherited " +
      "WHERE inherited.rolname NOT IN (r.rolname, 'billing_app_runtime') " +
      "AND pg_has_role(current_user, inherited.oid, 'member')) AS unexpected_role_membership, " +
      "(has_table_privilege(current_user, 'public.app_users', 'SELECT') OR " +
      "has_table_privilege(current_user, 'public.app_password_reset_tokens', 'SELECT') OR " +
      "has_table_privilege(current_user, 'public.shop_memberships', 'INSERT') OR " +
      "has_table_privilege(current_user, 'public.tenant_memberships', 'UPDATE')) " +
      "AS forbidden_table_privileges, " +
      "EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
      "WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relowner = r.oid) " +
      "AS owns_public_tables, " +
      "has_schema_privilege(current_user, 'public', 'CREATE') AS public_schema_create, " +
      "has_schema_privilege(current_user, 'app_private', 'CREATE') AS private_schema_create, " +
      "has_database_privilege(current_user, current_database(), 'CREATE') AS database_create " +
      "FROM pg_roles r WHERE r.rolname = current_user"
  );
  const role = result.rows[0];
  if (
    !role ||
    !role.can_login ||
    role.is_superuser ||
    role.bypasses_rls ||
    role.can_create_role ||
    role.can_create_db ||
    role.can_replicate ||
    !role.runtime_usage ||
    role.guard_member ||
    role.migration_member ||
    role.unexpected_role_membership ||
    role.forbidden_table_privileges ||
    role.owns_public_tables ||
    role.public_schema_create ||
    role.private_schema_create ||
    role.database_create
  ) {
    throw new Error(
      "Cloud database login must be a dedicated least-privilege login inheriting billing_app_runtime only; it cannot inherit other roles, access protected identity tables, own application tables, create schemas/databases, or belong to privileged roles."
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
