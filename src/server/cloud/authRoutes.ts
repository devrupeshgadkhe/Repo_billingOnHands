import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import {
  authenticateCloudUser,
  type CloudLoginResult
} from "./authService.ts";
import {
  resolveAuthSession,
  revokeAuthSession
} from "./authRepository.ts";
import { hashOpaqueSessionToken } from "./sessionTokens.ts";
import {
  withCloudTransaction,
  type CloudPgPool
} from "./tenantTransaction.ts";

export interface SharedRateLimitGate {
  /**
   * Must be backed by a shared store in multi-instance deployments.
   * Implementations must atomically consume the key across all API instances.
   */
  consume(key: string): Promise<
    | { allowed: true }
    | { allowed: false; retryAfterSeconds: number }
  >;
}

export interface CloudAuthRouterOptions {
  pool: CloudPgPool;
  allowedOrigins: readonly string[];
  rateLimiter: SharedRateLimitGate;
  authenticate?: (
    client: Parameters<typeof authenticateCloudUser>[0],
    identifier: string,
    password: string
  ) => Promise<CloudLoginResult>;
  sessionCookieName?: string;
  csrfCookieName?: string;
  now?: () => Date;
  createCsrfToken?: () => string;
}

const DEFAULT_SESSION_COOKIE = "__Host-boh_session";
const DEFAULT_CSRF_COOKIE = "__Host-boh_csrf";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_EMAIL_LENGTH = 320;
const MAX_PASSWORD_BYTES = 1_024;
const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;

function readCookie(req: Request, cookieName: string): string | null {
  const header = req.get("cookie");
  if (!header) return null;

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== cookieName) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function setCsrfCookie(
  res: Response,
  cookieName: string,
  token: string
): void {
  res.cookie(cookieName, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/"
  });
}

function clearAuthCookies(
  res: Response,
  sessionCookieName: string,
  csrfCookieName: string
): void {
  const options = {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/"
  };
  res.clearCookie(sessionCookieName, options);
  res.clearCookie(csrfCookieName, options);
}

function isAllowedOrigin(req: Request, allowedOrigins: ReadonlySet<string>): boolean {
  const origin = req.get("origin");
  if (!origin || !allowedOrigins.has(origin)) return false;

  const fetchSite = req.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }
  return true;
}

function csrfMatches(req: Request, cookieName: string): boolean {
  const cookie = readCookie(req, cookieName);
  const header = req.get("x-csrf-token");
  if (
    !cookie ||
    !header ||
    !TOKEN_PATTERN.test(cookie) ||
    !TOKEN_PATTERN.test(header)
  ) {
    return false;
  }

  const left = Buffer.from(cookie, "utf8");
  const right = Buffer.from(header, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function accountRateKey(identifier: string): string {
  const digest = createHash("sha256").update(identifier).digest("hex");
  return `cloud-login:account:${digest}`;
}

function validateOriginConfiguration(origins: readonly string[]): Set<string> {
  if (origins.length === 0) {
    throw new Error("At least one trusted HTTPS origin is required for cloud authentication.");
  }

  const normalized = new Set<string>();
  for (const origin of origins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("Cloud authentication origins must be valid HTTPS origins.");
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== origin ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("Cloud authentication origins must be exact HTTPS origins without paths.");
    }
    normalized.add(origin);
  }
  return normalized;
}

async function applyRateLimit(
  gate: SharedRateLimitGate,
  keys: readonly string[]
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  let retryAfterSeconds = 1;
  for (const key of keys) {
    const result = await gate.consume(key);
    if (result.allowed === false) {
      retryAfterSeconds = Math.max(retryAfterSeconds, result.retryAfterSeconds);
      return { allowed: false, retryAfterSeconds };
    }
  }
  return { allowed: true };
}

function isAllowedCsrfBootstrap(req: Request, allowedOrigins: ReadonlySet<string>): boolean {
  if (req.get("origin")) {
    return isAllowedOrigin(req, allowedOrigins);
  }
  const fetchSite = req.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite !== "same-origin") {
    return false;
  }
  const forwardedHost = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim().toLowerCase();
  if (!forwardedHost) return false;
  for (const allowed of allowedOrigins) {
    try {
      if (new URL(allowed).host.toLowerCase() === forwardedHost) {
        return true;
      }
    } catch {}
  }
  return false;
}

