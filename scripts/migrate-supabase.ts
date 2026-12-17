/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Idempotent PostgreSQL / Supabase migration runner for Billing On Hand.
 * Reads CLOUD_DATABASE_URL (or DATABASE_URL) and applies docs/sql/001..017 in order.
 */

import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Pool } from "pg";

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
    if (!parsed.searchParams.get("sslmode")) {
      parsed.searchParams.set("sslmode", "require");
      connectionString = parsed.toString();
    }
  } catch {
    console.error("Database URL is not a valid PostgreSQL connection string.");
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
    await pool.query(
      "CREATE TABLE IF NOT EXISTS public._boh_schema_migrations (" +
        "filename text PRIMARY KEY, " +
        "applied_at timestamptz NOT NULL DEFAULT now()" +
        ")"
    );

    const appliedRes = await pool.query<{ filename: string }>(
      "SELECT filename FROM public._boh_schema_migrations"
    );
    const applied = new Set(appliedRes.rows.map(r => r.filename));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[skip] ${file} (already applied)`);
        continue;
      }

      const fullPath = path.join(sqlDir, file);
      const rawSql = fs.readFileSync(fullPath, "utf8");
      // Supabase cloud Postgres manages database roles and table ownership internally;
      // strip raw CREATE ROLE, OWNER TO, and SET ROLE statements to prevent permission errors.
      const sql = rawSql
        .split("\n")
        .filter(line => {
          const upper = line.trim().toUpperCase();
          return (
            !upper.startsWith("CREATE ROLE ") &&
            !upper.includes(" OWNER TO ") &&
            !upper.startsWith("SET ROLE ")
          );
        })
        .join("\n");

      console.log(`[apply] ${file}...`);
      await pool.query(sql);
      await pool.query(
        "INSERT INTO public._boh_schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [file]
      );
      console.log(`[done]  ${file}`);
    }

    console.log("All SQL migrations are up to date.");
  } finally {
    await pool.end();
  }
}

main().catch(err => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
