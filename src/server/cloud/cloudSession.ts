import { type Request, type Response, type NextFunction } from "express";
import { resolveAuthSession } from "./authRepository.ts";
import { hashOpaqueSessionToken } from "./sessionTokens.ts";
import { withCloudTransaction, type CloudPgPool } from "./tenantTransaction.ts";

const SESSION_COOKIE_NAME = "__Host-boh_session";
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function readSessionCookie(req: Request): string | null {
  const header = req.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== SESSION_COOKIE_NAME) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

export function createCloudSessionMiddleware(pool: CloudPgPool) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = readSessionCookie(req);
      if (!token || !SESSION_TOKEN_PATTERN.test(token)) {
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
