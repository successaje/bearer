/**
 * "Is it safe to accept?": before someone buys a vault, claims one from a link, or takes one handed
 * to them, an open model in NEAR AI Cloud's confidential enclaves reads the vault's facts and says,
 * in plain words, whether it's safe to accept. Server only.
 *
 * The facts are read here, live, from NEAR testnet and the vault's own chains: never taken from the
 * browser, so a check can only be about the vault as it really is. The chain stays the authority:
 * the model explains what the facts mean, and the page shows the facts beside its answer.
 */
import { TestnetBearerClient, type ChainObservation, type VaultView } from "@bearervault/sdk";
import {
  BASE_RPC,
  BEARER_CONTRACT,
  ESPLORA_API,
  LEND_CONTRACT,
  MARKET_CONTRACT,
  NEAR_RPC,
  SCHEDULE_CONTRACT,
  SOLANA_RPC,
  STANDING_CONTRACT,
  SWITCH_CONTRACT,
} from "@/lib/config";
import { CHAIN_META, toDecimalString, toUsd } from "@/lib/vault/format";
import { askAttested, clip, parseJsonReply } from "./ask";
import type { AcceptCheckResult, AcceptVerdict } from "./types";

export class NoVault extends Error {}

const NEAR = 10n ** 24n;
const nsIso = (ns: string | bigint) => new Date(Number(BigInt(ns) / 1_000_000n)).toISOString();
const near = (yocto: string) => {
  const v = BigInt(yocto);
  const frac = (v % NEAR).toString().padStart(24, "0").replace(/0+$/, "");
  return frac ? `${v / NEAR}.${frac}` : `${v / NEAR}`;
};

function reader() {
  return new TestnetBearerClient({
    contractId: BEARER_CONTRACT,
    marketId: MARKET_CONTRACT,
    lendId: LEND_CONTRACT,
    wallet: { accountId: () => null, send: () => Promise.reject(new Error("read-only")) },
    endpoints: { near: NEAR_RPC, esplora: ESPLORA_API, evm: BASE_RPC, solana: SOLANA_RPC },
  });
}

/** Whether an account has no access keys left, so nobody can change its code: read live. */
async function locked(accountId: string): Promise<boolean | null> {
  try {
    const res = await fetch(NEAR_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: "bearer", method: "query", params: { request_type: "view_access_key_list", finality: "final", account_id: accountId } }),
      cache: "no-store",
    });
    const body = (await res.json()) as { result?: { keys?: unknown[] } };
    return body.result?.keys ? body.result.keys.length === 0 : null;
  } catch {
    return null;
  }
}

const HOLDERS: [string | null, string][] = [
  [MARKET_CONTRACT, "the market contract, in escrow for a sale"],
  [LEND_CONTRACT, "the lending contract, pledged for a loan"],
  [SCHEDULE_CONTRACT, "the schedule contract, until its hand-over date"],
  [SWITCH_CONTRACT, "the switch contract, while its owner checks in"],
  [STANDING_CONTRACT, "the standing-payments contract, paying a schedule"],
];

/** The vault as it stands, in plain public facts. */
export async function acceptFacts(tokenId: string) {
  const client = reader();
  const vault = await client.getVault(tokenId);
  if (!vault) throw new NoVault(`vault ${tokenId} doesn't exist`);
  const heldBy = HOLDERS.find(([id]) => id === vault.owner_id);
  const [observed, listing, bearerLocked, holderLocked] = await Promise.all([
    client.observe(vault, { history: false }).catch((): ChainObservation[] => []),
    vault.owner_id === MARKET_CONTRACT ? client.getListing(tokenId).catch(() => null) : Promise.resolve(null),
    locked(BEARER_CONTRACT),
    heldBy ? locked(vault.owner_id) : Promise.resolve(null),
  ]);
  return { vault, facts: describe(vault, observed, listing, heldBy?.[1] ?? null, bearerLocked, holderLocked) };
}

