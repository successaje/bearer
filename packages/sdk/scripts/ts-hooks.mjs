// Lets Node run the SDK's TypeScript directly (node --experimental-transform-types): imports written
// without an extension resolve as the bundler resolves them.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, next) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:") &&
      !context.parentURL.includes("/node_modules/")
    ) {
      const base = new URL(specifier, context.parentURL).href;
      if (!/\.[cm]?[jt]sx?$/.test(base)) {
        for (const ext of [".ts", "/index.ts"]) if (existsSync(fileURLToPath(base + ext))) return next(base + ext, context);
      }
    }
    return next(specifier, context);
  },
});
