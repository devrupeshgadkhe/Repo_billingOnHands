const base = require("./package.json").build;

module.exports = {
  ...base,
  appId: "com.billingonhand.beta",
  productName: "BillingOnHand-Beta",
  directories: {
    ...base.directories,
    output: "dist-desktop-beta"
  },
  publish: {
    provider: "generic",
    url: "https://github.com/devrupeshgadkhe/Repo_billingOnHands/releases/download/beta-latest/"
  },
  win: {
    ...base.win,
    artifactName: "BillingOnHand-Beta-Setup-${version}.${ext}"
  },
  nsis: {
    ...base.nsis,
    shortcutName: "Billing On Hand Beta",
    uninstallDisplayName: "Billing On Hand Beta"
  },
  detectUpdateChannel: false
};
