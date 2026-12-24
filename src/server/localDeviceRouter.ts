import express, { type RequestHandler } from "express";
import type { LocalDeviceRecord, LocalDeviceRegistry } from "./localDeviceRegistry.js";
import type { LocalPairingRateLimiter } from "./localPairingRateLimit.js";
import type { LocalSessionStore } from "./localSessionStore.js";

export interface LocalPairingUser {
  username: string;
  passwordHash: string;
  name?: string;
  role: string;
  permissions?: unknown;
}

interface LocalDeviceRoutesDependencies {
  registry: Pick<LocalDeviceRegistry, "issuePairingCode" | "consumePairingCode" | "listDevices" | "revokeDevice">;
  sessions: Pick<LocalSessionStore, "issue" | "revokeDevice">;
  requireAdministration: RequestHandler;
  getUsers: () => LocalPairingUser[];
  verifyPassword: (password: string, passwordHash: string) => boolean;
  getDefaultPermissions: (role: string) => unknown;
  ipLimiter: Pick<LocalPairingRateLimiter, "check">;
  accountLimiter: Pick<LocalPairingRateLimiter, "check" | "clear">;
}

/** Routes for paired-device lifecycle. Mount only on the loopback local API. */
export function createLocalDeviceRouter(deps: LocalDeviceRoutesDependencies): express.Router {
  const router = express.Router();

  router.post("/pairing", deps.requireAdministration, (req, res) => {
    const label = typeof req.body?.label === "string" ? req.body.label.trim() : "";
    const actor = res.locals.localSessionUser as { username: string };
    try {
      const pairing = deps.registry.issuePairingCode(actor.username, label);
      res.setHeader("Cache-Control", "no-store");
      return res.status(201).json(pairing);
    } catch (error) {
      return res.status(400).json({ error: error instanceof Error ? error.message : "Could not create a pairing code." });
    }
  });

  router.post("/pair", (req, res) => {
    const { code, username, password } = req.body || {};
    if (typeof code !== "string" || typeof username !== "string" || typeof password !== "string" ||
        !username.trim() || !password) {
      return res.status(400).json({ error: "A pairing code, username, and password are required." });
    }

    // Never trust forwarded headers: the local server does not enable proxy trust.
    const sourceKey = String(req.socket.remoteAddress || "unknown").slice(0, 64);
    const accountKey = `${sourceKey}:${username.trim().toLowerCase().slice(0, 128)}`;
    const sourceLimit = deps.ipLimiter.check(sourceKey);
    const accountLimit = deps.accountLimiter.check(accountKey);
    if (!sourceLimit.allowed || !accountLimit.allowed) {
      const retryAfter = Math.max(sourceLimit.retryAfterSeconds, accountLimit.retryAfterSeconds);
      res.setHeader("Retry-After", String(retryAfter));
      res.setHeader("Cache-Control", "no-store");
      return res.status(429).json({
        error: "Too many pairing attempts. Try again after the retry interval.",
        retryAfterSeconds: retryAfter
      });
    }

    const user = deps.getUsers().find((candidate) =>
      candidate.username.toLowerCase() === username.trim().toLowerCase() &&
      deps.verifyPassword(password, candidate.passwordHash)
    );
    if (!user) return res.status(401).json({ error: "Invalid pairing code or account credentials." });

    let device: LocalDeviceRecord | null;
    try {
      device = deps.registry.consumePairingCode(code, user.username);
    } catch {
      return res.status(503).json({ error: "Local device pairing is temporarily unavailable." });
    }
    if (!device) return res.status(401).json({ error: "Invalid pairing code or account credentials." });

    deps.accountLimiter.clear(accountKey);
    res.setHeader("Cache-Control", "no-store");
    return res.status(201).json({
      deviceId: device.deviceId,
      deviceLabel: device.label,
      username: user.username,
      name: user.name,
      role: user.role,
      permissions: user.permissions || deps.getDefaultPermissions(user.role),
      token: deps.sessions.issue(user.username, device.deviceId)
    });
  });

  router.get("/", deps.requireAdministration, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json(deps.registry.listDevices());
  });

  router.delete("/:deviceId", deps.requireAdministration, (req, res) => {
    const deviceId = String(req.params.deviceId || "");
    if (!deps.registry.revokeDevice(deviceId)) {
      return res.status(404).json({ error: "Active paired device was not found." });
    }
    deps.sessions.revokeDevice(deviceId);
    return res.json({ message: "Device access has been revoked." });
  });

  return router;
}
