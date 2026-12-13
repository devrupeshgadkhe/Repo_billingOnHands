import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  PostgresCloudRateLimitGate
} from "./postgresRateLimit.ts";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";

class RatePool implements CloudPgPool {
  values: readonly unknown[] = [];
  queryCount = 0;
  released = 0;
  allowed = true;
  retry = 45;

  async connect(): Promise<CloudPgClient> {
    const pool = this;
    return {
      async query<Row = unknown>(
        sql: string,
        values?: readonly unknown[]
      ): Promise<CloudQueryResult<Row>> {
        assert.match(sql, /app_private\.consume_cloud_rate_limit/);
        pool.queryCount += 1;
        pool.values = values ?? [];
        return {
          rows: [{
            allowed: pool.allowed,
            retry_after_seconds: pool.retry
          }] as Row[],
          rowCount: 1
        };
      },
      release() {
        pool.released += 1;
      }
    };
  }
}

test("PostgreSQL limiter hashes IP keys and uses the IP policy", async () => {
  const pool = new RatePool();
  const gate = new PostgresCloudRateLimitGate(pool);
  const result = await gate.consume("cloud-login:ip:203.0.113.10");

  assert.deepEqual(result, { allowed: true });
  assert.deepEqual(pool.values[0], createHash("sha256")
    .update("cloud-login:ip:203.0.113.10").digest());
  assert.equal(pool.values[1], 30);
  assert.equal(pool.values[2], 900);
  assert.equal(pool.values[3], 900);
  assert.equal(pool.released, 1);
});

test("PostgreSQL limiter applies the stricter account policy", async () => {
  const pool = new RatePool();
  const gate = new PostgresCloudRateLimitGate(pool);
  const result = await gate.consume("cloud-login:account:hashed-email");

  assert.deepEqual(result, { allowed: true });
  assert.equal(pool.values[1], 10);
  assert.equal(pool.values[2], 900);
  assert.equal(pool.values[3], 1800);
});

test("PostgreSQL limiter returns a retry delay for blocked keys", async () => {
  const pool = new RatePool();
  pool.allowed = false;
  pool.retry = 61;
  const gate = new PostgresCloudRateLimitGate(pool);

  assert.deepEqual(
    await gate.consume("cloud-login:ip:203.0.113.10"),
    { allowed: false, retryAfterSeconds: 61 }
  );
});

test("PostgreSQL limiter fails closed on unsupported key prefixes or invalid results", async () => {
  const pool = new RatePool();
  const gate = new PostgresCloudRateLimitGate(pool);

  await assert.rejects(gate.consume("unknown:key"), /Unknown cloud rate-limit/);
  assert.equal(pool.queryCount, 0);

  const brokenPool: CloudPgPool = {
    async connect() {
      return {
        async query<Row = unknown>() {
          return { rows: [] as Row[], rowCount: 0 };
        },
        release() {}
      };
    }
  };
  await assert.rejects(
    new PostgresCloudRateLimitGate(brokenPool).consume("cloud-login:ip:203.0.113.10"),
    /invalid result/
  );
});
