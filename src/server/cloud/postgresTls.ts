import { Pool, type PoolConfig } from "pg";

// Supabase Root 2021 CA (public certificate; valid through 2031-04-26).
// Source: https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
const SUPABASE_ROOT_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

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

  const isSupabaseHost =
    parsed.hostname.endsWith(".supabase.co") ||
    parsed.hostname.endsWith(".pooler.supabase.com");

  return {
    connectionString: parsed.toString(),
    // Trust Supabase's private CA while retaining certificate and hostname checks.
    ssl: isSupabaseHost
      ? { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true }
      : { rejectUnauthorized: true }
  };
}

/** Create a node-postgres pool with verified TLS for Supabase and public CAs elsewhere. */
export function createVerifiedPostgresPool(
  databaseUrl: string,
  options: Omit<PoolConfig, "connectionString" | "ssl"> = {}
): Pool {
  const connection = prepareVerifiedPostgresConnection(databaseUrl);
  return new Pool({
    ...options,
    connectionString: connection.connectionString,
    ssl: connection.ssl
  });
}
