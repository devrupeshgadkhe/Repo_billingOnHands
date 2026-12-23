import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalDeviceRegistry } from "./localDeviceRegistry.ts";

function withRegistry(run: (filePath: string) => void): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "boh-local-devices-"));
  try {
    run(path.join(directory, "devices.json"));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("issues high-entropy pairing codes and persists only their SHA-256 digest", () => {
  withRegistry((filePath) => {
    const registry = new LocalDeviceRegistry(filePath, () => 1_000_000);
    const issued = registry.issuePairingCode("Owner", "Counter Tablet");
    assert.match(issued.code, /^BOH-[A-F0-9]{12}$/);
    assert.equal(issued.expiresAt, 1_600_000);
    const persisted = fs.readFileSync(filePath, "utf8");
    assert.equal(persisted.includes(issued.code), false);
    assert.equal(Object.keys(JSON.parse(persisted).pairings).length, 1);
  });
});

test("pairing codes are single-use and bind a device to the authenticated username", () => {
  withRegistry((filePath) => {
    const registry = new LocalDeviceRegistry(filePath, () => 2_000_000);
    const { code } = registry.issuePairingCode("owner", "Front Desk");
    const device = registry.consumePairingCode(code, "Cashier");
    assert.ok(device);
    assert.match(device.deviceId, /^device_[a-f0-9]{32}$/);
    assert.equal(device.username, "cashier");
    assert.equal(device.label, "Front Desk");
    assert.equal(registry.consumePairingCode(code, "cashier"), null);
    assert.equal(registry.listDevices().length, 1);
  });
});

test("expired and malformed pairing codes are rejected", () => {
  withRegistry((filePath) => {
    let now = 3_000_000;
    const registry = new LocalDeviceRegistry(filePath, () => now, 1000);
    const { code } = registry.issuePairingCode("owner", "Kitchen Tablet");
    now += 1001;
    assert.equal(registry.consumePairingCode(code, "staff"), null);
    assert.equal(registry.consumePairingCode("not-a-code", "staff"), null);
  });
});

test("revoked devices cannot be treated as active and revocation is idempotent", () => {
  withRegistry((filePath) => {
    const registry = new LocalDeviceRegistry(filePath, () => 4_000_000);
    const { code } = registry.issuePairingCode("owner", "Billing PC");
    const device = registry.consumePairingCode(code, "owner");
    assert.ok(device);
    assert.equal(registry.isDeviceActive(device.deviceId), true);
    assert.equal(registry.revokeDevice(device.deviceId), true);
    assert.equal(registry.isDeviceActive(device.deviceId), false);
    assert.equal(registry.revokeDevice(device.deviceId), false);
  });
});

test("corrupt registry fails closed instead of resetting device revocations", () => {
  withRegistry((filePath) => {
    fs.writeFileSync(filePath, "{bad-json");
    const registry = new LocalDeviceRegistry(filePath);
    assert.throws(() => registry.listDevices(), /registry is corrupt/);
    assert.throws(() => registry.issuePairingCode("owner", "Tablet"), /registry is corrupt/);
  });
});
