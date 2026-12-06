import type { ChainTag } from "@bearervault/sdk";

export type Network = "mock" | "testnet";

/** The real contracts on testnet, unless the simulated demo is asked for by name. */
export const NETWORK: Network = process.env.NEXT_PUBLIC_NETWORK === "mock" ? "mock" : "testnet";

/** Mock mode runs entirely in the browser. Everything it shows is labelled SIMULATED. */
export const IS_SIMULATED = NETWORK === "mock";

/** The locked contract the live site runs on; its market, schedule, lending, switch and standing-payments contracts come with it. */
export const BEARER_CONTRACT = process.env.NEXT_PUBLIC_BEARER_CONTRACT || "bearer.testnet";

/**
 * The market contract (contracts/market) that sells this contract's vaults from escrow. On
 * testnet it exists only for bearer.testnet; the simulated demo has its own.
 */
export const MARKET_CONTRACT: string | null =
  process.env.NEXT_PUBLIC_MARKET_CONTRACT ||
  (NETWORK === "mock" ? "market.testnet" : BEARER_CONTRACT === "bearer.testnet" ? "bearer-market.testnet" : null);

/** The schedule contract (contracts/schedule): hands this contract's vaults over on a chosen date. */
export const SCHEDULE_CONTRACT: string | null =
  process.env.NEXT_PUBLIC_SCHEDULE_CONTRACT ||
  (NETWORK === "mock" ? "schedule.testnet" : BEARER_CONTRACT === "bearer.testnet" ? "bearer-schedule.testnet" : null);

/**
 * The lending contract (contracts/lend): lends NEAR against this contract's vaults and holds each
 * one until it's repaid or the lender takes it. On testnet it exists only for bearer.testnet.
 */
export const LEND_CONTRACT: string | null =
  process.env.NEXT_PUBLIC_LEND_CONTRACT ||
  (NETWORK === "mock" ? "lend.testnet" : BEARER_CONTRACT === "bearer.testnet" ? "bearer-lend.testnet" : null);

/**
 * The switch contract (contracts/switch): holds a vault while its owner checks in, and hands it to
 * their beneficiary if they go quiet. On testnet it exists only for bearer.testnet.
 */
export const SWITCH_CONTRACT: string | null =
  process.env.NEXT_PUBLIC_SWITCH_CONTRACT ||
  (NETWORK === "mock" ? "switch.testnet" : BEARER_CONTRACT === "bearer.testnet" ? "bearer-switch.testnet" : null);

/**
 * The standing-payments contract (contracts/standing): holds a vault and pays a fixed amount from
 * it to a named payee every period. On testnet it exists only for bearer.testnet.
 */
export const STANDING_CONTRACT: string | null =
  process.env.NEXT_PUBLIC_STANDING_CONTRACT ||
  (NETWORK === "mock" ? "standing.testnet" : BEARER_CONTRACT === "bearer.testnet" ? "bearer-standing.testnet" : null);

/**
 * Vault names (contracts/names): a name rented for a vault under a TLA through House of Stake's
 * contracts, so the vault has its own NEAR account. On testnet the TLA is bearer-tla.testnet, a
 * Bearer-run copy of House of Stake's fleet; it exists only for bearer.testnet.
 */
const HAS_NAMES = NETWORK === "mock" || BEARER_CONTRACT === "bearer.testnet";
export const NAMES_CONTRACT: string | null = process.env.NEXT_PUBLIC_NAMES_CONTRACT || (NETWORK === "mock" ? "names.testnet" : HAS_NAMES ? "bearer-names.testnet" : null);
export const TLA_ROOT: string | null = process.env.NEXT_PUBLIC_TLA_ROOT || (NETWORK === "mock" ? "tla.testnet" : HAS_NAMES ? "bearer-tla.testnet" : null);
export const TLA_REGISTRY: string | null = process.env.NEXT_PUBLIC_TLA_REGISTRY || (TLA_ROOT ? `registry.${TLA_ROOT}` : null);

/**
 * Vault earnings (contracts/earn): anyone streams NEAR to a vault, and whoever holds it claims what
 * has accrued, sealed or not. On testnet it exists only for bearer.testnet.
 */
