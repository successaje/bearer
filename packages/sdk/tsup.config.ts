import { defineConfig } from "tsup";

/**
 * The published package: ES modules and type declarations, one entry per subpath export. Inside this
 * repository the web app, MCP server and tests use the TypeScript source directly (`exports`), and
 * `publishConfig.exports` points the published package at `dist/` instead.
 */
export default defineConfig({
  entry: { index: "src/index.ts", seal: "src/seal.ts", intents: "src/intents.ts", link: "src/link.ts", offers: "src/offers.ts" },
  format: ["esm"],
  dts: true,
  clean: true,
  target: "es2022",
  // fetch, TextEncoder and @noble/@scure only: the same build runs in browsers, Node 20+ and edge runtimes.
  platform: "neutral",
  splitting: true,
  sourcemap: true,
  treeshake: true,
});
