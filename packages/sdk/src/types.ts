import type { ResealLeg } from "./testnet/reseal";

/**
 * Shared Bearer v3 types. They mirror the contract's JSON views exactly
 * (contracts/bearer/src/{lib,vault,evm,withdraw_evm}.rs); change both together.
 * Big integers and nanosecond timestamps are decimal strings, as the contract sends them.
 */

export type ChainTag = "btc" | "evm" | "sol";
export const CHAIN_TAGS: readonly ChainTag[] = ["btc", "evm", "sol"];

export type Finish = "obsidian" | "champagne" | "graphite" | "ivory" | "midnight" | "sage";

/** `sealed` → `opened` once, never back (invariant I1). */
export type VaultState = { kind: "sealed" } | { kind: "opened"; at_ns: string; by: string };

export interface DerivedKeys {
  /** `secp256k1:…` */
  btc: string;
  /** `secp256k1:…` */
  evm: string;
  /** `ed25519:…` */
  sol: string;
}

export interface Custody {
  account_id: string;
  since_ns: string;
}

/** `vault(token_id)` view. */
export interface VaultView {
  token_id: string;
  owner_id: string;
  state: VaultState;
  /** Always 0 while sealed (invariant I4). */
  signatures_requested: number;
  withdrawal_count: number;
  /** `null` until the signer's derived keys arrive (a block or two after creation). */
  keys: DerivedKeys | null;
  /** `tb1q…` P2WPKH address from `keys.btc`; `null` until keys arrive. */
  btc_address: string | null;
  evm_address: string | null;
  /** Base58 Solana address (the Ed25519 key itself); `null` until keys arrive. */
  sol_address: string | null;
  paths: Record<ChainTag, string>;
  /** Last 16 holders, oldest first. */
  custody: Custody[];
  created_at_ns: string;
  name: string | null;
  finish: Finish;
}

export interface EvmWithdrawParams {
  chain_id: string;
  nonce: string;
  to: string;
  amount_wei: string;
  gas_limit: string;
  max_fee_per_gas: string;
  max_priority_fee_per_gas: string;
}

/** Brief 4.6. Mirrors `withdraw_btc` (contracts/bearer/src/bitcoin.rs). Change goes back to the vault. */
export interface BtcWithdrawParams {
  inputs: { txid: string; vout: number; value_sat: string }[];
  to_address: string;
  amount_sat: string;
  fee_sat: string;
}

/** Brief 4.6. Mirrors `withdraw_sol` (contracts/bearer/src/solana.rs): one SystemProgram transfer, the vault pays the fee. */
export interface SolWithdrawParams {
  recent_blockhash: string;
  to: string;
  lamports: string;
}

/** Internally tagged by `chain`. Mirrors the contract's `WithdrawalParams` for all three chains. */
export type WithdrawalParams =
  | ({ chain: "evm" } & EvmWithdrawParams)
  | ({ chain: "btc" } & BtcWithdrawParams)
  | ({ chain: "sol" } & SolWithdrawParams);

export type WithdrawalStatus = "pending" | "signed" | "failed";

/** `withdrawals(token_id)` view entry. */
export interface Withdrawal {
  index: number;
  params: WithdrawalParams;
  path: string;
  /** Hex hashes that were signed, one per sign request. */
  payload_hashes: string[];
  /** Hex of the signed transaction, ready to broadcast by anyone. */
  signed_raw_tx: string | null;
  status: WithdrawalStatus;
  error: string | null;
  requested_at_ns: string;
}

/** `get_config()` view. NEAR amounts are yoctoNEAR strings. */
export interface ContractConfig {
  evm_chain_ids: number[];
  max_btc_inputs: number;
  create_deposit: string;
  withdraw_deposit: string;
  mpc_sign_deposit: string;
}

/** Stable panic codes the contract can return. */
export const ERROR_CODES = [
  "ERR_NOT_OWNER",
  "ERR_VAULT_OPENED",
  "ERR_VAULT_SEALED",
  "ERR_ALREADY_OPENED",
  "ERR_NO_VAULT",
  "ERR_NO_APPROVALS",
  "ERR_DEPOSIT",
  "ERR_GAS",
  "ERR_KEYS_PENDING",
  "ERR_KEYS_ALREADY_SET",
  "ERR_NAME_TOO_LONG",
  "ERR_CHAIN_NOT_SUPPORTED",
  "ERR_BAD_ADDRESS",
  "ERR_GAS_LIMIT_TOO_LOW",
  "ERR_PRIORITY_FEE_ABOVE_MAX_FEE",
  "ERR_CREATE_DEPOSIT_BELOW_STORAGE",
  "ERR_WITHDRAW_DEPOSIT_BELOW_STORAGE",
  "ERR_SAME_OWNER",
  "ERR_ACCOUNT_MISSING",
  "ERR_INSUFFICIENT_FUNDS",
  "MethodNotFound",
] as const;
export type BearerErrorCode = (typeof ERROR_CODES)[number];

