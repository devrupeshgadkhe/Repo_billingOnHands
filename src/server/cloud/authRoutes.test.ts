import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import express from "express";
import test from "node:test";
import {
  createCloudAuthRouter,
  type SharedRateLimitGate
} from "./authRoutes.ts";
import type {
  CloudLoginResult
} from "./authService.ts";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";

const origin = "https://app.example.test";
const token = "a".repeat(43);
const sessionId = "a5000000-0000-0000-0000-000000000001";
const userId = "a0000000-0000-0000-0000-000000000001";

class FakePool implements CloudPgPool {
  revoked = false;
  async connect(): Promise<CloudPgClient> {
    const pool = this;
    return {
      async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
        if (sql.includes("app_private.resolve_auth_session")) {
          return {
            rows: [{
              session_id: sessionId,
              user_id: userId,
              absolute_expires_at: new Date(Date.now() + 86_400_000)
            }] as Row[],
            rowCount: 1
          };
        }
        if (sql.includes("app_private.revoke_auth_session")) {
          pool.revoked = true;
          return { rows: [{ revoked: true }] as Row[], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      },
      release() {}
    };
  }
}

class AllowRateLimit implements SharedRateLimitGate {
  keys: string[] = [];
  async consume(key: string) {
    this.keys.push(key);
    return { allowed: true as const };
  }
}

async function startApp(options: {
  pool?: FakePool;
  gate?: SharedRateLimitGate;
  authenticate?: () => Promise<CloudLoginResult>;
}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  const pool = options.pool ?? new FakePool();
  const gate = options.gate ?? new AllowRateLimit();
  let csrfCounter = 0;
  app.use("/api/auth", createCloudAuthRouter({
    pool,
    allowedOrigins: [origin],
    rateLimiter: gate,
    authenticate: options.authenticate
      ? async () => options.authenticate!()
      : async () => ({
          userId,
          sessionId,
          token,
          idleExpiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
          absoluteExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }),
    createCsrfToken: () => String(++csrfCounter).padStart(43, "a")
  }));

  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind.");
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    pool,
    gate,
    gateKeys: gate instanceof AllowRateLimit ? gate.keys : [],
    close: () => new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    )
  };
}

function requestHeaders(csrf: string, cookieName = "__Host-boh_csrf") {
  return {
    origin,
    "sec-fetch-site": "same-origin",
    "x-forwarded-proto": "https",
    cookie: `${cookieName}=${csrf}`,
    "x-csrf-token": csrf
  };
}

test("cloud auth router requires exact HTTPS origins", () => {
  assert.throws(() => createCloudAuthRouter({
    pool: new FakePool(),
    allowedOrigins: ["http://app.example.test"],
    rateLimiter: new AllowRateLimit()
  }), /HTTPS origins/);
  assert.throws(() => createCloudAuthRouter({
    pool: new FakePool(),
    allowedOrigins: ["https://app.example.test/path"],
    rateLimiter: new AllowRateLimit()
  }), /exact HTTPS origins/);
});

test("CSRF bootstrap requires HTTPS and an allowed origin and does not cache token", async () => {
  const app = await startApp({});
  try {
    const response = await fetch(`${app.baseUrl}/api/auth/csrf`, {
      headers: { origin, "x-forwarded-proto": "https" }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json() as { csrfToken: string };
    assert.match(body.csrfToken, /^[A-Za-z0-9_-]{43}$/);
    assert.match(response.headers.get("set-cookie") ?? "", /HttpOnly/);
    assert.match(response.headers.get("set-cookie") ?? "", /Secure/);
  } finally {
    await app.close();
  }
});

test("login rejects missing CSRF and cross-origin requests before database access", async () => {
  const app = await startApp({});
  try {
    const missingCsrf = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        origin,
        "x-forwarded-proto": "https",
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "user@example.test", password: "correct-password" })
    });
    assert.equal(missingCsrf.status, 403);

    const crossOrigin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...requestHeaders(token),
        origin: "https://evil.example.test",
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "user@example.test", password: "correct-password" })
    });
    assert.equal(crossOrigin.status, 403);
    assert.equal(app.gateKeys.length, 0);
  } finally {
    await app.close();
  }
});

test("successful username login sets secure HttpOnly session cookie and rotates CSRF token", async () => {
  const app = await startApp({});
  try {
    const response = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...requestHeaders(token),
        "content-type": "application/json"
      },
      body: JSON.stringify({ username: " Owner.User ", password: "correct-password" })
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { authenticated: boolean; csrfToken: string };
    assert.equal(body.authenticated, true);
    assert.notEqual(body.csrfToken, token);
    const cookies = response.headers.get("set-cookie") ?? "";
    assert.match(cookies, /__Host-boh_session=/);
    assert.match(cookies, /HttpOnly/);
    assert.match(cookies, /Secure/);
    assert.match(cookies, /SameSite=Lax/);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(app.gateKeys.length, 2);
    assert.ok(app.gateKeys.some(key => key.startsWith("cloud-login:ip:")));
    assert.ok(app.gateKeys.some(key => key.startsWith("cloud-login:account:")));
  } finally {
    await app.close();
  }
});

test("rate limiter failure fails closed with 503 and rate limit denies with 429", async () => {
  const unavailable = await startApp({
    gate: { async consume() { throw new Error("store unavailable"); } }
  });
  try {
    const response = await fetch(`${unavailable.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...requestHeaders(token),
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "user@example.test", password: "password" })
    });
    assert.equal(response.status, 503);
  } finally {
    await unavailable.close();
  }

  const limited = await startApp({
    gate: { async consume() { return { allowed: false, retryAfterSeconds: 60 }; } }
  });
  try {
    const response = await fetch(`${limited.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...requestHeaders(token),
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "user@example.test", password: "password" })
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "60");
  } finally {
    await limited.close();
  }
});

test("logout revokes the current session and clears both secure cookies", async () => {
  const pool = new FakePool();
  const app = await startApp({ pool });
  try {
    const response = await fetch(`${app.baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        ...requestHeaders(token),
        cookie: `__Host-boh_csrf=${token}; __Host-boh_session=${token}`
      }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { authenticated: false });
    assert.equal(pool.revoked, true);
    const cookies = response.headers.get("set-cookie") ?? "";
    assert.match(cookies, /__Host-boh_session=/);
    assert.match(cookies, /__Host-boh_csrf=/);
    assert.match(cookies, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
  } finally {
    await app.close();
  }
});

test("invalid credentials return a generic response", async () => {
  const app = await startApp({
    authenticate: async () => {
      const error = new Error("Invalid username/email or password.");
      error.name = "CloudAuthenticationError";
      throw error;
    }
  });
  try {
    const response = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...requestHeaders(token),
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "user@example.test", password: "wrong-password" })
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Invalid username/email or password." });
  } finally {
    await app.close();
  }
});
