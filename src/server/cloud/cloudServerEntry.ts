import { startCloudServer } from "./cloudServer.ts";

startCloudServer().catch(error => {
  // Do not print connection strings or environment values in startup failures.
  console.error("Cloud API startup failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