/** Finds a known error code in a NEAR error message. */
export function errorCodeOf(error: unknown): BearerErrorCode | null {
  const text = error instanceof Error ? error.message : String(error);
  return ERROR_CODES.find((code) => text.includes(code)) ?? null;
}

/** Derivation path, exactly as the contract builds it (invariant I5). */
export function vaultPath(tokenId: string, chain: ChainTag): string {
  return `bearer:v3:${tokenId}:${chain}`;
}

/* ---------- off-chain observation (SDK adapters fill these) ---------- */

export interface ChainObservation {
  chain: ChainTag;
  address: string;
  /** Confirmed balance in base units: sats, wei, lamports. */
  confirmed: string;
  /** Unconfirmed deposits in base units. */
  pending: string;
  /** Named data source, shown in the UI ("mempool.space testnet4"). */
  source: string;
  /** ms since epoch. */
  observedAt: number;
  explorerUrl: string;
  /** Recent deposits seen at the address, newest first. */
  deposits: ObservedDeposit[];
  /** Network fee estimate for one withdrawal, in base units. */
  feeEstimate: string;
  /** True when this came from the simulated adapter. */
  simulated: boolean;
}

export interface ObservedDeposit {
  txHash: string;
  amount: string;
  confirmed: boolean;
  /** ms since epoch. */
  at: number;
  explorerUrl: string | null;
}

/** Off-chain life of a withdrawal after the contract signs it. */
export type WithdrawalStage = "signing" | "broadcasting" | "confirming" | "confirmed" | "failed";

export interface WithdrawalProgress {
  tokenId: string;
  index: number;
  stage: WithdrawalStage;
  chainTxHash: string | null;
  explorerUrl: string | null;
  error: string | null;
}

/* ---------- the web app's client seam ---------- */

export type WithdrawRequest =
  | { chain: "evm"; to: string; amountWei: string }
  | { chain: "btc"; to: string; amountSats: string }
  | { chain: "sol"; to: string; lamports: string };

export type AttackKind =
  | "former_owner_withdraws"
  | "former_owner_breaks_seal"
  | "transfer_opened_vault"
  | "withdraw_sealed_vault"
  | "sign_arbitrary_bytes";

/**
 * An attack sent to the live contract as a real transaction, kept so anyone can re-read the
 * contract's answer from the chain.
 */
export interface RecordedAttack {
  kind: AttackKind;
  /** Who sent it, and what they called, in words. */
  actor: string;
  call: string;
  expected: string;
  /** The test in contracts/tests that proves the same refusal. */
  testName: string;
  txHash: string;
  /** The transaction's signer, needed to look it up. */
  signerId: string;
  /** ISO date it was sent. */
  sentAt: string;
}

export interface AttackResult {
  kind: AttackKind;
  rejected: boolean;
  errorCode: string | null;
  /** The test in contracts/tests that proves this. */
  testName: string;
  txHash: string | null;
  simulated: boolean;
}

/* ---------- scheduled handover (contracts/schedule) ---------- */

export type ScheduleState = { kind: "waiting" } | { kind: "releasing" } | { kind: "cancelling" };

/** A sealed vault held by the schedule contract until `release_at_ns`, then handed to `recipient`. */
export interface HandoverSchedule {
  token_id: string;
  giver: string;
  recipient: string;
  /** Nanoseconds since the Unix epoch: anyone can release it on or after this. */
  release_at_ns: string;
  /** Whether the giver may take it back before the date. */
  cancellable: boolean;
  scheduled_at_ns: string;
  deposit: string;
  state: ScheduleState;
}

/* ---------- borrowing against a vault (contracts/lend) ---------- */

export type LoanState =
  | { kind: "requested" }
  | { kind: "cancelling" }
  | { kind: "active" | "repaying" | "foreclosing"; lender: string; due_at_ns: string };

/**
 * A sealed vault pledged to the lending contract. Until a lender funds it, the borrower can take
 * it back. Once funded, the borrower repays before `due_at_ns` to get it back, or from then on the
 * lender can take it. Amounts in yoctoNEAR.
 */
