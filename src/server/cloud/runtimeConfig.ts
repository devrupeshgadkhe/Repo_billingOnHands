export type PersistenceMode = "local" | "cloud";

export type CloudRuntimeConfig =
  | Readonly<{ mode: "local" }>
  | Readonly<{ mode: "cloud"; databaseUrl: string }>;

export type RuntimeEnvironment = Readonly<Record<string, string | undefined>>;

/**
 * Resolve persistence mode without an implicit fallback.
 * Local remains the default so existing Electron/offline startup is unchanged.
 * Cloud mode fails closed when its server-only connection string is missing.
 * Never serialize this configuration into an API response or renderer payload.
 */
export function resolvePersistenceConfig(
  env: RuntimeEnvironment
): CloudRuntimeConfig {
  const configuredMode = (env.BOH_STORAGE_MODE ?? "local").trim().toLowerCase();

  if (configuredMode !== "local" && configuredMode !== "cloud") {
    throw new Error("BOH_STORAGE_MODE must be either 'local' or 'cloud'.");
  }

  if (configuredMode === "local") {
    return Object.freeze({ mode: "local" });
  }

  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required when BOH_STORAGE_MODE=cloud.");
  }

  return Object.freeze({ mode: "cloud", databaseUrl });
}
