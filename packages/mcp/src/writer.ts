/**
 * The write side of the MCP server: one NEAR testnet account whose key this machine holds, acting
 * for the agent. Off unless BEARER_ACCOUNT_ID is set. With it, the agent can mint a vault and hand
 * one over, to an account or as a Bearer link; without it, the server stays read-only.
 *
 * The key is read from BEARER_PRIVATE_KEY, or else from ~/.near-credentials/testnet/<account>.json,
 * where near-cli keeps it. It's never logged and never returned to the agent. Testnet only: the
 * server refuses to write to a contract that isn't a .testnet account.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TestnetBearerClient, type Finish } from "@bearervault/sdk";
import { accountBalance, holderOf, keyWallet, linkUrl, moveVaultIntoLink, nearPublicKey, nearSecretKey, newLinkKey, parseLinkKey, type LinkKey } from "@bearervault/sdk/link";
import type { Writer } from "./protocol";

export interface SignerConfig {
  accountId: string;
  key: LinkKey;
}

/** The signer from the environment, or `null` when writes are off. Throws on a bad setup, so it fails at start, not mid-call. */
export function loadSigner(env: NodeJS.ProcessEnv, credentialsDir = join(homedir(), ".near-credentials", "testnet")): SignerConfig | null {
  const accountId = env.BEARER_ACCOUNT_ID?.trim();
  if (!accountId) return null;
  let secret = env.BEARER_PRIVATE_KEY?.trim();
  if (!secret) {
    const file = join(credentialsDir, `${accountId}.json`);
    if (!existsSync(file)) throw new Error(`BEARER_ACCOUNT_ID is ${accountId}, but there's no BEARER_PRIVATE_KEY and no key file at ${file}.`);
    secret = (JSON.parse(readFileSync(file, "utf8")) as { private_key?: string }).private_key;
  }
  const parsed = secret ? parseLinkKey(secret) : null;
  if (!parsed) throw new Error(`The key for ${accountId} isn't an ed25519 key.`);
  return { accountId, key: { ...parsed, accountId } };
}

/**
 * Writes are for NEAR testnet only, and the contract's name isn't proof of the network: the RPC must
 * say so itself (internal audit G9).
 */
export async function assertTestnetRpc(rpcUrl: string) {
  const body = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "status", params: [] }) })
    .then((r) => r.json())
    .catch(() => null);
  const chain = (body as { result?: { chain_id?: string } } | null)?.result?.chain_id;
  if (chain !== "testnet") throw new Error(`Writes are testnet only, and ${rpcUrl} answers as ${chain ?? "nothing readable"}.`);
}

export function createWriter(o: { signer: SignerConfig; contractId: string; rpcUrl: string; credentialsDir?: string }): Writer {
  if (!o.contractId.endsWith(".testnet")) throw new Error(`Writes are testnet only, and ${o.contractId} isn't a testnet account.`);
  const wallet = keyWallet(o.signer.key, o.rpcUrl);
  const hashes: string[] = [];
  const tracked = {
    accountId: wallet.accountId,
    send: async (receiverId: string, calls: Parameters<typeof wallet.send>[1]) => {
      const r = await wallet.send(receiverId, calls);
      hashes.push(r.txHash);
      return r;
    },
  };
  const client = new TestnetBearerClient({ contractId: o.contractId, wallet: tracked, endpoints: { near: o.rpcUrl } });
  const credentialsDir = o.credentialsDir ?? join(homedir(), ".near-credentials", "testnet");
  const take = () => hashes.splice(0);
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /**
   * Waits until a final block names `holder`, so the seal check the agent reads next (which reads
   * final blocks) already shows the handover. A transaction executes a second or two before that.
   */
  async function settled(tokenId: string, holder: string) {
    for (let i = 0; i < 20; i++) {
      if ((await holderOf(o.rpcUrl, o.contractId, tokenId, "final")) === holder) return;
      await sleep(1000);
    }
  }

  return {
    accountId: o.signer.accountId,

    async accountExists(id) {
      return (await accountBalance(o.rpcUrl, id, "final")) !== null;
    },

    async createVault(input: { name?: string; finish: Finish }) {
      take();
      const v = await client.createVault(input, o.signer.accountId);
      return { tokenId: v.token_id, btc: v.btc_address, evm: v.evm_address, sol: v.sol_address, txHashes: take() };
    },

    async transfer(tokenId, receiverId) {
      take();
      await client.transfer(tokenId, receiverId, o.signer.accountId);
      await settled(tokenId, receiverId);
      return { txHashes: take() };
    },

    async sendAsLink(tokenId) {
      // The link's key goes to disk before anything moves, as near-cli keeps keys, so a crash
      // halfway can't lose the vault (threat T19).
      const key = newLinkKey();
      mkdirSync(credentialsDir, { recursive: true });
      const keyFile = join(credentialsDir, `${key.accountId}.json`);
      writeFileSync(keyFile, JSON.stringify({ account_id: key.accountId, public_key: nearPublicKey(key), private_key: nearSecretKey(key) }), { mode: 0o600 });
      chmodSync(keyFile, 0o600);
      take();
      await moveVaultIntoLink({ rpcUrl: o.rpcUrl, contract: o.contractId, tokenId, from: o.signer.accountId, link: key.accountId }, async (txs) => {
        for (const t of txs) await wallet.sendActions(t.receiverId, t.actions).then((r) => hashes.push(r.txHash));
      });
      await settled(tokenId, key.accountId);
      return { link: linkUrl(key), linkAccount: key.accountId, keyFile, txHashes: take() };
    },
  };
}
