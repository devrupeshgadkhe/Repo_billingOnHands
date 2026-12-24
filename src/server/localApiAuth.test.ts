import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express, { type RequestHandler } from "express";
import http from "node:http";
import { LocalSessionStore, extractLocalSessionToken } from "./localSessionStore.ts";
import {
  clearLocalSessionCookie,
  createLocalApiAuthenticationGate,
  LOCAL_SESSION_COOKIE_NAME,
  readLocalSessionCookie,
  setLocalSessionCookie
} from "./localApiAuth.ts";

test("local session cookie parser accepts only the named, valid opaque session cookie", () => {
  const token = "sess_" + "a".repeat(64);
  assert.equal(readLocalSessionCookie(`other=x; ${LOCAL_SESSION_COOKIE_NAME}=${token}`), token);
  assert.equal(readLocalSessionCookie(`${LOCAL_SESSION_COOKIE_NAME}=not-a-session`), "");
  assert.equal(readLocalSessionCookie(`${LOCAL_SESSION_COOKIE_NAME}=%E0%A4%A`), "");
  assert.equal(readLocalSessionCookie("x".repeat(8193)), "");
  assert.equal(readLocalSessionCookie(null), "");
});

test("session cookie is HttpOnly, SameSite Strict, path-wide and can be cleared", () => {
  const headers = new Map<string, string>();
  const response = { setHeader: (name: string, value: string) => headers.set(name.toLowerCase(), value) } as any;
  const token = "sess_" + "b".repeat(64);
  setLocalSessionCookie(response, token);
  const cookie = headers.get("set-cookie") || "";
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=2592000/);
  assert.equal(readLocalSessionCookie(cookie), token);
  clearLocalSessionCookie(response);
  assert.match(headers.get("set-cookie") || "", /Max-Age=0/);
  assert.throws(() => setLocalSessionCookie(response, "invalid"), /Invalid local session cookie/);
});

test("local API gate protects business routes while retaining only exact public QR and health routes", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-local-api-auth-"));
  const app = express();
  const sessions = new LocalSessionStore(path.join(directory, "sessions.json"), () => 1_800_000_000_000);
  const token = sessions.issue("owner");
  const requireSession: RequestHandler = (req, res, next) => {
    const bearer = req.get("Authorization");
    const bearerToken = extractLocalSessionToken(bearer, null);
    const cookieToken = readLocalSessionCookie(req.get("Cookie"));
    const session = sessions.verify(bearerToken || cookieToken);
    if (!session) return res.status(401).json({ error: "Authentication required." });
    res.locals.localSessionUser = { username: session.username, role: "owner" };
    return next();
  };
  app.use("/api", createLocalApiAuthenticationGate(requireSession));
  app.get("/api/db", (_req, res) => res.json({ private: true }));
  app.post("/api/items", (_req, res) => res.json({ saved: true }));
  app.get("/api/public/table-menu", (_req, res) => res.json({ public: true }));
  app.post("/api/public/table-order", (_req, res) => res.status(201).json({ accepted: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    assert.equal((await fetch(base + "/api/db")).status, 401);
    assert.equal((await fetch(base + "/api/items", { method: "POST" })).status, 401);
    assert.equal((await fetch(base + "/api/db", { headers: { Cookie: `${LOCAL_SESSION_COOKIE_NAME}=${token}` } })).status, 200);
    assert.equal((await fetch(base + "/api/db", { headers: { Authorization: `Bearer ${token}` } })).status, 200);
    assert.equal((await fetch(base + "/api/public/table-menu")).status, 200);
    assert.equal((await fetch(base + "/api/public/table-order", { method: "POST" })).status, 201);
    assert.equal((await fetch(base + "/api/health")).status, 200);
    assert.equal((await fetch(base + "/api/public/table-menu", { method: "DELETE" })).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});


test("developer control-plane routes require a local owner session and their own developer token", async () => {
  const app = express();
  const localOwnerToken = "sess_" + "d".repeat(64);
  const requireSession: RequestHandler = (req, res, next) => {
    const bearer = extractLocalSessionToken(req.get("Authorization"), null);
    const cookie = readLocalSessionCookie(req.get("Cookie"));
    if ((bearer || cookie) !== localOwnerToken) {
      return res.status(401).json({ error: "A valid local session is required." });
    }
    res.locals.localSessionUser = { username: "owner", role: "owner" };
    return next();
  };
  app.use("/api", createLocalApiAuthenticationGate(requireSession));
  app.get("/api/enrollment/status", (_req, res) => res.json({ requiresFirstRunClaim: true }));
  app.post("/api/enrollment/claim-admin", (_req, res) => res.status(201).json({ claimed: true }));
  app.get("/api/enrollment/customers", (req, res) => {
    if (req.get("Authorization") !== "Bearer developer-session") {
      return res.status(401).json({ error: "Developer super-admin authentication required." });
    }
    return res.json({ customers: [] });
  });
  app.post("/api/developer/unlock", (_req, res) => res.json({ token: "developer-session" }));
  app.get("/api/items", (_req, res) => res.json({ private: true }));
  app.get("/api/enrollmentish", (_req, res) => res.json({ private: true }));

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    const ownerHeaders = { Authorization: `Bearer ${localOwnerToken}` };

    assert.equal((await fetch(base + "/api/enrollment/status")).status, 401);
    assert.equal((await fetch(base + "/api/enrollment/status", { headers: ownerHeaders })).status, 200);
    assert.equal((await fetch(base + "/api/enrollment/claim-admin", { method: "POST" })).status, 401);
    assert.equal((await fetch(base + "/api/enrollment/claim-admin", { method: "POST", headers: ownerHeaders })).status, 201);
    assert.equal((await fetch(base + "/api/enrollment/customers", { headers: ownerHeaders })).status, 401);
    const developerStatus = await new Promise<number>((resolve, reject) => {
      const request = http.request(base + "/api/enrollment/customers", {
        method: "GET",
        headers: {
          cookie: `boh_local_session=${localOwnerToken}`,
          authorization: "Bearer developer-session"
        }
      }, response => {
        response.resume();
        resolve(response.statusCode || 0);
      });
      request.on("error", reject);
      request.end();
    });
    assert.equal(developerStatus, 200);
    assert.equal((await fetch(base + "/api/developer/unlock", { method: "POST", headers: ownerHeaders })).status, 200);
    assert.equal((await fetch(base + "/api/items")).status, 401);
    assert.equal((await fetch(base + "/api/enrollmentish")).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
