import test from "node:test";
import assert from "node:assert/strict";
import { planMigrationHistoryReconciliation } from "./migrationHistory.ts";

const files = ["001_core.sql", "002_finance.sql", "026_payment_reversal_foundation.sql"];

test("imports a known legacy history only when canonical history is empty", () => {
  assert.deepEqual(
    planMigrationHistoryReconciliation(files, [], ["001_core.sql", "002_finance.sql"]),
    { importLegacy: ["001_core.sql", "002_finance.sql"] },
  );
});

test("accepts a canonical history that already contains every legacy entry", () => {
  assert.deepEqual(
    planMigrationHistoryReconciliation(
      files,
      ["001_core.sql", "002_finance.sql", "026_payment_reversal_foundation.sql"],
      ["001_core.sql", "002_finance.sql"],
    ),
    { importLegacy: [] },
  );
});

test("fails closed when legacy history references files absent from this repository", () => {
  assert.throws(
    () => planMigrationHistoryReconciliation(files, [], ["20261220145831_restrict_rls_auto_enable_execution"]),
    /filenames absent from docs\/sql/,
  );
});

test("fails closed when a non-empty canonical history is missing legacy entries", () => {
  assert.throws(
    () => planMigrationHistoryReconciliation(
      files,
      ["001_core.sql"],
      ["001_core.sql", "002_finance.sql"],
    ),
    /histories diverge/,
  );
});

test("rejects duplicate legacy history filenames instead of silently collapsing them", () => {
  assert.throws(
    () => planMigrationHistoryReconciliation(files, [], ["001_core.sql", "001_core.sql"]),
    /duplicate filenames/,
  );
});

test("does not treat canonical-only migrations as legacy-history corruption", () => {
  assert.deepEqual(
    planMigrationHistoryReconciliation(
      files,
      ["001_core.sql", "002_finance.sql", "026_payment_reversal_foundation.sql"],
      ["001_core.sql"],
    ),
    { importLegacy: [] },
  );
});

test("reports no import when neither migration history table exists", () => {
  assert.deepEqual(
    planMigrationHistoryReconciliation(files, [], []),
    { importLegacy: [] },
  );
});
