import type { ChainTag } from "../types";

/** Which NEAR network a client or a check works on. Everything defaults to testnet. */
export type Network = "testnet" | "mainnet";

/** Where the adapter reads and broadcasts. Every endpoint is public and keyless. */
export interface TestnetEndpoints {
  /** NEAR JSON-RPC. rpc.testnet.near.org is deprecated and rate-limits; FastNEAR doesn't. */
  near: string;
  /** Archival NEAR JSON-RPC: regular nodes forget transactions after a few epochs. */
  nearArchival: string;
  /** Esplora REST API for Bitcoin (testnet4 on testnet; unused on mainnet, where Bitcoin isn't supported). */
  esplora: string;
  /** Base JSON-RPC (Base Sepolia on testnet). */
  evm: string;
  /** Solana JSON-RPC (devnet on testnet). */
  solana: string;
  /** NearBlocks' public index (API v3): which vaults moved through an account, and payments to it. */
  nearblocks: string;
  /** The network these endpoints are on. Missing means testnet, as before 0.4.0. */
  network?: Network;
}

/** The same shape for either network. */
export type Endpoints = TestnetEndpoints;

export const TESTNET_ENDPOINTS: TestnetEndpoints = {
  near: "https://test.rpc.fastnear.com",
  nearArchival: "https://archival-rpc.testnet.fastnear.com",
  esplora: "https://blockstream.info/testnet4/api",
  evm: "https://sepolia.base.org",
  solana: "https://api.devnet.solana.com",
  nearblocks: "https://api-testnet.nearblocks.io/v3",
  network: "testnet",
};

export const MAINNET_ENDPOINTS: TestnetEndpoints = {
  near: "https://rpc.mainnet.fastnear.com",
  nearArchival: "https://archival-rpc.mainnet.fastnear.com",
  esplora: "https://blockstream.info/api",
  evm: "https://mainnet.base.org",
  // Solana's own public endpoint (api.mainnet-beta.solana.com) refuses requests from browsers with a 403;
  // PublicNode's answers them, so a page can read a vault's SOL itself.
  solana: "https://solana-rpc.publicnode.com",
  nearblocks: "https://api.nearblocks.io/v3",
  network: "mainnet",
};

/** Data sources as the UI names them next to every balance (brief 3.4 Flow B). Testnet's; see `NETWORKS` for mainnet. */
export const SOURCE_NAMES: Record<ChainTag, string> = {
  btc: "Blockstream Esplora testnet4",
  evm: "Base Sepolia RPC",
  sol: "Solana devnet RPC",
};

type Explorers = Record<"address" | "tx", Record<ChainTag, (x: string) => string>>;

/** Testnet's explorers; see `NETWORKS` for mainnet. */
export const EXPLORERS = {
  address: {
    btc: (a: string) => `https://mempool.space/testnet4/address/${a}`,
    evm: (a: string) => `https://sepolia.basescan.org/address/${a}`,
    sol: (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`,
  },
  tx: {
    btc: (h: string) => `https://mempool.space/testnet4/tx/${h}`,
    evm: (h: string) => `https://sepolia.basescan.org/tx/${h}`,
    sol: (h: string) => `https://explorer.solana.com/tx/${h}?cluster=devnet`,
  },
} satisfies Explorers;

export const BASE_SEPOLIA_CHAIN_ID = 84532;
export const BASE_CHAIN_ID = 8453;

/** Everything that differs between testnet and mainnet. */
export interface NetworkInfo {
  network: Network;
  /** Bearer's vault contract on this network. Locked on both. */
  contractId: string;
  endpoints: TestnetEndpoints;
  /** The Base chain id withdrawals are signed for; the contract's `evm_chain_ids` allows only this one. */
  evmChainId: number;
  /**
   * The chains a vault can hold and withdraw on this network. On mainnet, Bitcoin is left out: the
   * locked build was made for Bitcoin testnet4 and shows only testnet (`tb1`) addresses, so a vault's
   * `btc_address` there is not a place to send Bitcoin. Mainnet Bitcoin comes with the next build.
   */
  chains: ChainTag[];
  assets: Record<ChainTag, { asset: string; network: string; decimals: number }>;
  sources: Record<ChainTag, string>;
  explorers: Explorers;
}

export const NETWORKS: Record<Network, NetworkInfo> = {
  testnet: {
    network: "testnet",
    contractId: "bearer.testnet",
    endpoints: TESTNET_ENDPOINTS,
    evmChainId: BASE_SEPOLIA_CHAIN_ID,
    chains: ["btc", "evm", "sol"],
    assets: {
      btc: { asset: "BTC", network: "Bitcoin testnet4", decimals: 8 },
      evm: { asset: "ETH", network: "Base Sepolia", decimals: 18 },
      sol: { asset: "SOL", network: "Solana devnet", decimals: 9 },
    },
    sources: SOURCE_NAMES,
    explorers: EXPLORERS,
  },
  mainnet: {
    network: "mainnet",
    contractId: "bearervault.near",
    endpoints: MAINNET_ENDPOINTS,
    evmChainId: BASE_CHAIN_ID,
    chains: ["evm", "sol"],
    assets: {
      btc: { asset: "BTC", network: "Bitcoin", decimals: 8 },
      evm: { asset: "ETH", network: "Base", decimals: 18 },
      sol: { asset: "SOL", network: "Solana", decimals: 9 },
    },
    sources: { btc: "Blockstream Esplora", evm: "Base RPC", sol: "Solana mainnet RPC" },
    explorers: {
      address: {
        btc: (a: string) => `https://mempool.space/address/${a}`,
        evm: (a: string) => `https://basescan.org/address/${a}`,
        sol: (a: string) => `https://explorer.solana.com/address/${a}`,
      },
      tx: {
        btc: (h: string) => `https://mempool.space/tx/${h}`,
        evm: (h: string) => `https://basescan.org/tx/${h}`,
        sol: (h: string) => `https://explorer.solana.com/tx/${h}`,
      },
    },
  },
};

/** The network a set of endpoints is on: testnet unless it says otherwise. */
export const networkOf = (ep?: { network?: Network } | null): NetworkInfo => NETWORKS[ep?.network ?? "testnet"];

/** Endpoints for a network, with any overrides; the result always says which network it's on. */
export function endpointsFor(network: Network = "testnet", overrides?: Partial<TestnetEndpoints>): TestnetEndpoints {
  return { ...NETWORKS[network].endpoints, ...overrides, network };
}

/** Refuses a chain this network's build doesn't support, before anything is read or sent. */
export function assertChain(ep: { network?: Network }, chain: ChainTag) {
  const n = networkOf(ep);
  if (!n.chains.includes(chain)) {
    throw new Error(
      chain === "btc"
        ? `Bitcoin isn't supported on ${n.network}: Bearer's locked build was made for Bitcoin testnet4. Mainnet Bitcoin comes with the next build.`
        : `${n.assets[chain].asset} isn't supported on ${n.network}.`,
    );
  }
}

/** Bitcoin Core's dust limit for P2WPKH change, mirrored from the contract. */
export const BTC_DUST = 294;
/** One P2WPKH input and two outputs, in vbytes; each extra input adds 68. */
export const btcVsize = (inputs: number, outputs = 2) => 11 + 68 * inputs + 31 * outputs;
/** Solana's base fee per signature. */
export const SOL_FEE_LAMPORTS = 5000n;
