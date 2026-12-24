import assert from "node:assert/strict";
import test from "node:test";
import { readCloudServerConfig } from "./cloudServerConfig.ts";

const validEnvironment: NodeJS.ProcessEnv = {
  CLOUD_DATABASE_URL: "postgresql://cloud_runtime:secret@db.example.test:5432/billing?sslmode=require",
  CLOUD_ALLOWED_ORIGINS: "https://app.example.test,https://admin.example.test",
  CLOUD_PORT: "8080",
  CLOUD_TRUST_PROXY_HOPS: "1"
};

test("cloud config accepts explicit TLS, exact origins and proxy hops", () => {
  const config = readCloudServerConfig(validEnvironment);
  assert.equal(config.port, 8080);
  assert.equal(config.trustProxyHops, 1);
  assert.deepEqual(config.allowedOrigins, [
    "https://app.example.test",
    "https://admin.example.test"
  ]);
});

test("cloud config fails closed when cloud database URL is missing", () => {
  const env = { ...validEnvironment };
  delete env.CLOUD_DATABASE_URL;
  assert.throws(() => readCloudServerConfig(env), /CLOUD_DATABASE_URL/);
});

test("cloud config rejects PostgreSQL URLs without enforced TLS", () => {
  assert.throws(() => readCloudServerConfig({
    ...validEnvironment,
    CLOUD_DATABASE_URL: "postgresql://cloud_runtime:secret@db.example.test:5432/billing"
  }), /TLS/);
});

test("cloud config rejects wildcard, HTTP and path-bearing origins", () => {
  for (const origin of ["*", "http://app.example.test", "https://app.example.test/path"]) {
    assert.throws(() => readCloudServerConfig({
      ...validEnvironment,
      CLOUD_ALLOWED_ORIGINS: origin
    }), /HTTPS origin/);
  }
});

test("cloud config requires an explicit bounded proxy hop count", () => {
  for (const hops of [undefined, "all", "-1", "11"]) {
    assert.throws(() => readCloudServerConfig({
      ...validEnvironment,
      CLOUD_TRUST_PROXY_HOPS: hops
    }), /CLOUD_TRUST_PROXY_HOPS/);
  }
});


test("cloud config adds exact Vercel Preview and production hostnames without wildcard CORS", () => {
  const config = readCloudServerConfig({
    ...validEnvironment,
    VERCEL_URL: "billing-on-hand-preview.vercel.app",
    VERCEL_PROJECT_PRODUCTION_URL: "billing-on-hands-cloud-migration.vercel.app"
  });
  assert.ok(config.allowedOrigins.includes("https://billing-on-hand-preview.vercel.app"));
  assert.ok(config.allowedOrigins.includes("https://billing-on-hands-cloud-migration.vercel.app"));
  assert.ok(!config.allowedOrigins.includes("*"));
});