export interface VaultLoan {
  token_id: string;
  borrower: string;
  /** Exactly what the lender pays; it goes straight to the borrower. */
  principal: string;
  /** Exactly what the borrower pays back; it goes to the lender. */
  repayment: string;
  /** How long the borrower has to repay, counted from funding. */
  term_ns: string;
  /** Held from the borrower's loan balance; paid back to them when the loan ends, either way. */
  deposit: string;
  requested_at_ns: string;
  state: LoanState;
}

export interface LendConfig {
  nft_contract: string;
  loan_deposit: string;
  min_principal: string;
  min_term_ns: string;
  max_term_ns: string;
}

export interface LoanTerms {
  principalYocto: string;
  repaymentYocto: string;
  termMs: number;
}

/* ---------- a dead man's switch (contracts/switch) ---------- */

export type SwitchState = { kind: "armed" | "taking_back" | "releasing" };

/**
 * A sealed vault held by the switch. While its owner checks in, nothing happens; they can also
 * change the beneficiary or the interval, or take it back. Once a whole interval passes without a
 * check-in, anyone can hand it to the beneficiary, and only to them.
 */
export interface VaultSwitch {
  token_id: string;
  owner: string;
  beneficiary: string;
  /** How long a silence hands the vault over, in nanoseconds. */
  interval_ns: string;
  /** The owner's last sign of life: arming, a check-in or an update. */
  last_check_in_ns: string;
  armed_at_ns: string;
  /** Held from the owner's balance; paid back to them when the switch ends, either way. */
  deposit: string;
  state: SwitchState;
}

export interface SwitchConfig {
  nft_contract: string;
  switch_deposit: string;
  min_interval_ns: string;
  max_interval_ns: string;
}

/** From this moment anyone may hand the vault to the beneficiary (ms since epoch). */
export function switchDueMs(s: Pick<VaultSwitch, "last_check_in_ns" | "interval_ns">): number {
  return Number((BigInt(s.last_check_in_ns) + BigInt(s.interval_ns)) / 1_000_000n);
}

/* ---------- standing payments (contracts/standing) ---------- */

export type StandingState =
  | { kind: "waiting" | "returning" }
  | { kind: "paying" | "withdrawing"; caller: string; attached: string }
  | { kind: "unsettled"; caller: string; attached: string; paying: boolean };

/**
 * A vault that pays `amount` to `to` every `interval_ns`, from `first_due_ns`, for as long as the
 * plan runs. The payee collects each payment; the contract, holding the vault, asks Bearer to sign
 * exactly that transfer. The first payment breaks the seal, and an opened vault never leaves, so
 * from then on the giver acts through the plan: stop it (if cancellable) and withdraw the rest.
 * Amounts are in the chain's base unit: sats, wei or lamports.
 */
export interface StandingPlan {
  token_id: string;
  giver: string;
  payee: string;
  chain: ChainTag;
  /** Where every payment goes. EVM addresses are lower case. */
  to: string;
  /** EVM only. */
  chain_id: string | null;
  amount: string;
  /** The highest fee one payment may carry, same unit. Always "0" on Solana (its fee is fixed). */
  max_fee: string;
  interval_ns: string;
  first_due_ns: string;
  /** null: until the giver stops it. */
  max_payments: number | null;
  /** Whether the giver may stop it, take the vault back or withdraw before it ends. */
  cancellable: boolean;
  /** Payments Bearer has signed. */
  payments: number;
  /** Requests made of Bearer for this vault: the next one's index in its withdrawal log. */
  withdrawals: number;
  opened: boolean;
  stopped_at_ns: string | null;
  planned_at_ns: string;
  deposit: string;
  state: StandingState;
}

export interface StandingConfig {
  nft_contract: string;
  plan_deposit: string;
  min_interval_ns: string;
  max_btc_inputs: number;
}

/** What the giver chooses when planning. `amount` and `maxFee` are base units. */
export interface StandingTerms {
  payee: string;
  chain: ChainTag;
  to: string;
  amount: string;
  maxFee: string;
  intervalMs: number;
  /** When the first payment falls due; now or earlier means straight away. */
  firstDueMs: number;
  maxPayments: number | null;
  cancellable: boolean;
}

const nsMs = (ns: string | bigint) => Number(BigInt(ns) / 1_000_000n);

