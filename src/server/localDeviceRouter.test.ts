import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import express, { type RequestHandler } from "express";
import { createLocalDeviceRouter, type LocalPairingUser } from "./localDeviceRouter.js";
import { LocalDeviceRegistry } from "./localDeviceRegistry.js";
import { LocalPairingRateLimiter } from "./localPairingRateLimit.js";
import { LocalSessionStore } from "./localSessionStore.js";

describe("local device HTTP routes", () => {
  let directory: string;
  let registry: LocalDeviceRegistry;
  let sessions: LocalSessionStore;
  let now: number;
  let server: import("node:http").Server;
  let baseUrl = "";
  const users: LocalPairingUser[] = [{
    username: "cashier",
    passwordHash: "correct-password",
    name: "Cashier One",
    role: "staff",
    permissions: { sales: { view: true } }
  }];

  const requireAdministration: RequestHandler = (req, res, next) => {
    const role = String(req.get("x-test-role") || "");
    if (!role) return res.status(401).json({ error: "A valid local session is required." });
    if (role !== "owner" && role !== "admin") {
      return res.status(403).json({ error: "Only the store owner or administrator may manage paired devices." });
    }
    res.locals.localSessionUser = { username: "owner", role };
    return next();
  };

  before(async () => {
    directory = mkdtempSync(path.join(os.tmpdir(), "boh-device-routes-"));
    now = 1_800_000_000_000;
    registry = new LocalDeviceRegistry(path.join(directory, "devices.json"), () => now);
    sessions = new LocalSessionStore(path.join(directory, "sessions.json"), () => now);
    const app = express();
    app.use(express.json());
    app.use("/api/local-devices", createLocalDeviceRouter({
      registry,
      sessions,
      requireAdministration,
      getUsers: () => users,
      verifyPassword: (password, hash) => password === hash,
      getDefaultPermissions: () => ({}),
      ipLimiter: new LocalPairingRateLimiter(8, 900_000, () => now),
      accountLimiter: new LocalPairingRateLimiter(8, 900_000, () => now)
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port.");
    baseUrl = `http://127.0.0.1:${address.port}/api/local-devices`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    rmSync(directory, { recursive: true, force: true });
  });

  async function request(pathname: string, options: RequestInit = {}) {
    return fetch(`${baseUrl}${pathname}`, {
      ...options,
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
    });
  }

  async function createCode(role = "owner") {
    const response = await request("/pairing", {
      method: "POST",
      headers: { "x-test-role": role },
      body: JSON.stringify({ label: "Counter Tablet" })
    });
    return { response, body: await response.json() as { code?: string; expiresAt?: number } };
  }

  it("requires owner/admin authorization and denies managers", async () => {
    assert.equal((await request("/")).status, 401);
    assert.equal((await request("/", { headers: { "x-test-role": "manager" } })).status, 403);
    assert.equal((await request("/pairing", {
      method: "POST", headers: { "x-test-role": "manager" },
      body: JSON.stringify({ label: "Counter Tablet" })
    })).status, 403);
    assert.equal((await request("/", { headers: { "x-test-role": "owner" } })).status, 200);
  });

  it("pairs once, returns a device-bound session, lists the device and revokes that session", async () => {
    const { response: issued, body } = await createCode();
    assert.equal(issued.status, 201);
    assert.equal(issued.headers.get("cache-control"), "no-store");
    assert.match(body.code || "", /^BOH-[A-F0-9]{12}$/);

    const badCredentials = await request("/pair", {
      method: "POST",
      body: JSON.stringify({ code: body.code, username: "cashier", password: "wrong" })
    });
    assert.equal(badCredentials.status, 401);

    const paired = await request("/pair", {
      method: "POST",
      body: JSON.stringify({ code: body.code, username: "cashier", password: "correct-password" })
    });
    assert.equal(paired.status, 201);
    assert.equal(paired.headers.get("cache-control"), "no-store");
    const session = await paired.json() as { deviceId: string; deviceLabel: string; username: string; token: string };
    assert.equal(session.username, "cashier");
    assert.equal(session.deviceLabel, "Counter Tablet");
    assert.ok(sessions.verify(session.token));
    assert.equal(sessions.verify(session.token)?.deviceId, session.deviceId);

    const replay = await request("/pair", {
      method: "POST",
      body: JSON.stringify({ code: body.code, username: "cashier", password: "correct-password" })
    });
    assert.equal(replay.status, 401);

    const listed = await request("/", { headers: { "x-test-role": "owner" } });
    const devices = await listed.json() as Array<{ deviceId: string; username: string; revokedAt: number | null }>;
    assert.equal(devices.length, 1);
    assert.equal(devices[0].deviceId, session.deviceId);
    assert.equal(devices[0].username, "cashier");
    assert.equal(devices[0].revokedAt, null);

    const revoked = await request(`/${encodeURIComponent(session.deviceId)}`, {
      method: "DELETE", headers: { "x-test-role": "owner" }
    });
    assert.equal(revoked.status, 200);
    assert.equal(sessions.verify(session.token), null);
    assert.equal(registry.isDeviceActive(session.deviceId), false);
    assert.equal((await request(`/${encodeURIComponent(session.deviceId)}`, {
      method: "DELETE", headers: { "x-test-role": "owner" }
    })).status, 404);
  });

  it("rejects expired pairing codes and malformed requests without issuing sessions", async () => {
    const initialDeviceCount = registry.listDevices().length;
    const { body } = await createCode("admin");
    assert.ok(body.expiresAt);
    now = body.expiresAt!;
    const expired = await request("/pair", {
      method: "POST",
      body: JSON.stringify({ code: body.code, username: "cashier", password: "correct-password" })
    });
    assert.equal(expired.status, 401);
    assert.equal((await request("/pair", {
      method: "POST", body: JSON.stringify({ code: body.code, username: "cashier" })
    })).status, 400);
    assert.equal(registry.listDevices().length, initialDeviceCount);
  });
});
