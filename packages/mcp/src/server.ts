/**
 * The Bearer MCP server over stdio: one JSON-RPC message per line in, one per line out. Anything
 * else goes to stderr, because stdout belongs to the protocol. Start it with bin/bearer-mcp.mjs.
 *
 * Environment, all optional:
 * - BEARER_CONTRACT (default bearer.testnet) and BEARER_NEAR_RPC;
 * - BEARER_ACCOUNT_ID turns on the write tools (create_vault, transfer_vault, send_as_link), acting
 *   for that testnet account. Its key comes from BEARER_PRIVATE_KEY, or from
 *   ~/.near-credentials/testnet/<account>.json. Without it, the server is read-only.
 */
import { createInterface } from "node:readline";
import { TESTNET_ENDPOINTS } from "@bearervault/sdk";
import { checkSeal, vaultsHeldBy, type SealCheckOptions } from "@bearervault/sdk/seal";
import { createHandler, type Writer } from "./protocol";
import { assertTestnetRpc, createWriter, loadSigner } from "./writer";

const contractId = process.env.BEARER_CONTRACT || "bearer.testnet";
const endpoints = process.env.BEARER_NEAR_RPC ? { near: process.env.BEARER_NEAR_RPC } : undefined;

let writer: Writer | null = null;
try {
  const signer = loadSigner(process.env);
  if (signer) {
    const rpcUrl = endpoints?.near ?? TESTNET_ENDPOINTS.near;
    await assertTestnetRpc(rpcUrl);
    writer = createWriter({ signer, contractId, rpcUrl });
  }
} catch (e) {
  process.stderr.write(`bearer-mcp: ${(e as Error).message}\n`);
  process.exit(1);
}

const { handleLine } = createHandler({
  checkSeal: (id: string, opts?: SealCheckOptions) => checkSeal(id, { ...opts, contractId, endpoints }),
  vaultsHeldBy: (account: string) => vaultsHeldBy(account, { contractId, endpoints }),
  writer,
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
process.stderr.write(
  writer
    ? `bearer-mcp: vaults on ${contractId}; writes act for ${writer.accountId}\n`
    : `bearer-mcp: checking vaults on ${contractId}, read-only (set BEARER_ACCOUNT_ID to act for an account)\n`,
);
