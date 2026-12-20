import type { PoolConfig } from "pg";

export interface VerifiedPostgresConnection {
  connectionString: string;
  ssl: NonNullable<PoolConfig["ssl"]>;
}

/**
 * Parse a server-only PostgreSQL URL and force certificate verification.
 *
 * pg-connection-string SSL query options can override the PoolConfig.ssl
 * object. Strip those options after validating the requested TLS mode, then
 * provide the verified TLS options directly to node-postgres.
 */
export function prepareVerifiedPostgresConnection(
  databaseUrl: string,
  requireExplicitTlsMode = false
): VerifiedPostgresConnection {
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

  const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
  if (sslMode === "disable") {
    throw new Error("Cloud PostgreSQL connections must use TLS; sslmode=disable is not allowed.");
  }
  if (
    requireExplicitTlsMode &&
    !["require", "verify-ca", "verify-full"].includes(sslMode ?? "")
  ) {
    throw new Error("CLOUD_DATABASE_URL must enforce TLS using sslmode=require or stronger.");
  }
  if (sslMode && !["require", "verify-ca", "verify-full"].includes(sslMode)) {
    throw new Error("PostgreSQL sslmode must be require, verify-ca or verify-full.");
  }

  // Do not let URL options silently replace the verified TLS configuration.
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) {
    parsed.searchParams.delete(key);
  }

  return {
    connectionString: parsed.toString(),
    ssl: { rejectUnauthorized: true }
  };
}
