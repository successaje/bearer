/**
 * This site's own rules for selling and buying vaults on mainnet through NEAR Intents
 * (docs/INTENTS_SALE.md, step 4). The protocol has no cap; this site adds one while Bearer's
 * contracts haven't had an independent audit: it lists and buys offers of at most 10 USDC.
 */
import { NETWORKS } from "@bearervault/sdk";
import { INTENTS_CONTRACT, USDC_DECIMALS, USDC_MAINNET } from "@bearervault/sdk/intents";
import type { VaultOffer } from "@bearervault/sdk/offers";
import type { SealCheck } from "@bearervault/sdk/seal";

/** The most an offer may ask on this site, in USDC base units (6 decimals): 10 USDC. */
export const PRICE_CAP = 10_000_000n;
export const PRICE_CAP_TEXT = "10 USDC";
/** How long a listing stays open, in days; the SDK allows at most 7. */
export const DURATIONS = [1, 3, 7] as const;

const UNIT = 10n ** BigInt(USDC_DECIMALS);

/** "2.5" → 2_500_000n. Null for anything that isn't a plain positive amount with at most 6 decimals. */
export function parseUsdc(text: string): bigint | null {
  const t = text.trim().replace(/,/g, "");
  const m = /^(\d{0,9})(?:\.(\d{1,6}))?$/.exec(t);
  if (!m || (m[1] === "" && m[2] === undefined)) return null;
  const whole = BigInt(m[1] || "0");
  const frac = BigInt((m[2] ?? "").padEnd(USDC_DECIMALS, "0"));
  const v = whole * UNIT + frac;
  return v > 0n ? v : null;
}

/** Why a price can't be listed on this site, or null if it can. */
export function priceProblem(price: bigint | null): string | null {
  if (price === null) return "Enter a price in USDC, such as 2.5.";
  if (price > PRICE_CAP)
    return `At most ${PRICE_CAP_TEXT} per offer on this site while Bearer's contracts are unaudited.`;
  return null;
}

/**
 * What this site won't trade, on top of the buyer's checks (`checkOffer`): an offer above the cap,
 * paid in anything but USDC, for another contract than bearervault.near, or signed for another Verifier.
 */
export function siteOfferProblems(offer: VaultOffer): string[] {
  const out: string[] = [];
  if (BigInt(offer.price) > PRICE_CAP)
    out.push(`It asks more than this site's ${PRICE_CAP_TEXT} cap while Bearer's contracts are unaudited.`);
  if (offer.payToken !== USDC_MAINNET) out.push("It isn't paid in USDC.");
  if (offer.vaultContract !== NETWORKS.mainnet.contractId)
    out.push(`It's for a vault on ${offer.vaultContract}, not ${NETWORKS.mainnet.contractId}.`);
  if (offer.signed.payload.recipient !== INTENTS_CONTRACT)
    out.push(`It's signed for ${offer.signed.payload.recipient}, not ${INTENTS_CONTRACT}.`);
  return out;
}

/** A wallet's or the chain's error, in plain words, saying whether anything was sent. */
export function walletError(e: unknown): string {
  const text = String((e as Error)?.message ?? e);
  if (/reject|cancel|denied|closed|User rejected/i.test(text))
    return "You closed the wallet without approving. Nothing was sent.";
  if (/TIMEOUT|NETWORK|Failed to fetch/i.test(text))
    return "A mainnet endpoint didn't answer. Check your connection and try again; the page re-reads before anything is sent.";
  if (/ERR_NOT_HOLDER/.test(text)) return "Your account doesn't hold this vault, on the contract or in NEAR Intents.";
  return text.length > 240 ? `${text.slice(0, 240)}…` : text;
}

/**
 * The vaults an account could list now: sealed, 0 signatures, and held by the account itself (not
 * yet in NEAR Intents). Newest first, as the vault list reads them.
 */
export function sellableBy(vaults: SealCheck[], accountId: string | null | undefined): SealCheck[] {
  if (!accountId) return [];
  return vaults.filter((v) => v.holder?.account === accountId && v.sealed === true && v.signaturesRequested === 0);
}

/** The first NEAR Intents trade of a Bearer vault, on mainnet: vault No. 2, sold sealed for 0.10 USDC. */
export const FIRST_SALE = {
  vault: "2",
  price: "0.10 USDC",
  tx: "https://nearblocks.io/txns/DAxnSqp52fm4qeoRgEmBU7zCsAHWbiWwuBqfRnFgtWBC",
};
