/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Idempotent PostgreSQL / Supabase migration runner for Billing On Hand.
 * Reads CLOUD_DATABASE_URL (or DATABASE_URL) and applies every numbered docs/sql migration in order.
 */

import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Pool } from "pg";
import { planMigrationHistoryReconciliation } from "./migrationHistory.ts";

dotenv.config({ override: true });

async function main() {
  const rawUrl = (process.env.CLOUD_DATABASE_URL || process.env.DATABASE_URL || "").trim();
  if (!rawUrl) {
    console.error("Missing CLOUD_DATABASE_URL or DATABASE_URL environment variable.");
    process.exit(1);
  }

  let connectionString = rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname || !parsed.username) {
      throw new Error("Database URL must identify a PostgreSQL host and login.");
    }

    const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
    const allowInsecureLocal = process.env.MIGRATION_ALLOW_INSECURE_LOCAL_DB === "1" &&
      ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);

    if (!sslMode) {
      parsed.searchParams.set("sslmode", "require");
    } else if (!["require", "verify-ca", "verify-full"].includes(sslMode) && !allowInsecureLocal) {
      throw new Error("Database migrations require sslmode=require or stronger. The insecure local-test override is restricted to loopback hosts.");
    }

    connectionString = parsed.toString();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Database URL is not a valid PostgreSQL connection string.");
    process.exit(1);
  }

  const sqlDir = path.resolve(process.cwd(), "docs", "sql");
  const files = fs
    .readdirSync(sqlDir)
    .filter(f => /^\d{3}_.+\.sql$/i.test(f))
    .sort((a, b) => a.localeCompare(b));

  if (files.length === 0) {
    console.error("No numbered SQL migrations found in docs/sql.");
    process.exit(1);
  }

  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10000
  });

  try {
    // Read-only diagnostic mode: inspect migration metadata without creating
    // schemas/tables, importing history, applying SQL, or changing privileges.
    if (process.argv.includes("--check-history")) {
      const existence = await pool.query<{ canonical_exists: boolean; legacy_exists: boolean }>(
        "SELECT to_regclass('boh_migrations.schema_migrations') IS NOT NULL AS canonical_exists, " +
        "to_regclass('public._boh_schema_migrations') IS NOT NULL AS legacy_exists"
      );
      const canonicalExists = existence.rows[0]?.canonical_exists === true;
      const legacyExists = existence.rows[0]?.legacy_exists === true;
      const [canonicalRes, legacyRes] = await Promise.all([
        canonicalExists
          ? pool.query<{ filename: string }>("SELECT filename FROM boh_migrations.schema_migrations ORDER BY filename")
          : Promise.resolve({ rows: [] as { filename: string }[] }),
        legacyExists
          ? pool.query<{ filename: string }>("SELECT filename FROM public._boh_schema_migrations ORDER BY filename")
          : Promise.resolve({ rows: [] as { filename: string }[] }),
      ]);
      const plan = planMigrationHistoryReconciliation(
        files,
        canonicalRes.rows.map(row => row.filename),
        legacyRes.rows.map(row => row.filename),
      );
      console.log("Read-only migration history check passed.");
      console.log(`Canonical table: ${canonicalExists ? "present" : "absent"} (${canonicalRes.rows.length} entries).`);
      console.log(`Legacy table: ${legacyExists ? "present" : "absent"} (${legacyRes.rows.length} entries).`);
      if (plan.importLegacy.length > 0) {
        console.log(`Would import ${plan.importLegacy.length} validated legacy entries on a normal migration run; no changes were made.`);
      } else {
        console.log("No legacy history import is required; no changes were made.");
      }
      return;
    }

    await pool.query("CREATE SCHEMA IF NOT EXISTS boh_migrations");
    await pool.query("REVOKE ALL ON SCHEMA boh_migrations FROM PUBLIC");
    await pool.query(
      "CREATE TABLE IF NOT EXISTS boh_migrations.schema_migrations (" +
        "filename text PRIMARY KEY, " +
        "applied_at timestamptz NOT NULL DEFAULT now()" +
        ")"
    );
    await pool.query("REVOKE ALL ON TABLE boh_migrations.schema_migrations FROM PUBLIC");

    // Reconcile legacy history without destructive DDL. The public table is
    // retained until an operator explicitly resolves the historical mismatch.
    const legacyExists = await pool.query<{ exists: boolean }>(
      "SELECT to_regclass('public._boh_schema_migrations') IS NOT NULL AS exists"
    );
    if (legacyExists.rows[0]?.exists) {
      const [legacyRes, canonicalRes] = await Promise.all([
        pool.query<{ filename: string }>(
          "SELECT filename FROM public._boh_schema_migrations ORDER BY filename"
        ),
        pool.query<{ filename: string }>(
          "SELECT filename FROM boh_migrations.schema_migrations ORDER BY filename"
        ),
      ]);
      const plan = planMigrationHistoryReconciliation(
        files,
        canonicalRes.rows.map(row => row.filename),
        legacyRes.rows.map(row => row.filename),
      );

      for (const filename of plan.importLegacy) {
        await pool.query(
          "INSERT INTO boh_migrations.schema_migrations(filename, applied_at) " +
          "SELECT filename, applied_at FROM public._boh_schema_migrations WHERE filename=$1 " +
          "ON CONFLICT (filename) DO NOTHING",
          [filename],
        );
      }
      if (plan.importLegacy.length > 0) {
        console.log(`Imported ${plan.importLegacy.length} validated legacy migration history entries.`);
      } else {
        console.log("Legacy migration history is consistent; retaining the legacy table unchanged.");
      }
    }

    const appliedRes = await pool.query<{ filename: string }>(
      "SELECT filename FROM boh_migrations.schema_migrations"
    );
    const applied = new Set(appliedRes.rows.map(r => r.filename));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[skip] ${file} (already applied)`);
        continue;
      }

      const fullPath = path.join(sqlDir, file);
      const rawSql = fs.readFileSync(fullPath, "utf8");
      // Preserve role provisioning and SECURITY DEFINER ownership statements.
      // Removing these statements can leave privileged functions owned by the
      // migration login instead of the narrowly-scoped RLS guard role.
      console.log(`[apply] ${file}...`);
      await pool.query(rawSql);
      await pool.query(
        "INSERT INTO boh_migrations.schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [file]
      );
      console.log(`[done]  ${file}`);
    }

    // Fail closed unless the managed database has the exact least-privilege
    // roles and every SECURITY DEFINER helper is owned by billing_rls_guard.
    const roleResult = await pool.query<{
      rolname: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
      rolcanlogin: boolean;
    }>(
      "SELECT rolname, rolsuper, rolbypassrls, rolcanlogin " +
        "FROM pg_roles WHERE rolname = ANY($1::text[])",
      [["billing_migration_owner", "billing_rls_guard", "billing_app_runtime"]]
    );
    const roles = new Map(roleResult.rows.map(role => [role.rolname, role]));
    const migrationOwner = roles.get("billing_migration_owner");
    const guard = roles.get("billing_rls_guard");
    const runtime = roles.get("billing_app_runtime");

    if (!migrationOwner || migrationOwner.rolsuper || migrationOwner.rolcanlogin || migrationOwner.rolbypassrls) {
      throw new Error("Database role check failed: billing_migration_owner must be NOLOGIN, NOBYPASSRLS and non-superuser.");
    }
    if (!guard || guard.rolsuper || guard.rolcanlogin || !guard.rolbypassrls) {
      throw new Error("Database role check failed: billing_rls_guard must be NOLOGIN, BYPASSRLS and non-superuser.");
    }
    if (!runtime || runtime.rolsuper || runtime.rolcanlogin || runtime.rolbypassrls) {
      throw new Error("Database role check failed: billing_app_runtime must be NOLOGIN, NOBYPASSRLS and non-superuser.");
    }

    const unsafeFunctions = await pool.query<{ signature: string; owner: string }>(
      "SELECT p.oid::regprocedure::text AS signature, r.rolname AS owner " +
        "FROM pg_proc p " +
        "JOIN pg_namespace n ON n.oid = p.pronamespace " +
        "JOIN pg_roles r ON r.oid = p.proowner " +
        "WHERE n.nspname = 'app_private' AND p.prosecdef AND r.rolname <> 'billing_rls_guard' " +
        "ORDER BY p.oid::regprocedure::text"
    );
    if (unsafeFunctions.rows.length > 0) {
      const summary = unsafeFunctions.rows.map(row => `${row.signature} (owner: ${row.owner})`).join(", ");
      throw new Error("SECURITY DEFINER ownership check failed; expected billing_rls_guard: " + summary);
    }

    console.log("Database role and SECURITY DEFINER ownership checks passed.");
    console.log("All SQL migrations are up to date.");
  } finally {
    await pool.end();
  }
}

main().catch(err => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
