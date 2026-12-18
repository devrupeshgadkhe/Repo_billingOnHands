export interface CloudServerConfig {
  databaseUrl: string;
  allowedOrigins: string[];
  port: number;
  trustProxyHops: number;
}

function requiredEnvironmentValue(
  env: NodeJS.ProcessEnv,
  key: string
): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`Missing required cloud environment variable: ${key}`);
  return value;
}

/**
 * Reads only cloud-prefixed variables so local/Electron configuration cannot
 * accidentally activate or configure the cloud service.
 */
export function readCloudServerConfig(
  env: NodeJS.ProcessEnv = process.env
): CloudServerConfig {
  const databaseUrl = requiredEnvironmentValue(env, "CLOUD_DATABASE_URL");
  let parsedDatabaseUrl: URL;
  try {
    parsedDatabaseUrl = new URL(databaseUrl);
  } catch {
    throw new Error("CLOUD_DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  if (
    !["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol) ||
    !parsedDatabaseUrl.hostname ||
    !parsedDatabaseUrl.username
  ) {
    throw new Error("CLOUD_DATABASE_URL must identify a PostgreSQL host and runtime login.");
  }

  if (!["require", "verify-ca", "verify-full"].includes(parsedDatabaseUrl.searchParams.get("sslmode") ?? "")) {
    throw new Error("CLOUD_DATABASE_URL must enforce TLS using sslmode=require or stronger.");
  }

  const rawOrigins = requiredEnvironmentValue(env, "CLOUD_ALLOWED_ORIGINS");
  const configuredOrigins = rawOrigins.split(",").map(value => value.trim()).filter(Boolean);
  // Vercel supplies the exact hostname for each Preview deployment. Add it
  // explicitly so branch-specific preview URLs pass the same strict origin
  // validation without opening CORS to wildcard domains.
  const vercelOrigins = [env.VERCEL_URL, env.VERCEL_PROJECT_PRODUCTION_URL]
    .map(value => value?.trim())
    .filter((value): value is string => Boolean(value))
    .map(host => `https://${host}`);
  const allowedOrigins = [...new Set([...configuredOrigins, ...vercelOrigins])];
  if (allowedOrigins.length === 0) {
    throw new Error("CLOUD_ALLOWED_ORIGINS must contain at least one trusted HTTPS origin.");
  }

  for (const origin of allowedOrigins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("Every CLOUD_ALLOWED_ORIGINS entry must be an exact HTTPS origin without a path.");
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== origin ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("Every CLOUD_ALLOWED_ORIGINS entry must be an exact HTTPS origin without a path.");
    }
  }

  const rawPort = env.CLOUD_PORT?.trim() || "8080";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("CLOUD_PORT must be an integer between 1 and 65535.");
  }

  const rawProxyHops = requiredEnvironmentValue(env, "CLOUD_TRUST_PROXY_HOPS");
  if (!/^\d+$/.test(rawProxyHops)) {
    throw new Error("CLOUD_TRUST_PROXY_HOPS must be an explicit non-negative integer.");
  }
  const trustProxyHops = Number(rawProxyHops);
  if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops > 10) {
    throw new Error("CLOUD_TRUST_PROXY_HOPS must be between 0 and 10.");
  }

  return { databaseUrl, allowedOrigins, port, trustProxyHops };
}
