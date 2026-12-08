/**
 * Reseal: an opened vault's coins moved into a new sealed vault, through the locked contract as it
 * is. The opened vault stays opened: nothing here can make it sealed again, and nothing tries. Each
 * chain's coins leave in one withdrawal the contract builds and NEAR's MPC network signs, to the
 * new vault's own address on that chain; all of them go in one NEAR transaction, so either every
 * withdrawal is requested or none is.
 *
 * What the new seal proves: no withdrawal was ever signed for the new vault. What it doesn't: that
 * the coins have no past. Anyone can follow them from the old vault's addresses to the new ones.
 */
import type { BtcWithdrawParams, ChainTag, ContractConfig, EvmWithdrawParams, SolWithdrawParams, VaultView } from "../types";
import { BTC_DUST, SOL_FEE_LAMPORTS, btcVsize, networkOf, type TestnetEndpoints } from "./config";
import { btcFeeRate, evmFees, evmL1FeeUpperBound } from "./observe";
import { getJson, jsonRpc } from "./rpc";

export type LegStatus = "moves" | "empty" | "too_small";

/** One chain's part of a reseal: what moves, what it costs, or why it can't. Amounts in base units. */
export interface ResealLeg {
  chain: ChainTag;
  from: string;
  to: string;
  /** What the old vault holds there, confirmed. */
  balance: string;
  amount: string;
  fee: string;
  status: LegStatus;
  /** Plain words for anything the person should know before confirming. */
  note: string | null;
  /** The contract's parameters, minus what must be fresh at signing (a Solana blockhash, a Base nonce). */
  plan: BtcWithdrawParams | Omit<EvmWithdrawParams, "nonce"> | Omit<SolWithdrawParams, "recent_blockhash"> | null;
}

export interface Utxo {
  txid: string;
  vout: number;
  value: number;
  confirmed: boolean;
}

/* ---------- each chain's sweep: pure, so the edges are tested ---------- */

/**
 * Bitcoin: the confirmed coins, largest first, up to the contract's limit per withdrawal, all to the
 * new address with no change. The fee is `withdraw_btc`'s own estimate: the fee rate times the size
 * `btcParams` uses for this many inputs.
 */
export function btcSweep(utxos: Utxo[], feeRate: number, maxInputs: number) {
  const confirmed = utxos.filter((u) => u.confirmed).sort((a, b) => b.value - a.value);
  const pending = utxos.filter((u) => !u.confirmed).reduce((s, u) => s + BigInt(u.value), 0n);
  const inputs = confirmed.slice(0, maxInputs);
  const total = inputs.reduce((s, u) => s + BigInt(u.value), 0n);
  const fee = BigInt(feeRate * btcVsize(inputs.length));
  const amount = total - fee;
  const left = confirmed.length - inputs.length;
  const notes: string[] = [];
  if (left) notes.push(`${left} smaller coin${left === 1 ? "" : "s"} stay${left === 1 ? "s" : ""}: one withdrawal spends at most ${maxInputs}. Reseal again to move ${left === 1 ? "it" : "them"}.`);
  if (pending) notes.push(`${pending} sats still unconfirmed stay until they confirm.`);
  if (!inputs.length) return { inputs, total, fee: 0n, amount: 0n, status: "empty" as LegStatus, note: notes.join(" ") || null };
  if (amount < BigInt(BTC_DUST))
    return {
      inputs,
      total,
      fee,
      amount: 0n,
      status: "too_small" as LegStatus,
      note: `${total} sats can't pay the ${fee}-sat network fee and still send Bitcoin's ${BTC_DUST}-sat minimum. They stay.`,
    };
  return { inputs, total, fee, amount, status: "moves" as LegStatus, note: notes.join(" ") || null };
}

/**
 * Base: everything but the most the transfer can cost: its gas at the signed max fee, plus Base's L1
 * data fee (an upper bound from the chain's own oracle). What isn't used comes back to the old address.
 */