export const EARN_CONTRACT: string | null =
  process.env.NEXT_PUBLIC_EARN_CONTRACT ||
  (NETWORK === "mock" ? "earn.testnet" : BEARER_CONTRACT === "bearer.testnet" ? "bearer-earn.testnet" : null);

/** Code hash of the market's reproducible build (contracts/res/market.wasm), deployed and locked on bearer-market.testnet. */
export const MARKET_CODE_HASH = process.env.NEXT_PUBLIC_MARKET_CODE_HASH || "7joKh4WSVFGb6EEsUpS6BeC1wtp3pepG2FQwBuAJqt7P";

/** Public, keyless endpoints the testnet adapter reads (defaults live in @bearervault/sdk). */
export const NEAR_RPC = process.env.NEXT_PUBLIC_NEAR_RPC || "https://test.rpc.fastnear.com";
export const ESPLORA_API = process.env.NEXT_PUBLIC_ESPLORA_API || "https://blockstream.info/testnet4/api";
export const BASE_RPC = process.env.NEXT_PUBLIC_BASE_RPC || "https://sepolia.base.org";
export const SOLANA_RPC = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://api.devnet.solana.com";
export const SIGNER_CONTRACT = process.env.NEXT_PUBLIC_SIGNER_CONTRACT || "v1.signer-prod.testnet";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

/** Bearer on X. */
export const X_HANDLE = "@bearervault";
export const X_URL = "https://x.com/bearervault";
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL || null;

/**
 * NEAR code hash (base58 of the sha256) of the reproducible build in contracts/res, which is what
 * bearer.testnet runs, locked. Pages compare the chain's answer with it.
 */
export const CODE_HASH = process.env.NEXT_PUBLIC_CODE_HASH || "PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S";

/** The commit CODE_HASH was built from (its contract_source_metadata names it), for "rebuild it yourself". */
export const BUILD_COMMIT = process.env.NEXT_PUBLIC_BUILD_COMMIT || "71f194e";

/** Solana blockhashes expire after ~150 blocks; the contract waits 300 s after the last signature. */
export const SOLANA_WINDOW_MS = 300_000;

/** Mirrors the contract's `pending_expiry_blocks`, expressed in time for display. */
export const PENDING_EXPIRY_MS = 10 * 60_000;

/** Base proof finality used by `prove_evm_settled` (brief 4.6: Safe by default). */
export const EVM_FINALITY: "Safe" | "Finalized" = "Safe";

/**
 * Display-only USD estimates. Always shown with "est.", and called reference prices: they're fixed
 * round numbers, not live quotes, so the site says so and shows them (lib/vault/format.ts
 * `REFERENCE_PRICES`).
 */
export const USD_PRICES: Record<ChainTag, number> = {
  btc: 100_000,
  evm: 3_000,
  sol: 150,
};

export const NEAR_ACCOUNT_SUFFIX = ".testnet";

/** Mirror the contract's `create_deposit` and `withdraw_deposit` (contracts/bearer/src/lib.rs Config). */
export const CREATE_DEPOSIT_NEAR = "0.05";
export const WITHDRAW_DEPOSIT_NEAR = "0.01";

export const explorer = {
  nearTx: (hash: string) => `https://testnet.nearblocks.io/txns/${hash}`,
  nearAccount: (id: string) => `https://testnet.nearblocks.io/address/${id}`,
  address(chain: ChainTag, address: string) {
    switch (chain) {
      case "btc":
        return `https://mempool.space/testnet4/address/${address}`;
      case "evm":
        return `https://sepolia.basescan.org/address/${address}`;
      case "sol":
        return `https://explorer.solana.com/address/${address}?cluster=devnet`;
    }
  },
  tx(chain: ChainTag, hash: string) {
    switch (chain) {
      case "btc":
        return `https://mempool.space/testnet4/tx/${hash}`;
      case "evm":
        return `https://sepolia.basescan.org/tx/${hash}`;
      case "sol":
        return `https://explorer.solana.com/tx/${hash}?cluster=devnet`;
    }
  },
};
