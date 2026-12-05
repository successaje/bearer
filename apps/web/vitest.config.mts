import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for the browser code that holds keys, signs and encrypts. They run in Node, which has
// the same WebCrypto as browsers; nothing here touches the network.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