/** The contract's own rules (contracts/standing/src/lib.rs), so pages say what it will do. */
export const standing = {
  /** Payments that have fallen due by `nowMs`, counting the ones collected. */
  fallenDue(p: StandingPlan, nowMs: number): number {
    const now = BigInt(Math.floor(nowMs)) * 1_000_000n;
    const first = BigInt(p.first_due_ns);
    if (now < first) return 0;
    const n = Number((now - first) / BigInt(p.interval_ns)) + 1;
    return p.max_payments === null ? n : Math.min(n, p.max_payments);
  },
  /** Stopped, paid in full, or a whole period past the last payment's due date. */
  ended(p: StandingPlan, nowMs: number): boolean {
    if (p.stopped_at_ns) return true;
    if (p.max_payments === null) return false;
    const end = BigInt(p.first_due_ns) + BigInt(p.interval_ns) * BigInt(p.max_payments);
    return p.payments >= p.max_payments || BigInt(Math.floor(nowMs)) * 1_000_000n >= end;
  },
  owed(p: StandingPlan, nowMs: number): number {
    return standing.ended(p, nowMs) ? 0 : Math.max(0, standing.fallenDue(p, nowMs) - p.payments);
  },
  /** When the next payment falls due (it may already have), or null once the plan is over. */
  nextDueMs(p: StandingPlan, nowMs: number): number | null {
    if (standing.ended(p, nowMs)) return null;
    return nsMs(BigInt(p.first_due_ns) + BigInt(p.interval_ns) * BigInt(p.payments));
  },
  /** When an irrevocable plan stops binding the giver even if payments go uncollected. */
  endsAtMs(p: StandingPlan): number | null {
    return p.max_payments === null ? null : nsMs(BigInt(p.first_due_ns) + BigInt(p.interval_ns) * BigInt(p.max_payments));
  },
  giverFree(p: StandingPlan, nowMs: number): boolean {
    return p.cancellable || standing.ended(p, nowMs);
  },
};

/* ---------- vault names (contracts/names, on House of Stake's TLA contracts) ---------- */

/**
 * A vault's own NEAR account: a name rented under a TLA through House of Stake's contracts, leased
 * to Bearer's names contract. It has no access keys. Anyone can pay NEAR into it; only the holder of
 * the opened vault can take it out, so it passes on with a sealed vault like everything inside.
 */
export interface VaultName {
  token_id: string;
  /** e.g. `vault-0038.bearer-tla.testnet` */
  account_id: string;
  /** The name's NEAR, in yoctoNEAR. */
  balance: string;
  /** When the lease runs out, unless someone renews it (anyone may). Nanoseconds. */
  expires_at_ns: string | null;
  /** The registry's view of the lease: Active, Grace, Reclaimable… */
  lifecycle: string | null;
  /**
   * Whether the registry still records Bearer's names contract as the lease's owner. If not, the
   * lease ran out and the name was reclaimed: it isn't the vault's any more, and NEAR sent to it
   * doesn't go with the vault.
   */
  held: boolean;
}

/** What renting a name costs, in yoctoNEAR: a year's rent plus the account's opening deposit. */
export interface NamePrice {
  rent: string;
  deposit: string;
  total: string;
}

/* ---------- vault earnings (contracts/earn) ---------- */

/**
 * NEAR streamed to a vault, as the earnings contract's `streams_of` view returns it. It accrues in a
 * straight line from `start_ns` to `end_ns`, or until its funder stops it, and whoever holds the
 * vault when they claim takes everything accrued and not yet claimed, sealed or not. Amounts are
 * yoctoNEAR and times nanoseconds, as strings.
 */
export interface VaultStream {
  id: string;
  token_id: string;
  funder: string;
  /** What the stream carries in all, the record's deposit not included. */
  total: string;
  start_ns: string;
  end_ns: string;
  /** Whether the funder may stop it, taking back what hasn't accrued. */
  stoppable: boolean;
  stopped_at_ns: string | null;
  /** Paid to the vault's holders so far. */
  claimed: string;
  /** Accrued when it was read, claimed or not. */
  accrued: string;
  /** Accrued and not yet claimed when it was read: what the vault's holder would get by claiming. */
  claimable: string;
  /** A note from the funder: plain text, at most 80 characters. */
  memo: string | null;
}

