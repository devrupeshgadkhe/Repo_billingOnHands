export interface DeveloperSessionRecord {
  actor: string;
  expiresAt: number;
}

/**
 * Developer bearer sessions are deliberately process-bound. A signed token
 * alone is never sufficient: every request must match a currently issued,
 * unexpired registry entry, so logout, expiry and server restart revoke access.
 */
export class DeveloperSessionStore {
  private readonly sessions = new Map<string, DeveloperSessionRecord>();

  constructor(private readonly now: () => number = Date.now) {}

  issue(token: string, actor: string, ttlMs: number): void {
    if (!token || !actor || !Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
      throw new TypeError("A token, actor and positive session lifetime are required.");
    }
    this.pruneExpired();
    this.sessions.set(token, { actor, expiresAt: this.now() + ttlMs });
  }

  resolve(token: string): string | null {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt <= this.now()) {
      this.sessions.delete(token);
      return null;
    }
    return session.actor;
  }

  revoke(token: string): boolean {
    if (!token) return false;
    return this.sessions.delete(token);
  }

  private pruneExpired(): void {
    const now = this.now();
    for (const [token, session] of this.sessions) {
      if (session.expiresAt <= now) this.sessions.delete(token);
    }
  }
}
