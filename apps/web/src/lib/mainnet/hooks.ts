"use client";

/**
 * Data for the /mainnet pages: `bearervault.near` and NEAR Intents, read from the browser through
 * public mainnet endpoints with SDK 0.5.0. Nothing here signs (lib/mainnet/wallet.ts does), and no
 * Bearer server is in the path. The rest of the site stays on testnet (docs/INTENTS_SALE.md, D1).
 */
import { useQuery } from "@tanstack/react-query";
import { BearerVaultClient, NETWORKS, type VaultView } from "@bearervault/sdk";
import { USDC_MAINNET, ftTokenId, nftTokenId } from "@bearervault/sdk/intents";
import { checkOffer, intentsBalance, readOffers, type OfferCheck, type VaultOffer } from "@bearervault/sdk/offers";
import { checkSeal, normalizeVaultId, type SealCheck } from "@bearervault/sdk/seal";

export const MAINNET_CONTRACT = NETWORKS.mainnet.contractId;
const RPC = NETWORKS.mainnet.endpoints.near;
/** The core's locked build: the same bytes as bearer.testnet. */
export const LOCKED_CODE_HASH = "PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S";

/** A client with no wallet, for reads: selling and buying go through lib/mainnet/wallet.ts. */
const reader = new BearerVaultClient({
  network: "mainnet",
  wallet: { accountId: () => null, send: () => Promise.reject(new Error("This client only reads.")) },
});

async function query<T>(params: Record<string, unknown>): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "mainnet", method: "query", params: { finality: "final", ...params } }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json();
  const err = body.error ?? body.result?.error;
  if (err) throw new Error(typeof err === "string" ? err : JSON.stringify(err));
  return body.result as T;
}

const view = async <T>(method: string, args: object = {}) => {
  const r = await query<{ result: number[] }>({ request_type: "call_function", account_id: MAINNET_CONTRACT, method_name: method, args_base64: btoa(JSON.stringify(args)) });
  return JSON.parse(new TextDecoder().decode(new Uint8Array(r.result))) as T;
};

export interface MainnetContract {
  codeHash: string;
  accessKeys: number;
  vaults: number;
}

/** The contract's code hash, its access keys, and how many vaults exist. */
export function useMainnetContract() {
  return useQuery({
    queryKey: ["mainnet", "contract"],
    queryFn: async (): Promise<MainnetContract> => {
      const [account, keys, supply] = await Promise.all([
        query<{ code_hash: string }>({ request_type: "view_account", account_id: MAINNET_CONTRACT }),
        query<{ keys: unknown[] }>({ request_type: "view_access_key_list", account_id: MAINNET_CONTRACT }),
        view<string>("nft_total_supply"),
      ]);
      return { codeHash: account.code_hash, accessKeys: keys.keys.length, vaults: Number(supply) };
    },
    staleTime: 30_000,
  });
}

/** Every vault on the mainnet contract, newest first, each with its seal (not its balances). */
export function useMainnetVaults() {
  return useQuery({
    queryKey: ["mainnet", "vaults"],
    queryFn: async (): Promise<SealCheck[]> => {
      const tokens = await view<{ token_id: string }[]>("nft_tokens", { from_index: "0", limit: 50 });
      const ids = tokens.map((t) => t.token_id).sort((a, b) => Number(b) - Number(a));
      const checks: SealCheck[] = [];
      for (const id of ids) checks.push(await checkSeal(id, { network: "mainnet", contents: false }));
      return checks;
    },
    staleTime: 30_000,
  });
}

export interface MainnetVault {
  check: SealCheck;
  view: VaultView | null;
}

/** One vault: its seal and contents (Base and Solana), and its custody log. */
export function useMainnetVault(id: string) {
  const vaultId = normalizeVaultId(id);
  return useQuery({
    queryKey: ["mainnet", "vault", vaultId],
    enabled: vaultId !== null,
    queryFn: async (): Promise<MainnetVault> => {
      const [check, v] = await Promise.all([checkSeal(vaultId!, { network: "mainnet" }), reader.getVault(vaultId!)]);
      return { check, view: v };
    },
    staleTime: 15_000,
  });
}

export interface CheckedOffer {
  offer: VaultOffer;
  check: OfferCheck;
}

/** Offers published for vaults now in NEAR Intents, each checked as a buyer's browser would. */
export function useMainnetOffers() {
  return useQuery({
    queryKey: ["mainnet", "offers"],
    queryFn: async (): Promise<CheckedOffer[]> => {
      const offers = await readOffers();
      const out: CheckedOffer[] = [];
      for (const offer of offers) out.push({ offer, check: await checkOffer(offer, { contents: false }) });
      return out;
    },
    staleTime: 15_000,
  });
}

/** Who holds a vault on the contract right now, read at the newest block: the flows wait on it after sending. */
export async function vaultOwner(id: string): Promise<string | null> {
  const r = await query<{ result: number[] }>({
    request_type: "call_function",
    account_id: MAINNET_CONTRACT,
    method_name: "nft_token",
    args_base64: btoa(JSON.stringify({ token_id: id })),
    finality: "optimistic",
  });
  const token = JSON.parse(new TextDecoder().decode(new Uint8Array(r.result))) as { owner_id: string } | null;
  return token?.owner_id ?? null;
}

/** What an account holds in NEAR Intents: its USDC, and one vault if asked (1 or 0). */
export function useIntentsHolding(accountId: string | null, tokenId?: string) {
  return useQuery({
    queryKey: ["mainnet", "intents", accountId, tokenId ?? null],
    enabled: accountId !== null,
    queryFn: async () => {
      const [usdc, vault] = await Promise.all([
        intentsBalance({ accountId: accountId!, tokenId: ftTokenId(USDC_MAINNET) }),
        tokenId ? intentsBalance({ accountId: accountId!, tokenId: nftTokenId(MAINNET_CONTRACT, tokenId) }) : Promise.resolve(0n),
      ]);
      return { usdc, vault };
    },
    staleTime: 10_000,
  });
}

/** A token amount in base units as a short decimal: 100000 with 6 decimals is "0.1". */
export function formatAmount(base: string | bigint, decimals: number): string {
  const v = BigInt(base);
  const unit = 10n ** BigInt(decimals);
  const frac = (v % unit).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${v / unit}${frac ? `.${frac}` : ""}`;
}

export const nearblocksAccount = (account: string) => `https://nearblocks.io/address/${account}`;
