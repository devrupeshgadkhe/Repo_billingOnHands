import type { NextFunction, Request, Response } from "express";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createExclusiveMutationQueue() {
  let tail: Promise<void> = Promise.resolve();

  return async function acquire(): Promise<() => void> {
    const previous = tail;
    let unlock!: () => void;
    tail = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    await previous;

    let released = false;
    return () => {
      if (released) return;
      released = true;
      unlock();
    };
  };
}

/**
 * Serializes state-changing API requests while the compatibility SQLite
 * adapter stores the full DatabaseState in one row. The lock is held until
 * the response finishes or the client disconnects, so each handler's
 * read-modify-write cycle runs after the preceding mutation has completed.
 */
export function createLocalMutationQueueMiddleware(
  isEnabled: () => boolean
): (req: Request, res: Response, next: NextFunction) => void {
  const acquire = createExclusiveMutationQueue();

  return (req, res, next) => {
    if (
      !isEnabled() ||
      !MUTATING_METHODS.has(req.method.toUpperCase()) ||
      !req.path.startsWith("/api/")
    ) {
      next();
      return;
    }

    void acquire().then((release) => {
      // A request can disconnect while waiting behind another mutation. Do not
      // execute a stale write after its client has gone away.
      if (req.aborted || res.destroyed) {
        release();
        return;
      }

      let released = false;
      const releaseOnce = () => {
        if (released) return;
        released = true;
        res.removeListener("finish", releaseOnce);
        res.removeListener("close", releaseOnce);
        release();
      };

      res.once("finish", releaseOnce);
      res.once("close", releaseOnce);
      try {
        next();
      } catch (error) {
        releaseOnce();
        next(error);
      }
    }).catch(next);
  };
}
