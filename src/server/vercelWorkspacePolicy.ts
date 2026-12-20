/**
 * Controls the temporary legacy JSON workspace bridge on Vercel.
 * It is disabled by default because it stores one global workspace, not tenant-scoped data.
 */
export function isLegacyVercelWorkspaceEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.BOH_ENABLE_LEGACY_VERCEL_WORKSPACE?.trim().toLowerCase();
  return value === "true" || value === "1";
}