export function evmSweep(balance: bigint, maxFeePerGas: bigint, l1FeeUpperBound = 0n) {
  const fee = 21_000n * maxFeePerGas + l1FeeUpperBound;
  if (balance === 0n) return { fee: 0n, amount: 0n, status: "empty" as LegStatus, note: null };
  if (balance <= fee) return { fee, amount: 0n, status: "too_small" as LegStatus, note: "The balance doesn't cover Base's network fee. It stays." };
  return {
    fee,
    amount: balance - fee,
    status: "moves" as LegStatus,
    note: "The fee shown is the most it can cost, Base's L1 data fee included; what isn't used stays at the old vault's address.",
  };
}

/**
 * Solana: everything but the fee, so the old address is left at zero, which Solana allows. An empty
 * new address must receive at least the rent-exempt minimum, or Solana refuses the transfer.
 */
export function solSweep(balance: bigint, targetBalance: bigint, rentExemptMin: bigint) {
  const fee = SOL_FEE_LAMPORTS;
  if (balance === 0n) return { fee: 0n, amount: 0n, status: "empty" as LegStatus, note: null };
  const amount = balance - fee;
  if (amount <= 0n) return { fee, amount: 0n, status: "too_small" as LegStatus, note: "The balance doesn't cover Solana's network fee. It stays." };
  if (targetBalance === 0n && amount < rentExemptMin)
    return {
      fee,
      amount: 0n,
      status: "too_small" as LegStatus,
      note: `Solana needs at least ${rentExemptMin} lamports to open the new vault's address, and only ${amount} would arrive. It stays.`,
    };
  return { fee, amount, status: "moves" as LegStatus, note: null };
}

/**
 * Why `target` can't take a reseal from vault `fromId` for `holder`, or null if it can: the holder
 * holds it, it's sealed, no withdrawal was ever signed for it, and its addresses exist. Anything
 * else would move coins into something that isn't a clean seal.
 */
export function targetProblem(target: VaultView | null, holder: string, fromId: string): string | null {
  if (!target) return "There's no such vault.";
  if (target.token_id === fromId) return "That's the vault the coins are leaving.";
  if (target.owner_id !== holder) return "You don't hold it.";
  if (target.state.kind !== "sealed") return "It's opened, so it isn't a new seal.";
  if (target.signatures_requested !== 0) return "A withdrawal was signed for it.";
  if (!target.btc_address || !target.evm_address || !target.sol_address) return "Its addresses aren't derived yet. Try again in a moment.";
  return null;
}

/* ---------- planning against the chains ---------- */

const addr = (v: VaultView, chain: ChainTag) => (chain === "btc" ? v.btc_address : chain === "evm" ? v.evm_address : v.sol_address) as string;