/** The earnings contract's fixed rules (contracts/earn/src/lib.rs). It has no admin to change them. */
export const EARN_RULES = {
  /** The least a stream can carry: 0.1 NEAR. */
  minStream: 10n ** 23n,
  /** 0.01 NEAR attached on top of the amount for the stream's record, back to the funder once it's done and claimed. */
  streamDeposit: 10n ** 22n,
  maxStreamsPerVault: 32,
  minTermSecs: 60,
  maxTermSecs: 10 * 365 * 86_400,
  maxMemoChars: 80,
} as const;

/** The earnings contract's arithmetic, so a page can show a stream growing between reads. */
export const earn = {
  /** Exact floor of total·(t−start)/(end−start), as the contract computes it. */
  accruedAt(total: bigint, startNs: bigint, endNs: bigint, tNs: bigint): bigint {
    if (tNs <= startNs || endNs <= startNs) return 0n;
    if (tNs >= endNs) return total;
    const d = endNs - startNs;
    const e = tNs - startNs;
    return (total / d) * e + ((total % d) * e) / d;
  },
  /** When accrual ends: the stop, if there was one, else the end of the term. */
  untilNs(s: VaultStream): bigint {
    const end = BigInt(s.end_ns);
    const stop = s.stopped_at_ns === null ? end : BigInt(s.stopped_at_ns);
    return stop < end ? stop : end;
  },
  /** What `s` has accrued by `nowMs`, claimed or not. */
  accrued(s: VaultStream, nowMs: number): bigint {
    const now = BigInt(Math.floor(nowMs)) * 1_000_000n;
    const until = earn.untilNs(s);
    return earn.accruedAt(BigInt(s.total), BigInt(s.start_ns), BigInt(s.end_ns), now < until ? now : until);
  },
  /** Accrued by `nowMs` and not yet claimed. */
  claimable(s: VaultStream, nowMs: number): bigint {
    const due = earn.accrued(s, nowMs) - BigInt(s.claimed);
    return due > 0n ? due : 0n;
  },
  /** Nothing more will ever accrue: it was stopped, or its term is over. */
  finished(s: VaultStream, nowMs: number): boolean {
    return s.stopped_at_ns !== null || BigInt(Math.floor(nowMs)) * 1_000_000n >= BigInt(s.end_ns);
  },
  /** The contract's memo rule (E9): at most 80 characters, none of them control or bidi-override characters. */
  validMemo(memo: string): boolean {
    return [...memo].length <= EARN_RULES.maxMemoChars && !/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(memo);
  },
};

/* ---------- an account's activity: what happened to the vaults it held, sold or was sent ---------- */

/**
 * - `sold`: a vault you listed was bought; `received`: someone handed you one; `delivered`: handed
 *   to you on its date; `scheduled_for_you`: someone scheduled one for you. These are other
 *   people's doing (`byOthers`), which is what notifications count.
 * - `foreclosed`: a vault you borrowed against went to the lender. Also other people's doing.
 * - `inherited`: a switch handed you someone's vault after they went quiet; `passed_on`: your own
 *   switch handed your vault to your beneficiary. Both are triggered by someone else.
 * - `bought`, `returned` (delisted, a schedule cancelled, a loan repaid or its request cancelled,
 *   a switch taken back), `listed`, `scheduled`, `pledged`, `collected` (you took a vault you lent
 *   against), `armed` (you put a vault in a switch), `planned` (you set a vault paying someone),
 *   `sent`: your own.
 */
export type AccountEventKind =
  | "sold"
  | "received"
  | "delivered"
  | "scheduled_for_you"
  | "foreclosed"
  | "inherited"
  | "passed_on"
  | "bought"
  | "returned"
  | "listed"
  | "scheduled"
  | "pledged"
  | "collected"
  | "armed"
  | "planned"
  | "sent";

export interface AccountEvent {
  /** Stable across reads: kind, vault and time. */
  id: string;
  kind: AccountEventKind;
  tokenId: string;
  atMs: number;
  /** The buyer, seller, sender, recipient or giver, where there is one. */
  counterparty: string | null;
  byOthers: boolean;
  /** Sales: what the buyer paid, and what the market sent the seller (the price plus the listing deposit back). */
  priceYocto?: string | null;
  paidYocto?: string | null;
  /** The transaction that paid the seller, where it was found. */
  tx?: string | null;
  /** `scheduled_for_you`: on or after when. */
  releaseAtMs?: number;
}

export interface AccountActivity {
  /** Newest first. */
  events: AccountEvent[];
  /** Where it came from, as the UI names it. */
  source: string;
  /** True if the index couldn't be read, so only vaults the account holds now are covered. */
  partial: boolean;
}

