import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createCloudApplication } from "./cloudServer.ts";
import type { CloudServerConfig } from "./cloudServerConfig.ts";

const config: CloudServerConfig = {
  databaseUrl: "postgresql://cloud_runtime:secret@db.example.test:5432/billing?sslmode=require",
  allowedOrigins: ["https://app.example.test"],
  port: 0,
  trustProxyHops: 1
};

test("cloud bootstrap exposes health and strict credentialed CORS without touching local server", async () => {
  const application = createCloudApplication(config);
  const server = createServer(application.app);
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const baseUrl = "http://127.0.0.1:" + address.port;

    const health = await fetch(baseUrl + "/health", {
      headers: { origin: "https://app.example.test" }
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("access-control-allow-origin"), "https://app.example.test");
    assert.equal(health.headers.get("access-control-allow-credentials"), "true");

    const readiness = await fetch(baseUrl + "/health/ready", {
      headers: { origin: "https://app.example.test" }
    });
    assert.equal(readiness.status, 503);
    assert.deepEqual(await readiness.json(), { status: "not_ready", database: "unavailable" });


    const preflight = await fetch(baseUrl + "/api/auth/login", {
      method: "OPTIONS",
      headers: {
        origin: "https://app.example.test",
        "access-control-request-method": "PATCH",
        "access-control-request-headers": "content-type,x-csrf-token,idempotency-key"
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, POST, PATCH, OPTIONS");
    assert.equal(preflight.headers.get("access-control-allow-headers"), "Content-Type, X-CSRF-Token, Idempotency-Key");

    const rejected = await fetch(baseUrl + "/health", {
      headers: { origin: "https://untrusted.example.test" }
    });
    assert.equal(rejected.status, 403);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
    await application.close();
  }
});


function roleCheckPool(row: Record<string, unknown>) {
  return {
    query: async () => ({ rows: [row], rowCount: 1 })
  } as unknown as import("pg").Pool;
}

const leastPrivilegeLogin = {
  role_name: "boh_cloud_login",
  can_login: true,
  is_superuser: false,
  bypasses_rls: false,
  can_create_role: false,
  can_create_db: false,
  can_replicate: false,
  runtime_usage: true,
  guard_member: false,
  migration_member: false,
  unexpected_role_membership: false,
  forbidden_table_privileges: false,
  owns_public_tables: false,
  public_schema_create: false,
  private_schema_create: false,
  database_create: false
};

test("cloud startup accepts a dedicated least-privilege runtime login", async () => {
  const { assertCloudRuntimeDatabaseRole } = await import("./cloudServer.ts");
  await assertCloudRuntimeDatabaseRole(roleCheckPool(leastPrivilegeLogin));
});

test("cloud startup rejects database logins with privileged role membership", async () => {
  const { assertCloudRuntimeDatabaseRole } = await import("./cloudServer.ts");
  for (const override of [
    { guard_member: true },
    { migration_member: true },
    { runtime_usage: false },
    { unexpected_role_membership: true },
    { forbidden_table_privileges: true }
  ]) {
    await assert.rejects(
      assertCloudRuntimeDatabaseRole(roleCheckPool({ ...leastPrivilegeLogin, ...override })),
      /least-privilege/
    );
  }
});

test("cloud startup rejects database owners and schema or database creators", async () => {
  const { assertCloudRuntimeDatabaseRole } = await import("./cloudServer.ts");
  for (const override of [
    { owns_public_tables: true },
    { public_schema_create: true },
    { private_schema_create: true },
    { database_create: true },
    { can_create_role: true },
    { can_create_db: true },
    { can_replicate: true },
    { is_superuser: true },
    { bypasses_rls: true },
    { can_login: false }
  ]) {
    await assert.rejects(
      assertCloudRuntimeDatabaseRole(roleCheckPool({ ...leastPrivilegeLogin, ...override })),
      /least-privilege/
    );
  }
});


test("cloud app exposes the internal developer portal without enabling local-instance controls", async () => {
  const previous = {
    controlUrl: process.env.BOH_CONTROL_DATABASE_URL,
    devUser: process.env.BOH_DEV_USERNAME,
    devPassword: process.env.BOH_DEV_PASSWORD,
    adminKey: process.env.BOH_ENROLLMENT_ADMIN_KEY
  };
  delete process.env.BOH_CONTROL_DATABASE_URL;
  delete process.env.BOH_DEV_USERNAME;
  delete process.env.BOH_DEV_PASSWORD;
  delete process.env.BOH_ENROLLMENT_ADMIN_KEY;

  const application = createCloudApplication(config);
  const server = createServer(application.app);
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const baseUrl = "http://127.0.0.1:" + address.port;

    const status = await fetch(baseUrl + "/api/enrollment/status");
    assert.equal(status.status, 200);
    const statusBody = await status.json() as {
      cloudDatabaseConfigured?: boolean;
      requiresFirstRunClaim?: boolean;
      requiresDeveloperEnvSetup?: boolean;
    };
    assert.equal(statusBody.cloudDatabaseConfigured, false);
    assert.equal(statusBody.requiresFirstRunClaim, false, "Cloud must never offer an ephemeral first-run claim");
    assert.equal(statusBody.requiresDeveloperEnvSetup, true);

    const claim = await fetch(baseUrl + "/api/enrollment/claim-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "developer", passcode: "not-persisted-in-cloud" })
    });
    assert.equal(claim.status, 503, "Cloud must not store the only Developer credential in ephemeral /tmp storage");

    const localControls = await fetch(baseUrl + "/api/enrollment/local-instance");
    assert.equal(localControls.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
    await application.close();
    if (previous.controlUrl === undefined) delete process.env.BOH_CONTROL_DATABASE_URL;
    else process.env.BOH_CONTROL_DATABASE_URL = previous.controlUrl;
    if (previous.devUser === undefined) delete process.env.BOH_DEV_USERNAME;
    else process.env.BOH_DEV_USERNAME = previous.devUser;
    if (previous.devPassword === undefined) delete process.env.BOH_DEV_PASSWORD;
    else process.env.BOH_DEV_PASSWORD = previous.devPassword;
    if (previous.adminKey === undefined) delete process.env.BOH_ENROLLMENT_ADMIN_KEY;
    else process.env.BOH_ENROLLMENT_ADMIN_KEY = previous.adminKey;
  }
});

test("cloud sync endpoints have isolated request size limits", async () => {
  const application = createCloudApplication(config);
  const server = createServer(application.app);
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const baseUrl = "http://127.0.0.1:" + address.port;
    const tenantId = "10000000-0000-0000-0000-000000000001";
    const shopId = "20000000-0000-0000-0000-000000000001";

    const bootstrap = await fetch(baseUrl + `/api/v2/tenants/${tenantId}/shops/${shopId}/sync/bootstrap`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://app.example.test", Cookie: "__Host-boh_csrf=" + "b".repeat(43), "X-CSRF-Token": "b".repeat(43) },
      body: JSON.stringify({ snapshot: { legacyNotes: "x".repeat(1_100_000) } })
    });
    assert.equal(bootstrap.status, 401, "a 1.1 MB bootstrap body must reach session authorization under the 50 MB endpoint limit");

    const push = await fetch(baseUrl + `/api/v2/tenants/${tenantId}/shops/${shopId}/sync/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload: "x".repeat(2 * 1024 * 1024 + 1) })
    });
    assert.equal(push.status, 413, "incremental push bodies must be capped at 2 MB");

    const ordinary = await fetch(baseUrl + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "owner", password: "x".repeat(1_100_000) })
    });
    assert.equal(ordinary.status, 413, "ordinary Cloud API bodies must retain the 1 MB limit");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
    await application.close();
  }
});
