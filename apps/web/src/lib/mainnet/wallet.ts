"use client";

/**
 * The wallet for the /mainnet pages, kept apart from the testnet one (lib/vault/wallet-bridge.ts):
 * its own near-connect instance on mainnet, which remembers its own choice of wallet, so signing in
 * on one network never signs anyone in on the other. near-connect lets one wallet's session serve
 * both networks, so an account is used here only once mainnet itself says it exists.
 *
 * It does two things: signs NEP-413 messages (an offer, a buyer's half, a cancel) and sends the
 * batches `@bearervault/sdk/offers` plans. Nothing else on the site can reach it.
 */
import type { NearConnector } from "@hot-labs/near-connect";
import { NETWORKS } from "@bearervault/sdk";
import type { SaleTx, ToSign } from "@bearervault/sdk/offers";
import { useEffect, useSyncExternalStore } from "react";

const RPC = NETWORKS.mainnet.endpoints.near;
const PREFIX = "bearer:mainnet:";

/** near-connect's remembered wallet, under keys of its own so the testnet connector never reads them. */
const storage = {
  async get(key: string) {
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  },
  async set(key: string, value: string) {
    try {
      localStorage.setItem(PREFIX + key, value);
    } catch {}
  },
  async remove(key: string) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {}
  },
};

export interface MainnetWalletState {
  /** False until the remembered session has been read. */
  ready: boolean;
  accountId: string | null;
  /** Why the wallet's account can't be used here, such as a testnet account. */
  problem: string | null;
}

let state: MainnetWalletState = { ready: false, accountId: null, problem: null };
const listeners = new Set<() => void>();
const update = (p: Partial<MainnetWalletState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};

/** Why an account can't sign here: a testnet account, or one mainnet doesn't know. Null if it can. */
export async function mainnetAccountProblem(accountId: string): Promise<string | null> {
  if (accountId.endsWith(".testnet"))
    return `${accountId} is a testnet account. Pick a mainnet account in your wallet.`;
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "account",
        method: "query",
        params: { request_type: "view_account", finality: "final", account_id: accountId },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.json();
    const err = JSON.stringify(body.error ?? body.result?.error ?? "");
    if (/UNKNOWN_ACCOUNT|does not exist/i.test(err))
      return `${accountId} doesn't exist on NEAR mainnet. Pick a mainnet account in your wallet.`;
    return null;
  } catch {
    // Can't tell right now; anything sent is still checked by mainnet itself.
    return null;
  }
}

async function accept(accountId: string | null) {
  if (!accountId) return update({ ready: true, accountId: null, problem: null });
  const problem = await mainnetAccountProblem(accountId);
  update({ ready: true, accountId: problem ? null : accountId, problem });
}

let connector: Promise<NearConnector> | null = null;

/** One mainnet near-connect instance, created on first use in the browser. */
export function getMainnetConnector() {
  connector ??= import("@hot-labs/near-connect").then(({ NearConnector }) => {
    const c = new NearConnector({
      network: "mainnet",
      providers: { mainnet: [RPC] },
      // Only wallets that can sign a NEP-413 message and send a batch: every flow needs both. Not
      // `mainnet: true` as well: most wallets' manifests (HOT, Intear, MyNearWallet) never declare it,
      // since mainnet is their default, and asking for it hides them.
      features: { signMessage: true, signAndSendTransactions: true },
      autoConnect: true,
      storage,
    });
    c.on("wallet:signIn", (e) => void accept(e.accounts[0]?.accountId ?? null));
    c.on("wallet:signOut", () => update({ accountId: null, problem: null }));
    c.getConnectedWallet()
      .then(({ accounts }) => accept(accounts[0]?.accountId ?? null))
      .catch(() => update({ ready: true }));
    return c;
  });
  return connector;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const serverState: MainnetWalletState = { ready: false, accountId: null, problem: null };

/** The mainnet wallet's account, for the /mainnet pages. */
export function useMainnetWallet(): MainnetWalletState {
  useEffect(() => void getMainnetConnector(), []);
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

export async function connectMainnet() {
  update({ problem: null });
  await (await getMainnetConnector()).connect();
}

export async function disconnectMainnet() {
  const c = await getMainnetConnector();
  await c.disconnect().catch(() => undefined);
  update({ accountId: null, problem: null });
}

/**
 * The wallet signs a NEP-413 message (never a transaction). Refuses an answer signed by another
 * account than the one this page shows, since the offer or half would name the wrong signer.
 */
export async function signWithMainnetWallet(
  t: ToSign,
  accountId: string,
): Promise<{ publicKey: string; signature: string }> {
  const wallet = await (await getMainnetConnector()).wallet();
  const signed = await wallet.signMessage({
    message: t.message,
    recipient: t.recipient,
    nonce: t.nonce,
    network: "mainnet",
    signerId: accountId,
  });
  if (signed.accountId && signed.accountId !== accountId) {
    throw new Error(`Your wallet signed as ${signed.accountId}, not ${accountId}. Nothing was sent.`);
  }
  return { publicKey: signed.publicKey, signature: signed.signature };
}

type Outcome = { transaction?: { hash: string }; status?: { Failure?: unknown } };

/**
 * One wallet approval for a planned batch, sent in order. Throws on the first transaction that
 * failed, saying which; earlier ones in the batch did land.
 */
export async function sendWithMainnetWallet(txs: SaleTx[], accountId: string): Promise<string[]> {
  if (!txs.length) return [];
  const wallet = await (await getMainnetConnector()).wallet();
  const outcomes = (await wallet.signAndSendTransactions({
    network: "mainnet",
    signerId: accountId,
    transactions: txs.map((t) => ({
      receiverId: t.receiverId,
      actions: t.calls.map((c) => ({
        type: "FunctionCall" as const,
        params: {
          methodName: c.methodName,
          args: c.args as Record<string, unknown>,
          gas: c.gas.toString(),
          deposit: c.deposit.toString(),
        },
      })),
    })),
  })) as unknown as Outcome[];
  const hashes: string[] = [];
  (outcomes ?? []).forEach((o, i) => {
    if (o?.status?.Failure)
      throw new Error(`"${txs[i].purpose}" failed on mainnet: ${JSON.stringify(o.status.Failure).slice(0, 200)}`);
    if (o?.transaction?.hash) hashes.push(o.transaction.hash);
  });
  return hashes;
}