/* ---------- one vault's history: what the escrow contracts logged about it ---------- */

export type EscrowName = "market" | "schedule" | "lend" | "switch" | "standing";

/**
 * Something an escrow contract logged about a vault, as a NEP-297 event: a listing and its price,
 * a sale, a loan's terms, a schedule's date, a switch's beneficiary. `event` and `data` are as
 * the contract logged them: amounts in yoctoNEAR and times in nanoseconds, as strings.
 *
 * Market: `listed` (seller, price), `sold` (seller, buyer, price), `delisted` (seller).
 * Schedule: `scheduled` (giver, recipient, release_at_ns, cancellable), `released`, `cancelled`.
 * Lend: `requested` (borrower, principal, repayment, term_ns), `funded` (lender, due_at_ns),
 * `repaid` (lender, repayment), `foreclosed` (lender), `cancelled`.
 * Switch: `armed` (owner, beneficiary, interval_ns, due_at_ns), `checked_in`, `updated`,
 * `released` (beneficiary), `taken_back`.
 * Standing payments: `planned` (giver, payee, chain, to, amount, interval_ns, first_due_ns,
 * max_payments, cancellable), `taken_back` (giver). Its payments and the giver's withdrawals don't
 * move the vault; they're in Bearer's withdrawal log.
 * Any of them: `returned` (sent in without a valid message, so sent back) and `payout_failed`
 * (account_id, amount: a payment that bounced and waits to be claimed).
 */
export interface EscrowEvent {
  escrow: EscrowName;
  event: string;
  data: Record<string, unknown>;
  /** When it happened, in nanoseconds, on the same clock as the custody log. */
  at_ns: string;
  /**
   * `log`: read from the transaction that moved the vault. `record`: read from the escrow's current
   * record, the only place a loan's funding and a switch's latest check-in are kept, since neither
   * moves the vault.
   */
  from: "log" | "record";
  /** The NEAR transaction that logged it, where there is one to link to. */
  tx: string | null;
}

export interface VaultHistory {
  /** Oldest first. */
  events: EscrowEvent[];
  /** Where it came from, as the UI names it. */
  source: string;
  /**
   * False if the index of the vault's transactions couldn't be read: then only the escrow it's in
   * now is covered, and earlier sales and loans show without their terms.
   */
  complete: boolean;
}

/** What the market holds for an account: bounced payouts to claim, and listing deposit not in use. */
export interface MarketBalances {
  claimable: string;
  deposit: string;
}

/* ---------- the market (contracts/market) ---------- */

export type ListingState = { kind: "listed" } | { kind: "selling"; buyer: string } | { kind: "returning" };

/** A vault for sale, held in escrow by the market contract. Amounts in yoctoNEAR. */
export interface MarketListing {
  token_id: string;
  seller: string;
  /** Exactly what a buyer attaches. */
  price: string;
  /** Held from the seller's listing balance; paid back with the sale or the delisting. */
  deposit: string;
  listed_at_ns: string;
  state: ListingState;
}

export interface MarketConfig {
  nft_contract: string;
  listing_deposit: string;
  min_price: string;
}

/**
 * What the web app needs from Bearer. Mock (in-browser) and testnet (this SDK)
 * implementations both satisfy it. `signer` is the connected NEAR account.
 */
export interface BearerClient {
  listVaults(owner: string): Promise<VaultView[]>;
  getVault(tokenId: string): Promise<VaultView | null>;
  getWithdrawals(tokenId: string): Promise<Withdrawal[]>;
  /** `history: false` leaves out each chain's recent deposits: a card in a list needs only balances,
   *  and Solana's deposit history costs a call per transaction against a rate-limited endpoint. */
  observe(vault: VaultView, opts?: { history?: boolean }): Promise<ChainObservation[]>;

  createVault(input: { name?: string; finish: Finish }, signer: string): Promise<VaultView>;
  transfer(tokenId: string, receiver: string, signer: string): Promise<VaultView>;
  /** One NEAR transaction: `break_seal` then the first `withdraw_*` (atomic). */
  breakSealAndWithdraw(tokenId: string, first: WithdrawRequest, signer: string): Promise<Withdrawal>;
  breakSeal(tokenId: string, signer: string): Promise<VaultView>;
  withdraw(tokenId: string, request: WithdrawRequest, signer: string): Promise<Withdrawal>;