export function createCloudAuthRouter(options: CloudAuthRouterOptions) {
  const router = Router();
  const allowedOrigins = validateOriginConfiguration(options.allowedOrigins);
  const sessionCookieName = options.sessionCookieName ?? DEFAULT_SESSION_COOKIE;
  const csrfCookieName = options.csrfCookieName ?? DEFAULT_CSRF_COOKIE;
  const now = options.now ?? (() => new Date());
  const createCsrfToken =
    options.createCsrfToken ?? (() => randomBytes(32).toString("base64url"));
  const authenticate = options.authenticate ?? authenticateCloudUser;

  router.get("/csrf", (req, res) => {
    if (!req.secure) {
      res.status(400).json({ error: "HTTPS is required." });
      return;
    }
    if (!isAllowedCsrfBootstrap(req, allowedOrigins)) {
      res.status(403).json({ error: "Origin is not allowed." });
      return;
    }

    const token = createCsrfToken();
    if (!TOKEN_PATTERN.test(token)) {
      res.status(500).json({ error: "Unable to initialize request security." });
      return;
    }
    setCsrfCookie(res, csrfCookieName, token);
    res.setHeader("Cache-Control", "no-store");
    res.json({ csrfToken: token });
  });

  router.post("/login", async (req, res, next) => {
    try {
      if (!req.secure) {
        res.status(400).json({ error: "HTTPS is required." });
        return;
      }
      if (!isAllowedOrigin(req, allowedOrigins)) {
        res.status(403).json({ error: "Origin is not allowed." });
        return;
      }
      if (!csrfMatches(req, csrfCookieName)) {
        res.status(403).json({ error: "CSRF validation failed." });
        return;
      }

      const body = req.body as { identifier?: unknown; username?: unknown; email?: unknown; password?: unknown } | undefined;
      if (
        !body ||
        typeof (body.identifier ?? body.username ?? body.email) !== "string" ||
        typeof body.password !== "string" ||
        !String(body.identifier ?? body.username ?? body.email).trim() ||
        String(body.identifier ?? body.username ?? body.email).length > MAX_EMAIL_LENGTH ||
        !body.password ||
        Buffer.byteLength(body.password, "utf8") > MAX_PASSWORD_BYTES
      ) {
        res.status(400).json({ error: "Username/email and password are required." });
        return;
      }

      const identifier = String(body.identifier ?? body.username ?? body.email).trim().toLowerCase();
      const ip = req.ip;
      if (!ip) {
        res.status(503).json({ error: "Login protection is temporarily unavailable." });
        return;
      }

      let limit: Awaited<ReturnType<typeof applyRateLimit>>;
      try {
        limit = await applyRateLimit(options.rateLimiter, [
          `cloud-login:ip:${ip}`,
          accountRateKey(identifier)
        ]);
      } catch {
        res.status(503).json({ error: "Login protection is temporarily unavailable." });
        return;
      }
      if (limit.allowed === false) {
        res.setHeader("Retry-After", String(limit.retryAfterSeconds));
        res.status(429).json({ error: "Too many login attempts. Try again later." });
        return;
      }

      const result = await withCloudTransaction(options.pool, (client) =>
        authenticate(client, identifier, body.password as string)
      );

      const csrfToken = createCsrfToken();
      if (!TOKEN_PATTERN.test(csrfToken)) {
        throw new Error("CSRF token generator returned an invalid token.");
      }

      const remainingMs = Math.max(
        0,
        Math.min(
          SESSION_ABSOLUTE_MS,
          result.absoluteExpiresAt.getTime() - now().getTime()
        )
      );

      res.cookie(sessionCookieName, result.token, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        expires: result.absoluteExpiresAt,
        maxAge: remainingMs
      });
      setCsrfCookie(res, csrfCookieName, csrfToken);
      res.setHeader("Cache-Control", "no-store");
      res.json({ authenticated: true, csrfToken });
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "CloudAuthenticationError"
      ) {
        res.status(401).json({ error: "Invalid username/email or password." });
        return;
      }
      next(error);
    }
  });

  router.post("/logout", async (req, res, next) => {
    try {
      if (!req.secure) {
        res.status(400).json({ error: "HTTPS is required." });
        return;
      }
      if (!isAllowedOrigin(req, allowedOrigins)) {
        res.status(403).json({ error: "Origin is not allowed." });
        return;
      }
      if (!csrfMatches(req, csrfCookieName)) {
        res.status(403).json({ error: "CSRF validation failed." });
        return;
      }

      const token = readCookie(req, sessionCookieName);
      if (token && TOKEN_PATTERN.test(token)) {
        const tokenHash = hashOpaqueSessionToken(token);
        await withCloudTransaction(options.pool, async (client) => {
          const session = await resolveAuthSession(
            client,
            tokenHash,
            new Date(now().getTime() + 12 * 60 * 60 * 1000)
          );
          if (session) {
            const revoked = await revokeAuthSession(
              client,
              session.sessionId,
              session.userId,
              "logout"
            );
            if (!revoked) {
              throw new Error("Authenticated session could not be revoked.");
            }
          }
        });
      }

      clearAuthCookies(res, sessionCookieName, csrfCookieName);
      res.setHeader("Cache-Control", "no-store");
      res.json({ authenticated: false });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
