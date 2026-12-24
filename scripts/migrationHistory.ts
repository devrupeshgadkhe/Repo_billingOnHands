/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure safety checks for importing the legacy public migration history.
 */

export type MigrationHistoryPlan = {
  importLegacy: string[];
};

/**
 * The legacy history may be imported only when it is known to belong to this
 * repository and the canonical history is empty. Once canonical history exists,
 * the legacy table must be a subset of it; missing entries indicate drift.
 *
 * Canonical-only entries are expected because the new runner keeps advancing
 * the private history table while retaining the old table for auditability.
 */
export function planMigrationHistoryReconciliation(
  localMigrationFiles: readonly string[],
  canonicalApplied: readonly string[],
  legacyApplied: readonly string[],
): MigrationHistoryPlan {
  const local = new Set(localMigrationFiles);
  const canonical = new Set(canonicalApplied);
  const legacy = new Set(legacyApplied);

  if (legacy.size !== legacyApplied.length) {
    throw new Error("Legacy migration history contains duplicate filenames.");
  }

  const unknownLegacy = [...legacy].filter(filename => !local.has(filename));
  if (unknownLegacy.length > 0) {
    throw new Error(
      "Legacy migration history contains filenames absent from docs/sql: " +
      unknownLegacy.sort().join(", ") +
      ". Reconcile migration history manually; no rows were imported or removed.",
    );
  }

  const missingFromCanonical = [...legacy].filter(filename => !canonical.has(filename));
  if (canonical.size > 0 && missingFromCanonical.length > 0) {
    throw new Error(
      "Legacy and canonical migration histories diverge. Missing from boh_migrations.schema_migrations: " +
      missingFromCanonical.sort().join(", ") +
      ". Reconcile migration history manually; no rows were imported or removed.",
    );
  }

  return { importLegacy: canonical.size === 0 ? [...legacy].sort() : [] };
}