  /** Where a withdrawal stands: signing on NEAR, then on its own chain. Read-only. */
  trackWithdrawal(tokenId: string, index: number): Promise<WithdrawalProgress>;
  /** Live adapter only: sends a signed withdrawal to its chain. Anyone may; it pays where the owner chose. */
  broadcast?(tokenId: string, index: number): Promise<WithdrawalProgress>;
  /** Live adapter only: what moving an opened vault's coins into a clean sealed vault would do (testnet/reseal.ts). */
  planReseal?(fromId: string, toId: string, holder: string): Promise<{ from: VaultView; to: VaultView; legs: ResealLeg[] }>;
  /** Live adapter only: requests every leg that moves, in one NEAR transaction. */
  reseal?(fromId: string, legs: ResealLeg[], signer: string): Promise<Withdrawal[]>;

  runAttack(kind: AttackKind, tokenId: string): Promise<AttackResult>;
  accountExists(accountId: string): Promise<boolean>;

  /** The schedule contract's account, or null where this deployment has none. */
  readonly scheduleId: string | null;
  schedules(): Promise<HandoverSchedule[]>;
  getSchedule(tokenId: string): Promise<HandoverSchedule | null>;
  /** Sends a sealed vault to the schedule for `recipient`, to be handed over on or after `releaseAtMs`. */
  scheduleHandover(tokenId: string, recipient: string, releaseAtMs: number, cancellable: boolean, signer: string): Promise<HandoverSchedule>;
  /** Anyone may, on or after the date; resolves once the vault is the recipient's. */
  releaseHandover(tokenId: string, signer: string): Promise<VaultView>;
  /** The giver takes it back before the date, if they made it cancellable. */
  cancelHandover(tokenId: string, signer: string): Promise<VaultView>;

  /** The lending contract's account, or null where this deployment has none. */
  readonly lendId: string | null;
  loans(): Promise<VaultLoan[]>;
  getLoan(tokenId: string): Promise<VaultLoan | null>;
  lendConfig(): Promise<LendConfig>;
  /** Pledges a sealed vault for a loan on these terms, paying the loan deposit first if needed. */
  requestLoan(tokenId: string, terms: LoanTerms, signer: string): Promise<VaultLoan>;
  /** Pays exactly the principal, against the terms shown; it goes straight to the borrower. */
  fundLoan(loan: VaultLoan, signer: string): Promise<VaultLoan>;
  /** The borrower pays exactly the repayment, before the due date; resolves once the vault is back. */
  repayLoan(tokenId: string, signer: string): Promise<VaultView>;
  /** From the due date, the lender takes the vault; resolves once it's theirs. */
  forecloseLoan(tokenId: string, signer: string): Promise<VaultView>;
  /** The borrower takes back a request nobody has funded, with its deposit. */
  cancelLoanRequest(tokenId: string, signer: string): Promise<VaultView>;

  /** The switch contract's account, or null where this deployment has none. */
  readonly switchId: string | null;
  switches(): Promise<VaultSwitch[]>;
  getSwitch(tokenId: string): Promise<VaultSwitch | null>;
  switchConfig(): Promise<SwitchConfig>;
  /** Puts a sealed vault in the switch for `beneficiary`, paying the switch deposit first if needed. */
  armSwitch(tokenId: string, beneficiary: string, intervalMs: number, signer: string): Promise<VaultSwitch>;
  /** "I'm still here": the owner restarts the clock. */
  checkIn(tokenId: string, signer: string): Promise<VaultSwitch>;
  /** The owner names a new beneficiary or interval; it counts as a check-in. */
  updateSwitch(tokenId: string, changes: { beneficiary?: string; intervalMs?: number }, signer: string): Promise<VaultSwitch>;
  /** The owner takes the vault back, with its deposit; resolves once it's back. */
  takeBackSwitch(tokenId: string, signer: string): Promise<VaultView>;
  /** Anyone may, once a whole interval has passed without a check-in; resolves once the beneficiary has it. */
  releaseSwitch(tokenId: string, signer: string): Promise<VaultView>;

