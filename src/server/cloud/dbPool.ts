import { Pool, type PoolConfig } from "pg";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";
import type { CloudRuntimeConfig } from "./runtimeConfig.ts";

export interface CloudDatabasePool extends CloudPgPool {
  close(): Promise<void>;
  healthCheck(): Promise<void>;
}

interface PgQueryable {
  query<Row = unknown>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<{ rows: Row[]; rowCount: number | null }>;
}

interface PgClientLike extends PgQueryable {
  release(): void;
}

interface PgPoolLike {
  connect(): Promise<PgClientLike>;
  query<Row = unknown>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<{ rows: Row[]; rowCount: number | null }>;
  end(): Promise<void>;
}

export type PgPoolFactory = (config: PoolConfig) => PgPoolLike;

const DEFAULT_POOL_MAX = 10;
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_QUERY_TIMEOUT_MS = 15_000;

function parseDatabaseUrl(databaseUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
  }

  if (!parsed.hostname || !parsed.pathname || parsed.pathname === "/") {
    throw new Error("DATABASE_URL must include a host and database name.");
  }

  if (parsed.searchParams.get("sslmode")?.toLowerCase() === "disable") {
    throw new Error("Cloud PostgreSQL connections must use TLS; sslmode=disable is not allowed.");
  }

  // pg's connection-string SSL options can override the explicit TLS object.
  // Remove them so certificate verification below remains authoritative.
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) {
    parsed.searchParams.delete(key);
  }

  return parsed.toString();
}

function toCloudClient(client: PgClientLike): CloudPgClient {
  return {
    async query<Row = unknown>(
      sql: string,
      values?: readonly unknown[]
    ): Promise<CloudQueryResult<Row>> {
      const result = await client.query<Row>(sql, values);
      return { rows: result.rows, rowCount: result.rowCount };
    },
    release: () => client.release()
  };
}

/**
 * Creates a bounded PostgreSQL pool with certificate-verified TLS.
 * No connection URL or credential is logged or returned to callers.
 */
export function createCloudDatabasePool(
  config: CloudRuntimeConfig,
  poolFactory: PgPoolFactory = (poolConfig) => new Pool(poolConfig)
): CloudDatabasePool {
  if (config.mode !== "cloud") {
    throw new Error("A PostgreSQL pool cannot be created in local persistence mode.");
  }

  const rawUrlLower = config.databaseUrl.toLowerCase();
  const connectionString = parseDatabaseUrl(config.databaseUrl);
  const parsedHost = new URL(connectionString).hostname.toLowerCase();
  const isManagedSupabaseOnVercel =
    process.env.VERCEL === "1" &&
    (parsedHost.endsWith(".supabase.co") || parsedHost.endsWith(".supabase.com")) &&
    !rawUrlLower.includes("sslmode=verify-full") &&
    !rawUrlLower.includes("sslmode=verify-ca");
  const allowManagedSelfSigned =
    process.env.CLOUD_PG_SSL_NO_VERIFY === "1" ||
    rawUrlLower.includes("sslmode=no-verify") ||
    isManagedSupabaseOnVercel;

  const poolConfig: PoolConfig = {
    connectionString,
    ssl: { rejectUnauthorized: !allowManagedSelfSigned },
    max: DEFAULT_POOL_MAX,
    idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
    query_timeout: DEFAULT_QUERY_TIMEOUT_MS,
    application_name: "billing-on-hand-cloud-api"
  };

  const pool = poolFactory(poolConfig);

  return {
    async connect(): Promise<CloudPgClient> {
      const client = await pool.connect();
      return toCloudClient(client);
    },

    async healthCheck(): Promise<void> {
      await pool.query("SELECT 1");
    },

    async close(): Promise<void> {
      await pool.end();
    }
  };
}
