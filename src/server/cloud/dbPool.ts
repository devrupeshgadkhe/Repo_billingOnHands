import { Pool, type PoolConfig } from "pg";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";
import type { CloudRuntimeConfig } from "./runtimeConfig.ts";
import { prepareVerifiedPostgresConnection } from "./postgresTls.ts";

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
  return prepareVerifiedPostgresConnection(databaseUrl).connectionString;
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

  const { connectionString, ssl } = prepareVerifiedPostgresConnection(config.databaseUrl);

  const poolConfig: PoolConfig = {
    connectionString,
    ssl,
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