/** Reads each chain once and plans every leg. Throws only if a chain can't be read at all. */
export async function planReseal(from: VaultView, to: VaultView, maxInputs: number, ep: TestnetEndpoints): Promise<ResealLeg[]> {
  // Bitcoin only where this network's build supports it (not mainnet): no leg, and nothing read.
  const btcOn = networkOf(ep).chains.includes("btc");
  const [utxos, rate, ethBalance, fees, l1Fee, solFrom, solTo, rentMin] = await Promise.all([
    btcOn ? getJson<{ txid: string; vout: number; value: number; status: { confirmed: boolean } }[]>(`${ep.esplora}/address/${addr(from, "btc")}/utxo`) : Promise.resolve([]),
    btcOn ? btcFeeRate(ep.esplora) : Promise.resolve(0),
    jsonRpc<string>(ep.evm, "eth_getBalance", [addr(from, "evm"), "latest"]),
    evmFees(ep),
    evmL1FeeUpperBound(ep),
    jsonRpc<{ value: number }>(ep.solana, "getBalance", [addr(from, "sol"), { commitment: "finalized" }]),
    jsonRpc<{ value: number }>(ep.solana, "getBalance", [addr(to, "sol"), { commitment: "finalized" }]),
    jsonRpc<number>(ep.solana, "getMinimumBalanceForRentExemption", [0]),
  ]);

  const b = btcSweep((utxos ?? []).map((u) => ({ txid: u.txid, vout: u.vout, value: u.value, confirmed: u.status.confirmed })), rate, maxInputs);
  const e = evmSweep(BigInt(ethBalance), fees.maxFee, l1Fee);
  const s = solSweep(BigInt(solFrom.value), BigInt(solTo.value), BigInt(rentMin));
  const leg = (chain: ChainTag, balance: bigint, x: { fee: bigint; amount: bigint; status: LegStatus; note: string | null }, plan: ResealLeg["plan"]): ResealLeg => ({
    chain,
    from: addr(from, chain),
    to: addr(to, chain),
    balance: balance.toString(),
    amount: x.amount.toString(),
    fee: x.fee.toString(),
    status: x.status,
    note: x.note,
    plan: x.status === "moves" ? plan : null,
  });
  const legs = [
    leg("btc", b.total, b, {
      inputs: b.inputs.map((u) => ({ txid: u.txid, vout: u.vout, value_sat: String(u.value) })),
      to_address: addr(to, "btc"),
      amount_sat: b.amount.toString(),
      fee_sat: b.fee.toString(),
    }),
    leg("evm", BigInt(ethBalance), e, {
      chain_id: String(networkOf(ep).evmChainId),
      to: addr(to, "evm"),
      amount_wei: e.amount.toString(),
      gas_limit: "21000",
      max_fee_per_gas: fees.maxFee.toString(),
      max_priority_fee_per_gas: fees.priority.toString(),
    }),
    leg("sol", BigInt(solFrom.value), s, { to: addr(to, "sol"), lamports: s.amount.toString() }),
  ];
  return btcOn ? legs : legs.filter((l) => l.chain !== "btc");
}

export interface ResealCall {
  methodName: "withdraw_btc" | "withdraw_evm" | "withdraw_sol";
  args: { token_id: string; params: BtcWithdrawParams | EvmWithdrawParams | SolWithdrawParams };
  gas: bigint;
  deposit: bigint;
}

const TGAS = 10n ** 12n;

/**
 * The withdrawals for every leg that moves, as calls for one NEAR transaction, with what must be
 * fresh read now: the Base nonce, and a Solana blockhash (good for about a minute, so sign promptly).
 * The gas fits one transaction: at most 4 Bitcoin inputs (120 Tgas), Base 60, Solana 50.
 */
export async function resealCalls(from: VaultView, legs: ResealLeg[], config: ContractConfig, ep: TestnetEndpoints): Promise<ResealCall[]> {
  const each = BigInt(config.withdraw_deposit) + BigInt(config.mpc_sign_deposit);
  const moving = legs.filter((l) => l.status === "moves" && l.plan);
  const [nonce, blockhash] = await Promise.all([
    moving.some((l) => l.chain === "evm") ? jsonRpc<string>(ep.evm, "eth_getTransactionCount", [addr(from, "evm"), "pending"]) : Promise.resolve("0x0"),
    moving.some((l) => l.chain === "sol")
      ? jsonRpc<{ value: { blockhash: string } }>(ep.solana, "getLatestBlockhash", [{ commitment: "finalized" }]).then((r) => r.value.blockhash)
      : Promise.resolve(""),
  ]);
  return moving.map((l): ResealCall => {
    if (l.chain === "btc") {
      const params = l.plan as BtcWithdrawParams;
      const n = BigInt(params.inputs.length);
      return { methodName: "withdraw_btc", args: { token_id: from.token_id, params }, gas: (15n * n + 60n) * TGAS, deposit: each * n };
    }
    if (l.chain === "evm") {
      const params = { ...(l.plan as Omit<EvmWithdrawParams, "nonce">), nonce: String(BigInt(nonce)) } as EvmWithdrawParams;
      return { methodName: "withdraw_evm", args: { token_id: from.token_id, params }, gas: 60n * TGAS, deposit: each };
    }
    const params = { ...(l.plan as Omit<SolWithdrawParams, "recent_blockhash">), recent_blockhash: blockhash } as SolWithdrawParams;
    return { methodName: "withdraw_sol", args: { token_id: from.token_id, params }, gas: 50n * TGAS, deposit: each };
  });
}
