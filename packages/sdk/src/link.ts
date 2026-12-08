/**
 * Bearer links, and signing NEAR transactions with an ed25519 key, without a wallet or a framework.
 *
 * A Bearer link, `https://bearervault.xyz/claim#<key>`, is a vault you can send in a message. The key
 * is an ed25519 seed; its NEAR implicit account (the public key in hex) holds the vault and a little
 * NEAR for fees. Whoever has the link controls that account, so the link is the vault, like cash.
 * Handing the vault on moves it to another account, so an old copy of the link is left with nothing.
 *
 * The same signer works for any account whose full-access key you hold (`keyWallet` with that
 * account's id), which is how scripts and the MCP server act for a named account.
 *
 * Everything here runs in a browser or in Node 20+: fetch, TextEncoder and @noble/@scure only.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base58, base64, hex } from "@scure/base";
import { timedFetch } from "./http";
import type { FunctionCall, WalletAdapter } from "./testnet/client";

const NEAR = 10n ** 24n;
const TGAS = 10n ** 12n;

/** Where a Bearer link opens. The site runs on testnet: a link for a mainnet vault has no claim page yet. */
export const LINK_ORIGIN = "https://bearervault.xyz";

export interface LinkKey {
  seed: Uint8Array;
  publicKey: Uint8Array;
  /** The implicit account (public key in hex) for a link; a named account when signing for one. */
  accountId: string;
}

