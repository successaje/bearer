/**
 * The seal check: one call that says whether a Bearer vault is safe to accept as it stands, and why.
 *
 * It reads only public data: the Bearer contract's `vault` view and its access keys on NEAR, and,
 * unless asked not to, the balances at the vault's Bitcoin, Base and Solana addresses. It needs no
 * wallet and no key, sends nothing, and runs the same in browsers, Node and edge runtimes, so a
 * wallet, a market, a prize platform or an agent can check a vault before taking it.
 *
 * "pass" means three things, all read live: the vault is sealed; no withdrawal signature was ever
 * requested for it, on any chain; and the Bearer contract has no access keys, so nobody can change
 * the rule that makes the first two mean something. Together: nobody who held it before can hold a
 * signed withdrawal against its coins. It says nothing about what the coins are worth, or whether a
 * price is fair.
 */
import type { ChainTag, VaultView } from "./types";
import { NETWORKS, endpointsFor, networkOf, type Network, type TestnetEndpoints } from "./testnet/config";
import { NearRpc, getJson, jsonRpc } from "./testnet/rpc";

export type SealVerdict = "pass" | "caution" | "fail";

/** Who holds the vault now: a person's account, an implicit account (a Bearer link is one), or a contract holding it for a reason. */
export type HolderKind = "account" | "implicit" | "market" | "lend" | "schedule" | "switch" | "standing" | "intents";

export interface HoldingContract {
  kind: Exclude<HolderKind, "account" | "implicit">;
  /** Why it holds the vault, in plain words. */
  label: string;
}

/** The contracts on NEAR testnet that hold `bearer.testnet` vaults on someone's behalf. Each is locked. */
export const TESTNET_HOLDING_CONTRACTS: Readonly<Record<string, HoldingContract>> = {
  "bearer-market.testnet": { kind: "market", label: "the market contract, in escrow for a sale" },
  "bearer-lend.testnet": { kind: "lend", label: "the lending contract, pledged for a loan" },
  "bearer-schedule.testnet": { kind: "schedule", label: "the schedule contract, until its hand-over date" },
  "bearer-switch.testnet": { kind: "switch", label: "the switch contract, while its owner checks in" },
  "bearer-standing.testnet": { kind: "standing", label: "the standing-payments contract, paying a schedule" },
};

/**
 * The contracts on NEAR mainnet that hold `bearervault.near` vaults on someone's behalf. NEAR Intents'
 * Verifier holds a vault deposited for a trade; it has access keys, so the check says so.
 */
export const MAINNET_HOLDING_CONTRACTS: Readonly<Record<string, HoldingContract>> = {
  "intents.near": { kind: "intents", label: "NEAR Intents' Verifier, holding it in someone's Intents balance" },
};

/** The site whose vault pages show testnet vaults. It has no mainnet vault pages. */
export const SEAL_SITE = "https://bearervault.xyz";

export interface SealContents {
  chain: ChainTag;
  asset: string;
  network: string;
  address: string;
  /** Confirmed balance, as a decimal ("0.00684666"). */
  confirmed: string;
  /** Deposits seen but not yet confirmed, as a decimal; they can still fail. */
  pending: string;
  /** Confirmed balance in base units: sats, wei, lamports. */
  confirmedBase: string;
  source: string;
  explorerUrl: string;
  /** Set when this chain couldn't be read; the balances above are then "0". */
  error?: string;
}

export interface SealHolder {
  account: string;
  kind: HolderKind;
  /** Who that is, in plain words. */
  label: string;
  /** For a holding contract: whether it has no access keys. `null` when it's a person's account, or the read failed. */
  locked: boolean | null;
  /** When this holder got the vault (ISO 8601). */
  since: string | null;
}

