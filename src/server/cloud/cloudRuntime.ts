import {
  createCloudDatabasePool,
  type CloudDatabasePool,
  type PgPoolFactory
} from "./dbPool.ts";
import {
  resolvePersistenceConfig,
  type RuntimeEnvironment
} from "./runtimeConfig.ts";

export type CloudRuntime =
  | Readonly<{
      mode: "local";
      close(): Promise<void>;
    }>
  | Readonly<{
      mode: "cloud";
      database: CloudDatabasePool;
      close(): Promise<void>;
    }>;

export interface CloudRuntimeOptions {
  poolFactory?: PgPoolFactory;
  verifyDatabaseOnStart?: boolean;
}

/**
 * Creates an isolated persistence runtime.
 * Local mode never constructs or contacts PostgreSQL.
 * Cloud mode fails startup if the pool cannot pass its database health check.
 */
export async function createPersistenceRuntime(
  env: RuntimeEnvironment,
  options: CloudRuntimeOptions = {}
): Promise<CloudRuntime> {
  const config = resolvePersistenceConfig(env);

  if (config.mode === "local") {
    return Object.freeze({
      mode: "local" as const,
      async close() {}
    });
  }

  const database = createCloudDatabasePool(config, options.poolFactory);

  try {
    if (options.verifyDatabaseOnStart !== false) {
      await database.healthCheck();
    }
  } catch (error) {
    await database.close();
    throw new Error(
      "Cloud PostgreSQL startup check failed. Verify server-side database configuration and connectivity.",
      { cause: error }
    );
  }

  return Object.freeze({
    mode: "cloud" as const,
    database,
    close: () => database.close()
  });
}
