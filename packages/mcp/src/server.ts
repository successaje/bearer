/**
 * The Bearer MCP server over stdio: one JSON-RPC message per line in, one per line out. Anything
 * else goes to stderr, because stdout belongs to the protocol. Start it with bin/bearer-mcp.mjs.
 *
 * Environment, all optional: BEARER_CONTRACT (default bearer.testnet) and BEARER_NEAR_RPC.
 */
import { createInterface } from "node:readline";
import { checkSeal, vaultsHeldBy, type SealCheckOptions } from "@bearer/sdk/seal";
import { createHandler } from "./protocol";

const contractId = process.env.BEARER_CONTRACT || "bearer.testnet";
const endpoints = process.env.BEARER_NEAR_RPC ? { near: process.env.BEARER_NEAR_RPC } : undefined;

const { handleLine } = createHandler({
  checkSeal: (id: string, opts?: SealCheckOptions) => checkSeal(id, { ...opts, contractId, endpoints }),
  vaultsHeldBy: (account: string) => vaultsHeldBy(account, { contractId, endpoints }),
});

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const pending = new Set<Promise<void>>();
// Answers go out as each finishes, as JSON-RPC allows; ids pair each answer with its request.
lines.on("line", (line) => {
  const p: Promise<void> = handleLine(line)
    .then((out) => {
      if (out) process.stdout.write(`${out}\n`);
    })
    .catch((e: unknown) => {
      process.stderr.write(`bearer-mcp: ${(e as Error).message}\n`);
    })
    .finally(() => pending.delete(p));
  pending.add(p);
});
// When the client hangs up, finish what was asked, then stop.
lines.on("close", () => void Promise.all(pending).then(() => process.exit(0)));
process.stderr.write(`bearer-mcp: checking vaults on ${contractId}, read-only\n`);