export interface SealCheck {
  /** The shape's version, for anyone storing results. */
  version: 1;
  vault: string;
  contract: string;
  network: Network;
  /**
   * The chains this network's build supports, whose contents were read. On mainnet that's Base and
   * Solana: `addresses.btc` there is a testnet-format address, never a place to send Bitcoin.
   */
  chains: ChainTag[];
  verdict: SealVerdict;
  /** One plain sentence. */
  summary: string;
  /** Why it isn't a pass, most serious first; empty on a pass. */
  reasons: string[];
  /** `null` when the contract couldn't be read. */
  exists: boolean | null;
  sealed: boolean | null;
  /** Counted by the contract; 0 means no withdrawal was ever signed for this vault on any chain. */
  signaturesRequested: number | null;
  withdrawals: number | null;
  holder: SealHolder | null;
  holdersSoFar: number | null;
  /** Whether the Bearer contract has no access keys. `null` when the read failed. */
  contractLocked: boolean | null;
  addresses: Record<ChainTag, string> | null;
  /** `null` when contents weren't asked for, or the vault has no addresses yet. */
  contents: SealContents[] | null;
  checkedAt: string;
  /** Where every fact came from. */
  sources: { near: string; btc?: string; evm?: string; sol?: string };
  /** The vault's public page, where a person can see the same facts. */
  pageUrl: string | null;
}

export interface SealCheckOptions {
  /** `testnet` (the default) or `mainnet`: sets the contract, the endpoints and which chains are read. */
  network?: Network;
  /** The Bearer contract. Default: the network's, `bearer.testnet` or `bearervault.near`. */
  contractId?: string;
  endpoints?: Partial<TestnetEndpoints>;
  /** Also read the coins at the vault's three addresses (a few more public reads). Default true. */
  contents?: boolean;
  /** Contracts that hold vaults on someone's behalf. Default: Bearer's own on testnet, NEAR Intents on mainnet. */
  holdingContracts?: Readonly<Record<string, HoldingContract>>;
  /** The site whose `/v/<id>` page shows the vault. Default: Bearer's, for `bearer.testnet`; none on mainnet. */
  siteUrl?: string | null;
}

/** "46", "0046", "No. 0046" and 46 all mean vault 46. */
export function normalizeVaultId(id: string | number): string | null {
  const s = String(id).trim().replace(/^no\.?\s*/i, "");
  if (!/^\d{1,12}$/.test(s)) return null;
  return String(BigInt(s));
}

