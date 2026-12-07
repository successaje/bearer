import { defineConfig } from "tsup";

/**
 * The published command: one ES module with a shebang, run by `npx @bearervault/mcp`. Inside this
 * repository bin/bearer-mcp.mjs runs the TypeScript source instead; `publishConfig.bin` points the
 * published package at dist/server.js. @bearervault/sdk stays a dependency, not bundled.
 */
export default defineConfig({
  entry: { server: "src/server.ts" },
  format: ["esm"],
  platform: "node",
  target: "node20",
  clean: true,
  sourcemap: true,
  banner: { js: "#!/usr/bin/env node" },
});
