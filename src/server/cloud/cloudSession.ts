import { timingSafeEqual } from "node:crypto";
import { type Request, type Response, type NextFunction } from "express";
import { resolveAuthSession } from "./authRepository.ts";
import { hashOpaqueSessionToken } from "./sessionTokens.ts";
import { withCloudTransaction, type CloudPgPool } from "./tenantTransaction.ts";

const SESSION_COOKIE_NAME = "__Host-boh_session";
const CSRF_COOKIE_NAME = "__Host-boh_csrf";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function readCookie(req: Request, cookieName: string): string | null {
  const header = req.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== cookieName) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function hasValidCsrfToken(req: Request): boolean {
  const cookieToken = readCookie(req, CSRF_COOKIE_NAME);
  const headerToken = req.get("x-csrf-token");
  if (
    !cookieToken ||
    !headerToken ||
    !TOKEN_PATTERN.test(cookieToken) ||
    !TOKEN_PATTERN.test(headerToken)
  ) {
    return false;
  }
  const cookieBytes = Buffer.from(cookieToken, "utf8");
  const headerBytes = Buffer.from(headerToken, "utf8");
  return cookieBytes.length === headerBytes.length &&
    timingSafeEqual(cookieBytes, headerBytes);
}

export function createCloudSessionMiddleware(pool: CloudPgPool) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !hasValidCsrfToken(req)) {
        res.status(403).json({ error: "CSRF validation failed." });
        return;
      }

      const token = readCookie(req, SESSION_COOKIE_NAME);
      if (!token || !TOKEN_PATTERN.test(token)) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      const now = new Date();
      const session = await withCloudTransaction(pool, client =>
        resolveAuthSession(
          client,
          hashOpaqueSessionToken(token),
          new Date(now.getTime() + 12 * 60 * 60 * 1000)
        )
      );
      if (!session) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      res.locals.cloudUserId = session.userId;
      next();
    } catch (error) {
      next(error);
    }
  };
}