/** Base units to a decimal string: 684666 sats → "0.00684666". */
export function formatUnits(base: string | bigint, decimals: number): string {
  const v = BigInt(base);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const unit = 10n ** BigInt(decimals);
  const frac = (abs % unit).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${abs / unit}${frac ? `.${frac}` : ""}`;
}

const isImplicit = (account: string) => /^[0-9a-f]{64}$/.test(account);
const nsIso = (ns: string) => new Date(Number(BigInt(ns) / 1_000_000n)).toISOString();

async function isLocked(near: NearRpc, accountId: string): Promise<boolean | null> {
  try {
    const r = await near.query<{ keys: unknown[] }>({ request_type: "view_access_key_list", account_id: accountId });
    return r.keys.length === 0;
  } catch {
    return null;
  }
}

async function balances(chain: ChainTag, address: string, ep: TestnetEndpoints): Promise<{ confirmed: bigint; pending: bigint }> {
  if (chain === "btc") {
    type Stats = { funded_txo_sum: number; spent_txo_sum: number };
    const info = await getJson<{ chain_stats: Stats; mempool_stats: Stats }>(`${ep.esplora}/address/${address}`);
    if (!info) return { confirmed: 0n, pending: 0n };
    const pending = info.mempool_stats.funded_txo_sum - info.mempool_stats.spent_txo_sum;
    return { confirmed: BigInt(info.chain_stats.funded_txo_sum - info.chain_stats.spent_txo_sum), pending: BigInt(Math.max(0, pending)) };
  }
  if (chain === "evm") {
    const [latest, pending] = await Promise.all([
      jsonRpc<string>(ep.evm, "eth_getBalance", [address, "latest"]),
      jsonRpc<string>(ep.evm, "eth_getBalance", [address, "pending"]),
    ]);
    const c = BigInt(latest);
    return { confirmed: c, pending: BigInt(pending) > c ? BigInt(pending) - c : 0n };
  }
  const [finalized, processed] = await Promise.all([
    jsonRpc<{ value: number }>(ep.solana, "getBalance", [address, { commitment: "finalized" }]),
    jsonRpc<{ value: number }>(ep.solana, "getBalance", [address, { commitment: "processed" }]),
  ]);
  return { confirmed: BigInt(finalized.value), pending: BigInt(Math.max(0, processed.value - finalized.value)) };
}

async function readContents(addresses: Record<ChainTag, string>, ep: TestnetEndpoints): Promise<SealContents[]> {
  const net = networkOf(ep);
  const chains = net.chains;
  const read = await Promise.allSettled(chains.map((c) => balances(c, addresses[c], ep)));
  return chains.map((chain, i) => {
    const r = read[i];
    const meta = net.assets[chain];
    const ok = r.status === "fulfilled" ? r.value : { confirmed: 0n, pending: 0n };
    return {
      chain,
      asset: meta.asset,
      network: meta.network,
      address: addresses[chain],
      confirmed: formatUnits(ok.confirmed, meta.decimals),
      pending: formatUnits(ok.pending, meta.decimals),
      confirmedBase: ok.confirmed.toString(),
      source: net.sources[chain],
      explorerUrl: net.explorers.address[chain](addresses[chain]),
      ...(r.status === "rejected" ? { error: String((r.reason as Error)?.message ?? r.reason).slice(0, 200) } : {}),
    };
  });
}

/** A NEAR account id: named (`alice.testnet`) or implicit (64 hex characters). */
export function isAccountId(s: string): boolean {
  return s.length >= 2 && s.length <= 64 && /^(([a-z\d]+[-_])*[a-z\d]+\.)*([a-z\d]+[-_])*[a-z\d]+$/.test(s);
}

/** The vaults an account holds now, newest first: at most `limit` (default 50) of them. */
export async function vaultsHeldBy(
  account: string,
  opts: Pick<SealCheckOptions, "network" | "contractId" | "endpoints"> & { limit?: number } = {},
): Promise<string[]> {
  if (!isAccountId(account)) throw new Error(`"${account.slice(0, 64)}" isn't a NEAR account id.`);
  const network = opts.network ?? "testnet";
  const near = new NearRpc(endpointsFor(network, opts.endpoints).near);
  const tokens = await near.view<{ token_id: string }[]>(opts.contractId ?? NETWORKS[network].contractId, "nft_tokens_for_owner", {
    account_id: account,
    from_index: "0",
    limit: Math.min(Math.max(1, opts.limit ?? 50), 100),
  });
  return tokens.map((t) => t.token_id).sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : BigInt(b) < BigInt(a) ? -1 : 0));
}

/**
 * Check a vault before accepting it. Never throws for a vault that doesn't exist or a chain that
 * doesn't answer: those come back as reasons, so the caller always gets a verdict.
 *
 * ```ts
 * const check = await checkSeal(46);
 * if (check.verdict !== "pass") throw new Error(check.reasons.join(" "));
 * ```
 */
