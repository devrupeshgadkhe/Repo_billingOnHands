import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import {
  createCloudAuthMiddleware
} from "./authMiddleware.ts";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";

const userId = "a0000000-0000-0000-0000-000000000001";
const tenantId = "10000000-0000-0000-0000-000000000001";
const shopId = "a2000000-0000-0000-0000-000000000001";
const token = "a".repeat(43);

class MiddlewarePool implements CloudPgPool {
  connectCalls = 0;
  membershipAllowed = true;
  sessionValid = true;

  async connect(): Promise<CloudPgClient> {
    this.connectCalls += 1;
    const pool = this;

    return {
      async query<Row = unknown>(
        sql: string,
        _values?: readonly unknown[]
      ): Promise<CloudQueryResult<Row>> {
        if (sql.includes("app_private.resolve_auth_session")) {
          return {
            rows: (pool.sessionValid
              ? [{ session_id: "a5000000-0000-0000-0000-000000000001", user_id: userId, absolute_expires_at: new Date() }]
              : []) as Row[],
            rowCount: pool.sessionValid ? 1 : 0
          };
        }
        if (sql.includes("has_active_tenant_membership")) {
          return {
            rows: [{ allowed: pool.membershipAllowed }] as Row[],
            rowCount: 1
          };
        }
        if (sql.includes("has_active_shop_membership")) {
          return {
            rows: [{ allowed: pool.membershipAllowed }] as Row[],
            rowCount: 1
          };
        }
        return { rows: [], rowCount: 0 };
      },
      release() {}
    };
  }
}

function createHttpHarness(headers: Record<string, string>) {
  const request = {
    get(name: string) {
      return headers[name.toLowerCase()];
    },
    cloudPrincipal: undefined
  } as unknown as Request;

  const responseState: { statusCode?: number; body?: unknown; headersSent?: boolean } = {};
  const response = {
    get headersSent() {
      return responseState.headersSent === true;
    },
    status(code: number) {
      responseState.statusCode = code;
      return this;
    },
    json(body: unknown) {
      responseState.body = body;
      responseState.headersSent = true;
      return this;
    }
  } as unknown as Response;

  return { request, response, responseState };
}

async function invokeMiddleware(
  pool: MiddlewarePool,
  headers: Record<string, string>,
  requireShop = true
) {
  const harness = createHttpHarness(headers);
  let nextCalled = false;
  let nextError: unknown;

  const middleware = createCloudAuthMiddleware(pool, { requireShop });
  await new Promise<void>((resolve) => {
    middleware(harness.request, harness.response, (error?: unknown) => {
      nextCalled = true;
      nextError = error;
      resolve();
    });
    const poll = () => {
      if (harness.responseState.headersSent || nextCalled) resolve();
      else setTimeout(poll, 0);
    };
    poll();
  });

  return { ...harness, nextCalled, nextError };
}

test("missing session cookie is rejected before database access", async () => {
  const pool = new MiddlewarePool();
  const result = await invokeMiddleware(pool, {
    "x-tenant-id": tenantId,
    "x-shop-id": shopId
  });

  assert.equal(result.responseState.statusCode, 401);
  assert.equal(pool.connectCalls, 0);
});

test("invalid session is rejected", async () => {
  const pool = new MiddlewarePool();
  pool.sessionValid = false;
  const result = await invokeMiddleware(pool, {
    cookie: `__Host-boh_session=${token}`,
    "x-tenant-id": tenantId,
    "x-shop-id": shopId
  });

  assert.equal(result.responseState.statusCode, 401);
  assert.equal(result.nextCalled, false);
});

test("inactive membership is rejected after session resolution", async () => {
  const pool = new MiddlewarePool();
  pool.membershipAllowed = false;
  const result = await invokeMiddleware(pool, {
    cookie: `__Host-boh_session=${token}`,
    "x-tenant-id": tenantId,
    "x-shop-id": shopId
  });

  assert.equal(result.responseState.statusCode, 403);
  assert.equal(result.nextCalled, false);
});

test("valid session and membership attach an immutable principal", async () => {
  const pool = new MiddlewarePool();
  const result = await invokeMiddleware(pool, {
    cookie: `theme=light; __Host-boh_session=${token}`,
    "x-tenant-id": tenantId,
    "x-shop-id": shopId
  });

  assert.equal(result.nextCalled, true);
  assert.equal(result.nextError, undefined);
  assert.deepEqual(result.request.cloudPrincipal, {
    userId,
    sessionId: "a5000000-0000-0000-0000-000000000001",
    tenantId,
    shopId
  });
  assert.equal(Object.isFrozen(result.request.cloudPrincipal), true);
});

test("tenant-only context is supported when the route does not require a shop", async () => {
  const pool = new MiddlewarePool();
  const result = await invokeMiddleware(
    pool,
    {
      cookie: `__Host-boh_session=${token}`,
      "x-tenant-id": tenantId
    },
    false
  );

  assert.equal(result.nextCalled, true);
  assert.equal(result.request.cloudPrincipal?.shopId, null);
});

test("malformed tenant and shop identifiers are rejected before database access", async () => {
  const pool = new MiddlewarePool();
  const tenantResult = await invokeMiddleware(pool, {
    cookie: `__Host-boh_session=${token}`,
    "x-tenant-id": "bad",
    "x-shop-id": shopId
  });
  assert.equal(tenantResult.responseState.statusCode, 400);

  const shopResult = await invokeMiddleware(pool, {
    cookie: `__Host-boh_session=${token}`,
    "x-tenant-id": tenantId,
    "x-shop-id": "bad"
  });
  assert.equal(shopResult.responseState.statusCode, 400);
  assert.equal(pool.connectCalls, 0);
});
