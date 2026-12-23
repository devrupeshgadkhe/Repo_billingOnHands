import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createExclusiveMutationQueue, createLocalMutationQueueMiddleware } from "./localMutationQueue.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("exclusive mutation queue grants concurrent callers in FIFO order", async () => {
  const acquire = createExclusiveMutationQueue();
  const firstRelease = await acquire();
  const order: string[] = [];
  let secondRelease: (() => void) | undefined;
  let thirdRelease: (() => void) | undefined;

  const second = acquire().then((release) => {
    order.push("second");
    secondRelease = release;
  });
  const third = acquire().then((release) => {
    order.push("third");
    thirdRelease = release;
  });

  await tick();
  assert.deepEqual(order, []);
  firstRelease();
  await second;
  assert.deepEqual(order, ["second"]);
  secondRelease?.();
  await third;
  assert.deepEqual(order, ["second", "third"]);
  thirdRelease?.();
});

test("exclusive queue release is idempotent", async () => {
  const acquire = createExclusiveMutationQueue();
  const release = await acquire();
  release();
  release();
  const nextRelease = await acquire();
  nextRelease();
});

test("middleware bypasses reads, non-API requests, and disabled storage", async () => {
  for (const input of [
    { enabled: true, method: "GET", path: "/api/db" },
    { enabled: true, method: "POST", path: "/health" },
    { enabled: false, method: "POST", path: "/api/invoices" }
  ]) {
    const response = new EventEmitter();
    let nextCalls = 0;
    const middleware = createLocalMutationQueueMiddleware(() => input.enabled);
    middleware(
      { method: input.method, path: input.path } as never,
      response as never,
      () => { nextCalls += 1; }
    );
    assert.equal(nextCalls, 1);
  }
});

test("middleware holds a SQLite API mutation until response finish", async () => {
  const response = new EventEmitter();
  const middleware = createLocalMutationQueueMiddleware(() => true);
  let firstNext = 0;
  let secondNext = 0;

  middleware({ method: "POST", path: "/api/invoices" } as never, response as never, () => { firstNext += 1; });
  await tick();
  assert.equal(firstNext, 1);

  const secondResponse = new EventEmitter();
  middleware({ method: "PATCH", path: "/api/items/1" } as never, secondResponse as never, () => { secondNext += 1; });
  await tick();
  assert.equal(secondNext, 0);

  response.emit("finish");
  await tick();
  assert.equal(secondNext, 1);
  secondResponse.emit("finish");
});

test("middleware releases a disconnected client exactly once", async () => {
  const firstResponse = new EventEmitter();
  const secondResponse = new EventEmitter();
  const middleware = createLocalMutationQueueMiddleware(() => true);
  middleware({ method: "DELETE", path: "/api/items/1" } as never, firstResponse as never, () => {});
  await tick();
  middleware({ method: "POST", path: "/api/payments" } as never, secondResponse as never, () => {});
  await tick();
  firstResponse.emit("close");
  firstResponse.emit("finish");
  await tick();
  let secondNext = false;
  // The second request has already acquired its turn and its callback ran.
  // Emitting finish releases it so the queue remains usable.
  secondResponse.emit("finish");
  const thirdResponse = new EventEmitter();
  middleware({ method: "POST", path: "/api/third" } as never, thirdResponse as never, () => { secondNext = true; });
  await tick();
  assert.equal(secondNext, true);
  thirdResponse.emit("finish");
});

test("middleware skips a mutation when its client disconnects while queued", async () => {
  const firstResponse = new EventEmitter();
  const waitingResponse = new EventEmitter() as EventEmitter & { destroyed: boolean };
  waitingResponse.destroyed = false;
  const middleware = createLocalMutationQueueMiddleware(() => true);
  let firstNext = 0;
  let waitingNext = 0;

  middleware({ method: "POST", path: "/api/first", aborted: false } as never, firstResponse as never, () => { firstNext += 1; });
  await tick();
  middleware({ method: "POST", path: "/api/waiting", aborted: true } as never, waitingResponse as never, () => { waitingNext += 1; });
  await tick();
  assert.equal(firstNext, 1);
  assert.equal(waitingNext, 0);

  firstResponse.emit("finish");
  await tick();
  assert.equal(waitingNext, 0, "Disconnected queued writes must not reach route handlers.");

  const nextResponse = new EventEmitter();
  let nextCalls = 0;
  middleware({ method: "POST", path: "/api/next", aborted: false } as never, nextResponse as never, () => { nextCalls += 1; });
  await tick();
  assert.equal(nextCalls, 1, "The queue must remain usable after skipping a disconnected request.");
  nextResponse.emit("finish");
});