export async function checkSeal(vaultId: string | number, opts: SealCheckOptions = {}): Promise<SealCheck> {
  const network = opts.network ?? "testnet";
  const contract = opts.contractId ?? NETWORKS[network].contractId;
  const ep = endpointsFor(network, opts.endpoints);
  const near = new NearRpc(ep.near);
  const holding =
    opts.holdingContracts ??
    (contract === NETWORKS.testnet.contractId ? TESTNET_HOLDING_CONTRACTS : contract === NETWORKS.mainnet.contractId ? MAINNET_HOLDING_CONTRACTS : {});
  const site = opts.siteUrl === undefined ? (contract === "bearer.testnet" ? SEAL_SITE : null) : opts.siteUrl;
  const id = normalizeVaultId(vaultId);
  const base = {
    version: 1 as const,
    vault: id ?? String(vaultId).slice(0, 40),
    contract,
    network,
    chains: [...networkOf(ep).chains],
    checkedAt: new Date().toISOString(),
    sources: { near: ep.near },
  };
  const empty = {
    sealed: null,
    signaturesRequested: null,
    withdrawals: null,
    holder: null,
    holdersSoFar: null,
    addresses: null,
    contents: null,
    pageUrl: null,
  };

  if (!id) {
    const reason = `"${String(vaultId).slice(0, 40)}" isn't a vault number.`;
    return { ...base, ...empty, exists: false, contractLocked: null, verdict: "fail", summary: reason, reasons: [reason] };
  }

  let vault: VaultView | null;
  const contractLocked = isLocked(near, contract);
  try {
    vault = await near.view<VaultView | null>(contract, "vault", { token_id: id }, "final");
  } catch (e) {
    const reason = `Couldn't read vault No. ${id.padStart(4, "0")} from ${contract}: ${(e as Error).message.slice(0, 160)}`;
    return { ...base, ...empty, exists: null, contractLocked: await contractLocked, verdict: "caution", summary: reason, reasons: [reason] };
  }
  const no = `No. ${id.padStart(4, "0")}`;
  if (!vault) {
    const reason = `There is no vault ${no} on ${contract}.`;
    return { ...base, ...empty, exists: false, contractLocked: await contractLocked, verdict: "fail", summary: reason, reasons: [reason] };
  }

  const owner = vault.owner_id;
  const held = holding[owner];
  const addresses = vault.btc_address && vault.evm_address && vault.sol_address ? { btc: vault.btc_address, evm: vault.evm_address, sol: vault.sol_address } : null;
  const [locked, holderLocked, contents] = await Promise.all([
    contractLocked,
    held ? isLocked(near, owner) : Promise.resolve(null),
    opts.contents !== false && addresses ? readContents(addresses, ep) : Promise.resolve(null),
  ]);

  const sealed = vault.state.kind === "sealed";
  const last = vault.custody.at(-1);
  const holder: SealHolder = {
    account: owner,
    kind: held?.kind ?? (isImplicit(owner) ? "implicit" : "account"),
    label: held?.label ?? (isImplicit(owner) ? "an implicit account, such as a Bearer link" : "a NEAR account"),
    locked: held ? holderLocked : null,
    since: last && last.account_id === owner ? nsIso(last.since_ns) : null,
  };

  const fail: string[] = [];
  const caution: string[] = [];
  if (!sealed) fail.push(`It's opened: its holder can withdraw the coins, and an opened vault can never change hands, so it can't be accepted.`);
  if (vault.signatures_requested > 0)
    fail.push(`${vault.signatures_requested} withdrawal signature${vault.signatures_requested === 1 ? " was" : "s were"} requested for it.`);
  if (locked === false) fail.push(`The contract ${contract} has access keys, so its rules could be changed.`);
  if (locked === null) caution.push(`Couldn't read whether ${contract} is locked.`);
  if (sealed && !addresses) caution.push(`Its Bitcoin, Base and Solana addresses haven't been derived yet, so it can't hold anything yet.`);
  if (held && holderLocked === false) caution.push(`It's held by ${owner}, which has access keys.`);
  if (held && holderLocked === null) caution.push(`Couldn't read whether ${owner}, which holds it, is locked.`);
  if (sealed && contents) {
    for (const c of contents) if (c.error) caution.push(`Couldn't read its ${c.asset} balance on ${c.network}.`);
    for (const c of contents) if (!c.error && c.pending !== "0") caution.push(`${c.pending} ${c.asset} is still pending on ${c.network} and could fail.`);
    if (contents.every((c) => !c.error && c.confirmedBase === "0")) caution.push(`It's empty: nothing is confirmed at its addresses.`);
  }

  const reasons = [...fail, ...caution];
  const verdict: SealVerdict = fail.length ? "fail" : caution.length ? "caution" : "pass";
  const summary =
    verdict === "pass"
      ? `Vault ${no} is sealed, no withdrawal signature was ever requested for it, and ${contract} is locked: nobody who held it before can take anything out.`
      : verdict === "caution"
        ? `Vault ${no} is sealed with 0 signatures, but look first: ${caution[0]}`
        : fail[0];

  return {
    ...base,
    exists: true,
    verdict,
    summary,
    reasons,
    sealed,
    signaturesRequested: vault.signatures_requested,
    withdrawals: vault.withdrawal_count,
    holder,
    holdersSoFar: new Set(vault.custody.map((c) => c.account_id)).size,
    contractLocked: locked,
    addresses,
    contents,
    sources: contents
      ? { near: ep.near, ...(networkOf(ep).chains.includes("btc") ? { btc: ep.esplora } : {}), evm: ep.evm, sol: ep.solana }
      : { near: ep.near },
    pageUrl: site ? `${site}/v/${id}` : null,
  };
}
