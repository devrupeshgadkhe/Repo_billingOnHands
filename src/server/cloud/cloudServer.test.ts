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
