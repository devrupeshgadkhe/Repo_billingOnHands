import assert from "node:assert/strict";
import test from "node:test";
import { resolveLocalServerHost } from "./localNetworkPolicy.js";

test("defaults local server binding to IPv4 loopback", () => {
  assert.equal(resolveLocalServerHost(), "127.0.0.1");
  assert.equal(resolveLocalServerHost("  "), "127.0.0.1");
});

test("allows explicit loopback addresses for local development and Electron", () => {
  for (const host of ["localhost", "127.0.0.1", "127.0.0.2", "::1", "[::1]"]) {
    const resolved = resolveLocalServerHost(host);
    assert.ok(["localhost", "127.0.0.1", "127.0.0.2", "::1"].includes(resolved));
  }
});

test("rejects wildcard, private-network, link-local, and public interface bindings", () => {
  for (const host of ["0.0.0.0", "::", "192.168.1.10", "10.0.0.4", "172.16.0.5", "fe80::1", "8.8.8.8", "billing.local"]) {
    assert.throws(() => resolveLocalServerHost(host), /LAN binding is disabled/);
  }
});
