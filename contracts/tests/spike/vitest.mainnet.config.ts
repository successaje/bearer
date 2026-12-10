import { defineConfig } from "vitest/config";

/** Read-only mainnet checks hit public RPCs, so they never run with `pnpm test`. */
export default defineConfig({
  test: { include: ["spike/*.mainnet.ts"], testTimeout: 120_000, fileParallelism: false },
});
