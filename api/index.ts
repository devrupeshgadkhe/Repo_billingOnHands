/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// The handler source is included explicitly by vercel.json includeFiles.
// Keep the .ts extension for Node ESM module resolution at runtime.
import { vercelHandler } from "../src/server/vercelHandler.ts";

export default vercelHandler;
