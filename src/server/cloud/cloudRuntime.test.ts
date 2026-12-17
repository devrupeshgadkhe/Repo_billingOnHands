import assert from "node:assert/strict";
import test from "node:test";
import {
  createPersistenceRuntime
} from "./cloudRuntime.ts";
import type {
  PgPoolFactory
} from "./dbPool.ts";

test("local runtime never creates a PostgreSQL pool", async () => {
  let poolCreated = false;
  const factory: PgPoolFactory = () => {
    poolCreated = true;
    throw new Error("must not be called");
  };

  const runtime = await createPersistenceRuntime(
    { BOH_STORAGE_MODE: "local", DATABASE_URL: "postgres://unused" },
    { poolFactory: factory }
  );

  assert.equal(runtime.mode, "local");
  assert.equal(poolCreated, false);
  await runtime.close();
});

test("cloud runtime verifies database before returning", async () => {
  const statements: string[] = [];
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
      statements.push(sql);
      return { rows: [] as Row[], rowCount: 0 };
    },
    async end() {
      closed = true;
    }
  });

  const runtime = await createPersistenceRuntime(
    {
      BOH_STORAGE_MODE: "cloud",
      DATABASE_URL: "postgres://app:secret@db.example.test/billing"
    },
    { poolFactory: factory }
  );

  assert.equal(runtime.mode, "cloud");
  assert.deepEqual(statements, ["SELECT 1"]);
  await runtime.close();
  assert.equal(closed, true);
});

test("cloud runtime fails closed and closes pool on startup health failure", async () => {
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
    async query<Row = unknown>() {
      throw new Error("connection refused");
    },
    async end() {
      closed = true;
    }
  });

  await assert.rejects(
    createPersistenceRuntime(
      {
        BOH_STORAGE_MODE: "cloud",
        DATABASE_URL: "postgres://app:secret@db.example.test/billing"
      },
      { poolFactory: factory }
    ),
    /Cloud PostgreSQL startup check failed/
  );

  assert.equal(closed, true);
});

test("cloud runtime can skip health check only when explicitly requested", async () => {
  let queries = 0;
  const factory: PgPoolFactory = () => ({
    async connect() {
      return {
        async query<Row = unknown>() {
          return { rows: [] as Row[], rowCount: 0 };
        },
        release() {}
      };
    },
    async query<Row = unknown>() {
      queries += 1;
      return { rows: [] as Row[], rowCount: 0 };
    },
    async end() {}
  });

  const runtime = await createPersistenceRuntime(
    {
      BOH_STORAGE_MODE: "cloud",
      DATABASE_URL: "postgres://app:secret@db.example.test/billing"
    },
    { poolFactory: factory, verifyDatabaseOnStart: false }
  );

  assert.equal(runtime.mode, "cloud");
  assert.equal(queries, 0);
  await runtime.close();
});