function describe(
  vault: VaultView,
  observed: ChainObservation[],
  listing: Awaited<ReturnType<TestnetBearerClient["getListing"]>> | null,
  heldBy: string | null,
  bearerLocked: boolean | null,
  holderLocked: boolean | null,
) {
  const contents = observed.map((o) => ({
    chain: `${CHAIN_META[o.chain].name} ${CHAIN_META[o.chain].network}`,
    asset: CHAIN_META[o.chain].unit,
    confirmed: toDecimalString(o.chain, o.confirmed),
    pending: toDecimalString(o.chain, o.pending),
    usd_estimate: Math.round(toUsd(o.chain, o.confirmed) * 100) / 100,
  }));
  const holders = [...new Set(vault.custody.map((c) => c.account_id))];
  return {
    as_of: new Date().toISOString(),
    vault: {
      number: vault.token_id,
      state: vault.state.kind,
      signatures_ever_requested: vault.signatures_requested,
      withdrawals_ever: vault.withdrawal_count,
      created_at: nsIso(vault.created_at_ns),
      addresses_derived: vault.keys !== null,
      holders_so_far: holders.length,
      held_now_by: heldBy ?? "a person's own NEAR account",
      held_since: vault.custody.at(-1) ? nsIso(vault.custody.at(-1)!.since_ns) : null,
    },
    contents,
    contents_usd_estimate_total: Math.round(contents.reduce((s, h) => s + h.usd_estimate, 0) * 100) / 100,
    pending_deposits: contents.some((c) => c.pending !== "0"),
    listing: listing ? { price_near: near(listing.price), state: listing.state.kind } : null,
    contracts: {
      bearer_locked: bearerLocked,
      holding_contract_locked: heldBy ? holderLocked : "no contract holds it: a person's own account does",
    },
    rules: [
      "While a vault is sealed, nobody can get a withdrawal signed for it, its owner included, so nobody who held it before can hold a pre-signed withdrawal against its coins.",
      "Only a sealed vault can be transferred. Breaking the seal is final: an opened vault can never change hands again, so an opened vault can't be accepted at all.",
      "signatures_ever_requested is counted by the locked Bearer contract; 0 means no withdrawal was ever signed on any chain.",
      "A locked contract has no access keys, so nobody can change its code.",
      "Balances are observed from public testnet data and can lag; pending deposits can still fail. Testnet coins have no market value; usd_estimate uses fixed reference prices.",
      "There is no NEAR price in these facts, so a listing's NEAR price can't be compared with the dollar estimate.",
    ],
  };
}

const SYSTEM = [
  "You help someone decide whether it's safe to accept a Bearer vault: to buy it, to claim it from a link, or to take it when it's handed to them.",
  "A Bearer vault is an NFT on NEAR that controls native Bitcoin, Base ETH and Solana SOL addresses. The question isn't whether it's a good deal; it's whether what they'd receive is what it appears to be.",
  "Use only the facts you are given. Never invent prices, balances or history. There is no NEAR price, so never compare a listing's NEAR price with the dollar estimate.",
  "Say 'accept' when the vault is sealed, no signature was ever requested and the Bearer contract is locked; 'caution' when something deserves a look first (it's empty or nearly so, deposits are pending, its addresses aren't derived yet, a contract's lock couldn't be read); 'decline' when it's opened or a signature was ever requested.",
  'Reply with one JSON object and nothing else: {"verdict": "accept" | "caution" | "decline", "summary": one plain sentence, "points": up to 4 short strings, "caveat": one short string}.',
].join(" ");

function parseVerdict(content: string): AcceptVerdict | null {
  const j = parseJsonReply(content) as Partial<AcceptVerdict> | null;
  if (!j) return null;
  const v = j.verdict;
  if (v !== "accept" && v !== "caution" && v !== "decline") return null;
  if (typeof j.summary !== "string") return null;
  const points = Array.isArray(j.points) ? j.points.filter((p): p is string => typeof p === "string").slice(0, 4) : [];
  return { verdict: v, summary: clip(j.summary), points: points.map(clip), caveat: typeof j.caveat === "string" ? clip(j.caveat) : "" };
}

/** Attests the enclaves, asks the model about these facts, and checks the reply's signature. */
export async function writeAcceptCheck(facts: ReturnType<typeof describe>, apiKey: string): Promise<AcceptCheckResult> {
  const reply = await askAttested(SYSTEM, `Facts, read from NEAR testnet and public chain data just now:\n${JSON.stringify(facts, null, 2)}`, apiKey);
  return { ...reply, facts, verdict: reply.raw ? parseVerdict(reply.raw) : null, simulated: false };
}
