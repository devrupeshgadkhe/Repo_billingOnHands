/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Keep this import extensionless so Vercel bundles the TypeScript handler
// into the serverless function instead of leaving a runtime .ts import.
import { vercelHandler } from "../src/server/vercelHandler";

export default vercelHandler;
