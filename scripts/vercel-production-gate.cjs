// Vercel Ignored Build Step: block automatic Production builds until the
// Cloud/Offline menu-parity release is explicitly authorized by a release commit.
// Vercel contract: exit 0 skips/cancels this Git build; exit 1 continues.
const environment = process.env.VERCEL_ENV || "";
const commitMessage = process.env.VERCEL_GIT_COMMIT_MESSAGE || "";
const releaseMarker = "[deploy-production]";
if (environment === "production" && !commitMessage.includes(releaseMarker)) {
  console.log("Production deployment held: Cloud menu parity release marker is absent.");
  process.exit(0);
}
console.log(environment === "production"
  ? "Approved production release marker found; continuing build."
  : "Non-production deployment; continuing build.");
process.exit(1);
