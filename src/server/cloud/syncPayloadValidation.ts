export interface SyncJsonLimits {
  maxDepth: number;
  maxNodes: number;
  maxArrayLength: number;
  maxStringLength: number;
  maxObjectKeys: number;
}

export const SYNC_BOOTSTRAP_SNAPSHOT_LIMITS: SyncJsonLimits = Object.freeze({
  maxDepth: 40,
  maxNodes: 500_000,
  maxArrayLength: 100_000,
  maxStringLength: 8 * 1024 * 1024,
  maxObjectKeys: 100_000
});

export const SYNC_PUSH_BODY_LIMITS: SyncJsonLimits = Object.freeze({
  maxDepth: 24,
  maxNodes: 50_000,
  maxArrayLength: 10_000,
  maxStringLength: 256 * 1024,
  maxObjectKeys: 10_000
});

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

/**
 * Iterative structural validation for already-parsed JSON. Iteration avoids
 * recursive stack exhaustion while bounding the work performed on each body.
 */
export function validateSyncJsonObject(value: unknown, limits: SyncJsonLimits): string | null {
  if (!isJsonObject(value)) return "must be a JSON object";

  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let visited = 0;

  while (pending.length > 0) {
    const current = pending.pop()!;
    visited += 1;
    if (visited > limits.maxNodes) return "contains too many values";
    if (current.depth > limits.maxDepth) return "is nested too deeply";

    if (typeof current.value === "string") {
      if (current.value.length > limits.maxStringLength) return "contains an oversized string";
      continue;
    }
    if (current.value === null || typeof current.value === "boolean" || typeof current.value === "number") {
      if (typeof current.value === "number" && !Number.isFinite(current.value)) return "contains a non-finite number";
      continue;
    }
    if (Array.isArray(current.value)) {
      if (current.value.length > limits.maxArrayLength) return "contains an oversized array";
      for (const entry of current.value) pending.push({ value: entry, depth: current.depth + 1 });
      continue;
    }
    if (isJsonObject(current.value)) {
      const keys = Object.keys(current.value);
      if (keys.length > limits.maxObjectKeys) return "contains too many object properties";
      for (const key of keys) {
        if (key.length > 256) return "contains an oversized property name";
        pending.push({ value: current.value[key], depth: current.depth + 1 });
      }
      continue;
    }
    return "contains a value that is not valid JSON";
  }

  return null;
}

export function validateBootstrapSnapshot(value: unknown): string | null {
  return validateSyncJsonObject(value, SYNC_BOOTSTRAP_SNAPSHOT_LIMITS);
}

export function validateSyncPushBody(value: unknown): string | null {
  return validateSyncJsonObject(value, SYNC_PUSH_BODY_LIMITS);
}

export function isValidSyncClientTimestamp(value: string): boolean {
  return value.length <= 64 &&
    /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?(?:Z|[+-]\\d{2}:?\\d{2})$/i.test(value) &&
    Number.isFinite(Date.parse(value));
}