/** Reads a key: a base58 seed (a link's `#` part), or a NEAR `ed25519:` secret key. */
export function parseLinkKey(text: string): LinkKey | null {
  try {
    const raw = base58.decode(text.trim().replace(/^.*#/, "").replace(/^ed25519:/, ""));
    if (raw.length !== 32 && raw.length !== 64) return null;
    const seed = raw.slice(0, 32);
    const publicKey = ed25519.getPublicKey(seed);
    if (raw.length === 64 && hex.encode(raw.slice(32)) !== hex.encode(publicKey)) return null;
    return { seed, publicKey, accountId: hex.encode(publicKey) };
  } catch {
    return null;
  }
}

export function newLinkKey(): LinkKey {
  return parseLinkKey(base58.encode(ed25519.utils.randomSecretKey())) as LinkKey;
}

/** The link to send. The key is after `#`, which browsers never send to a server. */
export const linkUrl = (key: LinkKey, origin = LINK_ORIGIN) => `${origin}/claim#${base58.encode(key.seed)}`;

/** The key in NEAR's own format, as `~/.near-credentials` keeps it. */
export const nearSecretKey = (key: LinkKey) => `ed25519:${base58.encode(Uint8Array.from([...key.seed, ...key.publicKey]))}`;
export const nearPublicKey = (key: LinkKey) => `ed25519:${base58.encode(key.publicKey)}`;

/* ---------- NEAR RPC ---------- */

export class RpcError extends Error {}

async function rpc<T>(url: string, method: string, params: unknown): Promise<T> {
  const res = await timedFetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = await res.json();
  // Queries report some errors (a missing account or key) inside the result.
  const error = body.error ?? body.result?.error;
  if (error) throw new RpcError(typeof error === "string" ? error : JSON.stringify(error));
  return body.result as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What an account holds in NEAR: its balance, and the part storage doesn't keep. `null` if it doesn't exist. */
export async function accountBalance(
  rpcUrl: string,
  accountId: string,
  finality: "final" | "optimistic" = "final",
): Promise<{ yocto: bigint; spendable: bigint } | null> {
  try {
    const a = await rpc<{ amount: string; storage_usage: number }>(rpcUrl, "query", { request_type: "view_account", finality, account_id: accountId });
    const reserved = BigInt(a.storage_usage) * 10n ** 19n;
    return { yocto: BigInt(a.amount), spendable: BigInt(a.amount) > reserved ? BigInt(a.amount) - reserved : 0n };
  } catch (e) {
    if (/UNKNOWN_ACCOUNT|does not exist/.test(String(e))) return null;
    throw e;
  }
}

/** Who holds a vault now, from the contract's NEP-171 view. `null` if there's no such vault. */
export async function holderOf(rpcUrl: string, contract: string, tokenId: string, finality: "final" | "optimistic" = "optimistic"): Promise<string | null> {
  const r = await rpc<{ result: number[] }>(rpcUrl, "query", {
    request_type: "call_function",
    finality,
    account_id: contract,
    method_name: "nft_token",
    args_base64: base64.encode(new TextEncoder().encode(JSON.stringify({ token_id: tokenId }))),
  });
  const token = JSON.parse(new TextDecoder().decode(Uint8Array.from(r.result))) as { owner_id: string } | null;
  return token?.owner_id ?? null;
}

/* ---------- signing ---------- */

/** One action in a NEAR transaction: a function call, or plain NEAR sent to the receiver. */
export type TxAction = { kind: "call"; call: FunctionCall } | { kind: "transfer"; yocto: bigint };

/** Borsh, just enough for a NEAR transaction with function calls and transfers. */
class Borsh {
  private out: number[] = [];
  u8(n: number) {
    this.out.push(n & 0xff);
    return this;
  }
  u32(n: number) {
    for (let i = 0; i < 4; i++) this.out.push((n >>> (8 * i)) & 0xff);
    return this;
  }
  uint(n: bigint, bytes: number) {
    for (let i = 0; i < bytes; i++) this.out.push(Number((n >> BigInt(8 * i)) & 0xffn));
    return this;
  }
  fixed(b: Uint8Array) {
    for (const x of b) this.out.push(x);
    return this;
  }
  bytes(b: Uint8Array) {
    return this.u32(b.length).fixed(b);
  }
  string(s: string) {
    return this.bytes(new TextEncoder().encode(s));
  }
  done() {
    return Uint8Array.from(this.out);
  }
}

/** Transaction V0: signer, public key (0 = ed25519), nonce, receiver, block hash, actions. */
export function encodeTransaction(key: LinkKey, nonce: bigint, receiverId: string, blockHash: Uint8Array, actions: TxAction[]) {
  const w = new Borsh().string(key.accountId).u8(0).fixed(key.publicKey).uint(nonce, 8).string(receiverId).fixed(blockHash).u32(actions.length);
  for (const a of actions) {
    if (a.kind === "call") {
      const args = new TextEncoder().encode(JSON.stringify(a.call.args));
      w.u8(2).string(a.call.methodName).bytes(args).uint(a.call.gas, 8).uint(a.call.deposit, 16);
    } else {
      w.u8(3).uint(a.yocto, 16);
    }
  }
  return w.done();
}

type Outcome = { transaction: { hash: string }; status?: { SuccessValue?: string; Failure?: unknown } };

// The last nonce each account used from this process: the RPC can lag a transaction just sent.
const lastNonces = new Map<string, bigint>();

export type KeyWallet = WalletAdapter & {
  transfer(receiverId: string, yocto: bigint): Promise<{ txHash: string }>;
  sendActions(receiverId: string, actions: TxAction[]): Promise<{ txHash: string; returnValue: unknown }>;
};

/**
 * A key as a wallet: builds, signs and sends each transaction itself, then waits for every receipt
 * (the MPC signer's included). For a link, `key` is the link's; for a named account, pass its key
 * with `accountId` set to the account.
 */
export function keyWallet(key: LinkKey, rpcUrl: string): KeyWallet {
  const publicKey = nearPublicKey(key);
  const implicit = /^[0-9a-f]{64}$/.test(key.accountId);

  async function accessKey() {
    // A link funded a moment ago may not be visible yet.
    for (let i = 0; ; i++) {
      try {
        return await rpc<{ nonce: number; block_hash: string }>(rpcUrl, "query", {
          request_type: "view_access_key",
          finality: "optimistic",
          account_id: key.accountId,
          public_key: publicKey,
        });
      } catch (e) {
        if (i >= 5 || !/does not exist|UNKNOWN_ACCOUNT|UNKNOWN_ACCESS_KEY/.test(String(e))) {
          if (!/does not exist|UNKNOWN/.test(String(e))) throw new Error(String(e));
          throw new Error(implicit ? "This link's account doesn't exist on NEAR." : `${key.accountId} doesn't have this key on NEAR.`);
        }
        await sleep(1500);
      }
    }
  }

  async function send(receiverId: string, actions: TxAction[], attempt = 0): Promise<{ txHash: string; returnValue: unknown }> {
    // The nonce from the newest state, the block hash from a final block. A public RPC is several
    // nodes behind one address: an optimistic block hash from one can be unknown to the node that
    // receives the transaction, which refuses it as "Expired". Every node knows a final block.
    const [access, final] = await Promise.all([accessKey(), rpc<{ header: { hash: string } }>(rpcUrl, "block", { finality: "final" })]);
    const last = lastNonces.get(key.accountId) ?? 0n;
    const nonce = BigInt(access.nonce) >= last ? BigInt(access.nonce) + 1n : last + 1n;
    lastNonces.set(key.accountId, nonce);
    const tx = encodeTransaction(key, nonce, receiverId, base58.decode(final.header.hash), actions);
    const hash = sha256(tx);
    const signed = new Uint8Array(tx.length + 65);
    signed.set(tx);
    signed[tx.length] = 0; // ed25519
    signed.set(ed25519.sign(hash, key.seed), tx.length + 1);

    // Wait for every receipt; ask again if the RPC times out.
    let outcome: Outcome | null = null;
    try {
      outcome = await rpc<Outcome>(rpcUrl, "send_tx", { signed_tx_base64: base64.encode(signed), wait_until: "EXECUTED_OPTIMISTIC" });
    } catch (e) {
      // Refused before inclusion, so nothing happened: try once more with a fresh nonce and block.
      if (attempt === 0 && /"Expired"|InvalidNonce/.test(String(e))) {
        await sleep(1000);
        return send(receiverId, actions, 1);
      }
      // A timeout or a dropped connection may still have delivered it: look for it below rather than
      // fail, which could lead the caller to send it again.
      if (!/TIMEOUT|NETWORK/i.test(String(e))) throw e;
    }
    for (let i = 0; !outcome?.status && i < 90; i++) {
      await sleep(1000);
      try {
        outcome = await rpc<Outcome>(rpcUrl, "tx", { tx_hash: base58.encode(hash), sender_account_id: key.accountId, wait_until: "EXECUTED_OPTIMISTIC" });
      } catch (e) {
        if (!/TIMEOUT|NETWORK|UNKNOWN_TRANSACTION/i.test(String(e))) throw e;
      }
    }
    if (!outcome?.status) throw new Error("The transaction was sent but hasn't finished yet. Check the vault page in a moment.");
    if (outcome.status.Failure) throw new Error(JSON.stringify(outcome.status.Failure));
    const value = outcome.status.SuccessValue ? new TextDecoder().decode(base64.decode(outcome.status.SuccessValue)) : "";
    return { txHash: outcome.transaction.hash, returnValue: value ? JSON.parse(value) : null };
  }

  return {
    accountId: () => key.accountId,
    send: (receiverId, calls) => send(receiverId, calls.map((call) => ({ kind: "call", call }))),
    async sendMany(txs) {
      const out = [];
      for (const t of txs) out.push(await send(t.receiverId, t.calls.map((call) => ({ kind: "call" as const, call }))));
      return out;
    },
    transfer: (receiverId, yocto) => send(receiverId, [{ kind: "transfer", yocto }]),
    sendActions: send,
  };
}

/* ---------- sending a vault as a link ---------- */

/**
 * NEAR that goes into a link with the vault, for its holder's fees: enough to break the seal and
 * withdraw on every chain, or to pass it on (break_seal and a Bitcoin withdrawal take about 0.12).
 */
export const LINK_NEAR = (2n * NEAR) / 10n;

export interface SendTx {
  receiverId: string;
  actions: TxAction[];
}

/**
 * The sender's part, in order: fund the link's account, then hand it the vault, so the link never
 * holds the vault without NEAR for fees. Funding is left out once it has landed, so a retry after an
 * interruption only moves the vault.
 */
export function sendLinkTransactions(o: { tokenId: string; link: string; funded: boolean; funding?: bigint; contract: string }): SendTx[] {
  const handOver: SendTx = {
    receiverId: o.contract,
    actions: [{ kind: "call", call: { methodName: "nft_transfer", args: { receiver_id: o.link, token_id: o.tokenId }, gas: 30n * TGAS, deposit: 1n } }],
  };
  return o.funded ? [handOver] : [{ receiverId: o.link, actions: [{ kind: "transfer", yocto: o.funding ?? LINK_NEAR }] }, handOver];
}

/**
 * Moves a vault from `from` into the link, finishing whatever an interruption left: it checks who
 * holds the vault and whether the link is funded first. `send` signs and sends the transactions.
 * Resolves once the contract names the link as the holder.
 */
export async function moveVaultIntoLink(
  o: { rpcUrl: string; contract: string; tokenId: string; from: string; link: string; funding?: bigint },
  send: (txs: SendTx[]) => Promise<unknown>,
) {
  const holder = await holderOf(o.rpcUrl, o.contract, o.tokenId);
  if (holder === o.link) return;
  if (holder !== o.from) throw new Error(`The vault isn't held by ${o.from} any more.`);
  const funded = (await accountBalance(o.rpcUrl, o.link, "optimistic")) !== null;
  await send(sendLinkTransactions({ tokenId: o.tokenId, link: o.link, funded, funding: o.funding, contract: o.contract }));
  for (let i = 0; i < 15; i++) {
    if ((await holderOf(o.rpcUrl, o.contract, o.tokenId)) === o.link) return;
    await sleep(1000);
  }
  throw new Error("It was sent, but the vault isn't in the link yet. Check again in a moment.");
}
