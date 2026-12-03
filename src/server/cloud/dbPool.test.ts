import assert from "node:assert/strict";
import test from "node:test";
import {
  createCloudDatabasePool,
  type PgPoolFactory
} from "./dbPool.ts";
import type { PoolConfig } from "pg";

function captureFactory(
  callback: (config: PoolConfig) => void
): PgPoolFactory {
  return (config) => {
    callback(config);
    return {
      async connect() {
        return {
          async query<Row = unknown>() {
            return { rows: [] as Row[], rowCount: 0 };
          },
          release() {}
        };
      },
      async query<Row = unknown>() {
        return { rows: [] as Row[], rowCount: 0 };
      },
      async end() {}
    };
  };
}

test("cloud pool enforces certificate-verified TLS and bounded settings", () => {
  let captured: PoolConfig | undefined;
  const pool = createCloudDatabasePool(
    {
      mode: "cloud",
      databaseUrl: "postgresql://app:secret@db.example.test:5432/billing"
    },
    captureFactory((config) => {
      captured = config;
    })
  );

  assert.ok(captured);
  assert.deepEqual(captured.ssl, { rejectUnauthorized: true });
  assert.equal(captured.max, 10);
  assert.equal(captured.connectionTimeoutMillis, 5_000);
  assert.equal(captured.idleTimeoutMillis, 30_000);
  assert.equal(captured.query_timeout, 15_000);
  assert.equal(captured.application_name, "billing-on-hand-cloud-api");
  assert.equal(captured.connectionString?.includes("secret"), true);
  assert.equal(typeof pool.close, "function");
});

test("cloud pool rejects local mode", () => {
  assert.throws(
    () => createCloudDatabasePool({ mode: "local" }),
    /cannot be created in local/
  );
});

test("cloud pool rejects non-PostgreSQL URLs and missing database names", () => {
  assert.throws(
    () => createCloudDatabasePool(
      { mode: "cloud", databaseUrl: "https://example.test/db" },
      captureFactory(() => {})
    ),
    /postgres/
  );
  assert.throws(
    () => createCloudDatabasePool(
      { mode: "cloud", databaseUrl: "postgres://db.example.test/" },
      captureFactory(() => {})
    ),
    /host and database name/
  );
});

test("cloud pool rejects TLS-disabled connection URLs", () => {
  assert.throws(
    () => createCloudDatabasePool(
      {
        mode: "cloud",
        databaseUrl: "postgres://app:secret@db.example.test/billing?sslmode=disable"
      },
      captureFactory(() => {})
    ),
    /TLS/
  );
});

test("connection string TLS overrides are removed before driver configuration", () => {
  let captured: PoolConfig | undefined;
  createCloudDatabasePool(
    {
      mode: "cloud",
      databaseUrl: "postgres://app:secret@db.example.test/billing?sslmode=require&sslrootcert=%2Ftmp%2Fca.pem"
    },
    captureFactory((config) => {
      captured = config;
    })
  );

  assert.ok(captured);
  assert.deepEqual(captured.ssl, { rejectUnauthorized: true });
  assert.equal(captured.connectionString?.includes("sslmode"), false);
  assert.equal(captured.connectionString?.includes("sslrootcert"), false);
});

test("pool health check uses a minimal SELECT and close ends the pool", async () => {
  const queries: string[] = [];
  let closed = false;
  const factory: PgPoolFactory = () => ({
    async connect() {
      return {
        async query<Row = unknown>() {
          return { rows: [] as Row[], rowCount: 0 };
        },
        release() {}
      };
    },
    async query<Row = unknown>(sql: string) {
      queries.push(sql);
      return { rows: [] as Row[], rowCount: 0 };
    },
    async end() {
      closed = true;
    }
  });

  const pool = createCloudDatabasePool(
    {
      mode: "cloud",
      databaseUrl: "postgres://app:secret@db.example.test/billing"
    },
    factory
  );

  await pool.healthCheck();
  await pool.close();

  assert.deepEqual(queries, ["SELECT 1"]);
  assert.equal(closed, true);
});
