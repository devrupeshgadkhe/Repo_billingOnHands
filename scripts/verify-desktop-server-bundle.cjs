const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "boh-desktop-server-smoke-"));
  const port = 3127;
  process.env.NODE_ENV = "production";
  process.env.ELECTRON_ENV = "true";
  process.env.ELECTRON_USER_DATA = userData;
  process.env.PORT = String(port);

  try {
    const serverModule = require("../dist/server.cjs");
    assert.equal(typeof serverModule.startServer, "function", "Bundled desktop server must export startServer.");

    const started = await serverModule.startServer(port);
    assert.equal(started.port, port, "Bundled desktop server must bind the requested port.");

    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(10000)
    });
    assert.equal(response.status, 200, "Bundled desktop server health endpoint must return HTTP 200.");
    console.log("PASS: bundled desktop Express server started and health check returned HTTP 200.");
  } catch (error) {
    console.error("Desktop server bundle smoke test failed:", error);
    process.exitCode = 1;
  } finally {
    fs.rmSync(userData, { recursive: true, force: true });
    // The test server owns timers and a listening socket; terminate this
    // short-lived verification process after its assertions complete.
    setTimeout(() => process.exit(process.exitCode || 0), 100);
  }
})();
