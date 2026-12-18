const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const {
  isPreProductionVersion,
  isPreProductionApp,
  resolveUserDataPath
} = require("../release-channel.cjs");

const productionPath = path.join("C:", "Users", "TestUser", "AppData", "Roaming", "BillingOnHand");
const appDataPath = path.join("C:", "Users", "TestUser", "AppData", "Roaming");
const betaPath = path.join(appDataPath, "BillingOnHand-PreProduction");

assert.equal(isPreProductionVersion("1.1.20"), false);
assert.equal(isPreProductionVersion("1.2.0-beta.1"), true);
assert.equal(isPreProductionVersion("1.2.0-alpha.2"), true);
assert.equal(isPreProductionVersion("1.2.0-rc.1"), true);
assert.equal(isPreProductionApp("BillingOnHand-Beta"), true);
assert.equal(isPreProductionApp("Billing On Hand Beta"), true);
assert.equal(isPreProductionApp("BillingOnHand"), false);

assert.equal(resolveUserDataPath(appDataPath, "1.1.20", productionPath), productionPath);
assert.equal(resolveUserDataPath(appDataPath, "1.1.20", productionPath, "BillingOnHand-Beta"), betaPath);
assert.equal(resolveUserDataPath(appDataPath, "1.2.0-beta.1", productionPath), betaPath);


const packageConfig = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
const betaConfig = require("../electron-builder.beta.cjs");

// Stable production identity and GitHub update feed must remain unchanged.
assert.equal(packageConfig.build.appId, "com.billingonhand.app");
assert.equal(packageConfig.build.productName, "BillingOnHand");
assert.equal(packageConfig.build.directories.output, "dist-desktop");
assert.equal(packageConfig.build.publish.provider, "github");
assert.ok(packageConfig.build.files.includes("release-channel.cjs"));

// Beta must install separately and consume only the rolling beta-latest feed.
assert.equal(betaConfig.appId, "com.billingonhand.beta");
assert.equal(betaConfig.productName, "BillingOnHand-Beta");
assert.equal(betaConfig.directories.output, "dist-desktop-beta");
assert.equal(betaConfig.publish.provider, "generic");
assert.match(betaConfig.publish.url, /releases\\/download\\/beta-latest\\/$/);
assert.equal(betaConfig.detectUpdateChannel, false);
assert.equal(betaConfig.nsis.shortcutName, "Billing On Hand Beta");
assert.equal(betaConfig.nsis.uninstallDisplayName, "Billing On Hand Beta");
assert.ok(betaConfig.files.includes("release-channel.cjs"));

console.log("Stable/Beta installer identities, update feeds, and data isolation tests passed.");
