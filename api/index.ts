/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// The build step bundles the complete TypeScript handler graph to JavaScript.
// Vercel's Node runtime must not load nested .ts files directly.
export { default } from "./bundle.mjs";
