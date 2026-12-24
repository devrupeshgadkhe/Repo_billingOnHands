/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * End-to-End Verification for Vercel + Supabase Deployment Readiness:
 *  - Validates vercel.json redirects/rewrites structure
 *  - Verifies api/index.ts bundles cleanly via esbuild (simulating Vercel @vercel/node)
 *  - Boots vercelHandler over real HTTP with VERCEL=1 & VERCEL_URL env vars
 *  - Tests graceful health probes, path-traversal safety, non-wildcard developer CORS,
 *    stateless HMAC developer session verification across simulated cold-start instances,
 *    and Cloud vs Local /api/auth/login routing separation.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

async function main() {
  // 1. Validate vercel.json routes
  const vercelJsonPath = path.resolve(process.cwd(), "vercel.json");
  const vercelCfg = JSON.parse(fs.readFileSync(vercelJsonPath, "utf8")) as {
    buildCommand: string;
    outputDirectory: string;
    redirects: Array<{ source: string; destination: string }>;
    rewrites: Array<{ source: string; destination: string }>;
  };
  assert.equal(vercelCfg.buildCommand, "npm run vercel-build");
  assert.equal(vercelCfg.outputDirectory, "dist");
  assert.ok(vercelCfg.redirects.some(r => r.source === "/dev" && r.destination === "/cloud.html?view=dev"));
  assert.ok(vercelCfg.redirects.some(r => r.source === "/enroll" && r.destination === "/cloud.html?view=enroll"));
  assert.ok(vercelCfg.rewrites.some(r => r.source === "/api/(.*)" && r.destination.includes("__boh_path=/api/$1")));

  // 2. Bundle src/server/vercelEntry.ts -> api/bundle.mjs and verify api/index.ts resolves cleanly
  const apiBundlePath = path.resolve(process.cwd(), "api", "bundle.mjs");
  const tmpOut = path.join(os.tmpdir(), `boh-vercel-bundle-${Date.now()}.mjs`);
  try {
    execFileSync(
      "npx",
      [
        "esbuild",
        "src/server/vercelEntry.ts",
        "--bundle",
        "--platform=node",
        "--format=esm",
        "--packages=external",
        "--external:vite",
        `--outfile=${apiBundlePath}`
      ],
      { cwd: process.cwd(), stdio: "pipe" }
    );
    assert.ok(fs.existsSync(apiBundlePath), "api/bundle.mjs must compile cleanly");
    execFileSync(
      "npx",
      [
        "esbuild",
        "api/index.ts",
        "--bundle",
        "--platform=node",
        "--format=esm",
        "--packages=external",
        `--outfile=${tmpOut}`
      ],
      { cwd: process.cwd(), stdio: "pipe" }
    );
    assert.ok(fs.existsSync(tmpOut), "Vercel entrypoint bundle must compile cleanly");
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }

  // 3. Exercise vercelHandler over real HTTP simulating Vercel runtime
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "boh-vercel-test-"));
  const origEnv = { ...process.env };
  process.env.VERCEL = "1";
  process.env.BOH_SERVERLESS = "1";
  process.env.VERCEL_URL = "billing-on-hand-preview.vercel.app";
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "billing-on-hand.vercel.app";
  process.env.BOH_DEV_USERNAME = "vercel_dev";
  process.env.BOH_DEV_PASSWORD = "VercelDevPassword!99";
  process.env.BOH_LICENSE_SIGNING_SECRET = "vercel_signing_secret_32_chars_minimum_ok";
  delete process.env.CLOUD_DATABASE_URL;
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  process.env.ELECTRON_USER_DATA = tmpRoot;

  const { default: handler } = await import("../api/index.ts");
  const { verifyDeveloperSessionToken } = await import("../src/server/licenseService.ts");

  const server = http.createServer((req, res) => {
    void handler(req as any, res as any, () => undefined);
  });

  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Rewritten /health succeeds even before Supabase env vars are added
    const healthRes = await fetch(`${baseUrl}/api/index?__boh_path=/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { status: string; cloudDatabaseConfigured: boolean };
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.cloudDatabaseConfigured, false);

    // Rewritten /health/ready fails gracefully with 503 JSON when CLOUD_DATABASE_URL is absent
    const readyRes = await fetch(`${baseUrl}/api/index?__boh_path=/health/ready`);
    assert.equal(readyRes.status, 503);
    const readyJson = (await readyRes.json()) as { status: string };
    assert.equal(readyJson.status, "not_ready");

    // Path traversal inside __boh_path must never trigger Cloud/Local route execution cleanly
    const travRes = await fetch(`${baseUrl}/api/index?__boh_path=/api/../../etc/passwd`);
    assert.ok(travRes.status >= 400, "Traversal path must not return 200");

    // Cloud API login route returns 503 (not routed to local POS DB!) when Supabase URL is absent
    const cloudLoginRes = await fetch(`${baseUrl}/api/index?__boh_path=/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@test.in", password: "SecretPassword123" })
    });
    assert.equal(cloudLoginRes.status, 503, "Email login must route strictly to Cloud API");

    // Developer Portal unlock issues stateless HMAC token (dev_1.*) usable across cold starts
    const devUnlock = await fetch(`${baseUrl}/api/index?__boh_path=/api/developer/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "vercel_dev", password: "VercelDevPassword!99" })
    });
    assert.equal(devUnlock.status, 200);
    const unlockJson = (await devUnlock.json()) as { token: string };
    assert.ok(unlockJson.token.startsWith("dev_1."), "Developer token must use stateless signed format");

    const verifiedStateless = verifyDeveloperSessionToken(unlockJson.token);
    assert.equal(verifiedStateless?.actor, "dev:vercel_dev");

    // Authenticated developer route must NOT emit wildcard CORS for untrusted origins
    const customersRes = await fetch(`${baseUrl}/api/index?__boh_path=/api/developer/customers`, {
      headers: {
        Authorization: `Bearer ${unlockJson.token}`,
        Origin: "https://untrusted.example"
      }
    });
    assert.equal(customersRes.status, 200);
    assert.notEqual(customersRes.headers.get("access-control-allow-origin"), "*");

    // Now simulate Supabase CLOUD_DATABASE_URL configured -> /api/auth/csrf reaches Cloud API with Vercel auto-origin
    process.env.CLOUD_DATABASE_URL = "postgresql://billing_app_runtime:dummy@db.example.supabase.co:5432/postgres?sslmode=require";
    const csrfWithHostRes = await fetch(`${baseUrl}/api/index?__boh_path=/api/auth/csrf`, {
      headers: {
        Origin: "https://billing-on-hand.vercel.app",
        "x-forwarded-proto": "https"
      }
    });
    assert.equal(csrfWithHostRes.status, 200, "Cloud CSRF endpoint must accept auto-derived Vercel production origin");
    const csrfJson = (await csrfWithHostRes.json()) as { csrfToken?: string };
    assert.ok(csrfJson.csrfToken && csrfJson.csrfToken.length === 43);

    // Same-origin browser GET /api/auth/csrf (without Origin header, with Sec-Fetch-Site: same-origin) must also work
    const sameOriginBrowserCsrf = await fetch(`${baseUrl}/api/index?__boh_path=/api/auth/csrf`, {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "billing-on-hand.vercel.app",
        "sec-fetch-site": "same-origin"
      }
    });
    assert.equal(sameOriginBrowserCsrf.status, 200, "Same-origin browser GET /api/auth/csrf must succeed");

    // Untrusted origin on Cloud API must still be blocked with 403
    const badOriginRes = await fetch(`${baseUrl}/api/index?__boh_path=/api/auth/csrf`, {
      headers: {
        Origin: "https://evil.example",
        "x-forwarded-proto": "https"
      }
    });
    assert.equal(badOriginRes.status, 403);

    console.log("PASS: Vercel build bundle, redirects/rewrites, serverless DB isolation, stateless dev auth & Supabase auto-origin verified.");
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    process.env = origEnv;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error("FAIL:", err);
  process.exit(1);
});
