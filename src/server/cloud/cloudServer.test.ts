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