  /** The standing-payments contract's account, or null where this deployment has none. */
  readonly standingId: string | null;
  standingPlans(): Promise<StandingPlan[]>;
  getStandingPlan(tokenId: string): Promise<StandingPlan | null>;
  standingConfig(): Promise<StandingConfig>;
  /** Sends a sealed vault to the standing-payments contract on these terms, paying the plan deposit first if needed. */
  planPayments(tokenId: string, terms: StandingTerms, signer: string): Promise<StandingPlan>;
  /**
   * The payee collects one payment that has fallen due: one NEAR transaction (it breaks the seal
   * first, the first time). Resolves with Bearer's record of it, signed and ready to broadcast, or
   * failed with its reason; throws if Bearer refused it outright.
   */
  collectPayment(tokenId: string, signer: string): Promise<Withdrawal>;
  /** The giver stops a cancellable plan; nothing more falls due. */
  stopPayments(tokenId: string, signer: string): Promise<StandingPlan>;
  /** The giver takes a still-sealed vault back, with the plan deposit; resolves once it's back. */
  takeBackPlanned(tokenId: string, signer: string): Promise<VaultView>;
  /** The giver withdraws through the plan, once it's opened and doesn't bind them. */
  withdrawThroughPlan(tokenId: string, request: WithdrawRequest, signer: string): Promise<Withdrawal>;

  /** The names contract's account, and the TLA its names are rented under; null where there's none. */
  readonly namesId: string | null;
  readonly tlaId: string | null;
  getVaultName(tokenId: string): Promise<VaultName | null>;
  /** Whether `{label}.{tla}` is free, and what it costs. */
  namePrice(label: string): Promise<NamePrice & { available: boolean }>;
  /** The vault's holder rents `{label}.{tla}` for it, for good. */
  nameVault(tokenId: string, label: string, signer: string): Promise<VaultName>;
  /** The holder of the opened vault sends some of its name's NEAR to `receiver`. */
  withdrawFromName(tokenId: string, receiver: string, amountYocto: string, signer: string): Promise<VaultName>;
  /** Anyone may renew the name's lease for another term, paying its rent. */
  renewName(tokenId: string, signer: string): Promise<VaultName>;

  /** The earnings contract's account, or null where this deployment has none. */
  readonly earnId: string | null;
  /** Every open stream to the vault, with what it has accrued; empty where there's no earnings contract. */
  streamsOf(tokenId: string): Promise<VaultStream[]>;
  /**
   * Streams `amountYocto` to the vault over `termSecs`, attaching 0.01 NEAR more for its record.
   * Resolves with the vault's streams; throws ERR_FUNDING_REFUSED if the contract sent it all back.
   */
  fundStream(tokenId: string, amountYocto: string, termSecs: number, stoppable: boolean, memo: string | null, signer: string): Promise<VaultStream[]>;
  /**
   * The vault's holder takes everything its streams have accrued and not yet paid out. Resolves with
   * what was paid, in yoctoNEAR; throws ERR_CLAIM_REFUSED for anyone who doesn't hold the vault.
   */
  claimEarnings(tokenId: string, signer: string): Promise<string>;
  /** The funder stops a stoppable stream: what accrued stays the vault's, the rest goes back. Resolves with the vault's streams. */
  stopStream(streamId: string, signer: string): Promise<VaultStream[]>;

  /** The market contract's account, or null where this deployment has none. */
  readonly marketId: string | null;
  listings(): Promise<MarketListing[]>;
  getListing(tokenId: string): Promise<MarketListing | null>;
  marketConfig(): Promise<MarketConfig>;
  /** Sends a sealed vault to the market at this price, paying the listing deposit first if needed. */
  listVault(tokenId: string, priceYocto: string, signer: string): Promise<MarketListing>;
  /** Pays exactly the price; resolves once the vault is the signer's. */
  buyVault(tokenId: string, priceYocto: string, signer: string): Promise<VaultView>;
  /** The seller takes the vault back, with the listing deposit. */
  delistVault(tokenId: string, signer: string): Promise<VaultView>;
  marketBalances(accountId: string): Promise<MarketBalances>;
  /** Collects payouts that bounced (the seller's account couldn't receive them at the time). */
  claimPayout(signer: string): Promise<MarketBalances>;
  /** Takes back listing deposit that no listing is using. */
  withdrawListingDeposit(signer: string): Promise<MarketBalances>;

  /** What happened to the vaults this account has held: sales, handovers, schedules, loans. */
  accountActivity(accountId: string): Promise<AccountActivity>;
  /**
   * What the escrow contracts logged about one vault, oldest first: every listing, sale, loan,
   * schedule, switch and standing payment plan it has been through, with prices, terms and dates, plus what the escrow
   * holding it now records.
   */
  vaultHistory(tokenId: string): Promise<VaultHistory>;

  /** Simulated adapter only: pretend a deposit arrived. */
  simulateDeposit?(tokenId: string, chain: ChainTag): Promise<void>;
  /** Simulated adapter only: restore the seeded demo vaults. */
  reset?(): void;
}
