/**
 * The Bearer MCP server over stdio: one JSON-RPC message per line in, one per line out. Anything
 * else goes to stderr, because stdout belongs to the protocol. Start it with bin/bearer-mcp.mjs.
 *
 * Environment, all optional:
 * - BEARER_NETWORK: testnet (the default) or mainnet. Mainnet is read-only: check_vault and
 *   vaults_held_by read bearervault.near, list_offers and check_offer read the offers to sell vaults
 *   through NEAR Intents, and the server refuses to start with BEARER_ACCOUNT_ID set;
 * - BEARER_CONTRACT (default: the network's) and BEARER_NEAR_RPC;
 * - BEARER_ACCOUNT_ID turns on the write tools (create_vault, transfer_vault, send_as_link), acting
 *   for that testnet account. Its key comes from BEARER_PRIVATE_KEY, or from
 *   ~/.near-credentials/testnet/<account>.json. Without it, the server is read-only.
 */
import { createInterface } from "node:readline";
import { TESTNET_ENDPOINTS } from "@bearervault/sdk";
import { checkOffer, parseOffer, readOffers } from "@bearervault/sdk/offers";
import { checkSeal, vaultsHeldBy, type SealCheckOptions } from "@bearervault/sdk/seal";
import { configFromEnv, type ServerConfig } from "./config";
import { createHandler, type Writer } from "./protocol";
import { assertTestnetRpc, createWriter, loadSigner } from "./writer";

let config: ServerConfig;
let writer: Writer | null = null;
try {
  config = configFromEnv(process.env);
  const signer = loadSigner(process.env);
  if (signer) {
    const rpcUrl = config.endpoints?.near ?? TESTNET_ENDPOINTS.near;
    await assertTestnetRpc(rpcUrl);
    writer = createWriter({ signer, contractId: config.contractId, rpcUrl });
  }
} catch (e) {
  process.stderr.write(`bearer-mcp: ${(e as Error).message}\n`);
  process.exit(1);
}

const { network, contractId, endpoints } = config;
const { handleLine } = createHandler({
  network,
  checkSeal: (id: string, opts?: SealCheckOptions) => checkSeal(id, { ...opts, network, contractId, endpoints }),
  vaultsHeldBy: (account: string) => vaultsHeldBy(account, { network, contractId, endpoints }),
  // Offers exist on mainnet only: sellers publish them in social.near and sell through intents.near.
  offers:
    network === "mainnet"
      ? {
          readOffers: () => readOffers({ rpcUrl: endpoints?.near, vaultContract: contractId }),
          parseOffer,
          checkOffer: (offer, opts) => checkOffer(offer, { rpcUrl: endpoints?.near, contents: opts?.contents }),
        }
      : null,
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
    : `bearer-mcp: checking vaults on ${contractId} (${network}), read-only${network === "testnet" ? " (set BEARER_ACCOUNT_ID to act for an account)" : ""}\n`,
);
