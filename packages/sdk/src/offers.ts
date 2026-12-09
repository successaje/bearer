/**
 * Offers to sell a sealed vault through NEAR Intents, for sites and wallets (docs/INTENTS_SALE.md).
 *
 * An offer is the seller's half of a sale: one `token_diff` (the vault −1, the payment +price),
 * signed as NEP-413 for the Verifier, with a deadline and a nonce. The seller publishes it under
 * their own account in NEAR's SocialDB. A buyer who finds one checks it (`checkOffer`), signs their
 * own half, asks the Verifier to simulate both (`simulateSale`), and sends both in one
 * `execute_intents` (`saleCall`). The seller cancels by burning the offer's nonce (`cancelToSign`).
 *
 * Nothing here trusts where an offer came from. `checkOffer` reads every fact from the chain: the
 * signature and its key, the nonce, the deadline, the vault in the seller's Intents balance, and
 * the vault's seal on the Bearer contract.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { base64, hex } from "@scure/base";
import {
  INTENTS_CONTRACT,
  USDC_MAINNET,
  decodeEd25519,
  executeIntentsCall,
  ftTokenId,
  intentDeadline,
  intentMessage,
  nep413Hash,
  newIntentNonce,
  nftTokenId,
  signedNep413,
  vaultSaleIntents,
  type SignedNep413Intent,
} from "./intents";
import { checkSeal, type SealCheck } from "./seal";
import type { FunctionCall } from "./testnet/client";
import { NETWORKS } from "./testnet/config";
import { NearRpc } from "./testnet/rpc";

/** NEAR's SocialDB on mainnet, where sellers publish offers under their own accounts. */
export const SOCIAL_DB_MAINNET = "social.near";
/** The longest an offer may stay open. A cancel burns its nonce; expiry is the backstop. */
export const MAX_OFFER_DAYS = 7;
/** How long a buyer's half stays valid: long enough to simulate and send, no longer. */
export const BUYER_HALF_MINUTES = 10;

const TGAS = 10n ** 12n;
const DAY_MS = 86_400_000;
const isImplicit = (a: string) => /^[0-9a-f]{64}$/.test(a);
const isAccount = (a: unknown): a is string =>
  typeof a === "string" && a.length >= 2 && a.length <= 64 && /^(([a-z\d]+[-_])*[a-z\d]+\.)*([a-z\d]+[-_])*[a-z\d]+$/.test(a);

/** A seller's published offer: the terms in plain fields, and the signed half they must match. */
export interface VaultOffer {
  version: 1;
  seller: string;
  /** The Bearer contract, `bearervault.near` on mainnet. */
  vaultContract: string;
  tokenId: string;
  /** The fungible token paid, such as USDC_MAINNET. */
  payToken: string;
  /** What the seller receives, in the token's smallest unit. */
  price: string;
  /** RFC 3339, to the second, as in the signed message. */
  deadline: string;
  /** The seller's half, ready for `execute_intents`. */
  signed: SignedNep413Intent;
}

/** What a wallet's NEP-413 `signMessage` is asked to sign. */
export interface ToSign {
  message: string;
  nonce: Uint8Array;
  recipient: string;
}

/* ---------- the seller ---------- */

/**
 * What the seller's wallet signs to make an offer, and the offer's terms. The deadline must be in
 * the future and at most MAX_OFFER_DAYS away. Then `completeOffer` with the wallet's answer.
 */
export function offerToSign(o: {
  seller: string;
  tokenId: string;
  price: bigint;
  deadline: Date;
  vaultContract?: string;
  payToken?: string;
  verifier?: string;
  nonce?: Uint8Array;
  now?: Date;
}): ToSign & { terms: Omit<VaultOffer, "signed"> } {
  const now = o.now ?? new Date();
  if (!isAccount(o.seller)) throw new Error(`ERR_SELLER: "${String(o.seller).slice(0, 64)}" isn't a NEAR account id.`);
  if (!/^\d{1,12}$/.test(o.tokenId)) throw new Error("ERR_VAULT: not a vault number.");
  if (o.deadline.getTime() <= now.getTime()) throw new Error("ERR_DEADLINE: the deadline has passed.");
  if (o.deadline.getTime() - now.getTime() > MAX_OFFER_DAYS * DAY_MS) throw new Error(`ERR_DEADLINE: an offer stays open at most ${MAX_OFFER_DAYS} days.`);
  const vaultContract = o.vaultContract ?? NETWORKS.mainnet.contractId;
  const payToken = o.payToken ?? USDC_MAINNET;
  // The seller's half doesn't depend on the fee: the buyer's half covers it.
  const { seller } = vaultSaleIntents({ vaultContract, tokenId: o.tokenId, payToken, price: o.price, feePips: 0n });
  const deadline = intentDeadline(o.deadline);
  return {
    message: intentMessage(o.seller, o.deadline, [seller]),
    nonce: o.nonce ?? newIntentNonce(),
    recipient: o.verifier ?? INTENTS_CONTRACT,
    terms: { version: 1, seller: o.seller, vaultContract, tokenId: o.tokenId, payToken, price: o.price.toString(), deadline },
  };
}

/** The offer, once the seller's wallet has signed: `publicKey` and `signature` as the wallet returns them. */
export function completeOffer(toSign: ReturnType<typeof offerToSign>, signed: { publicKey: string | Uint8Array; signature: string | Uint8Array }): VaultOffer {
  return { ...toSign.terms, signed: signedNep413({ message: toSign.message, nonce: toSign.nonce, recipient: toSign.recipient, ...signed }) };
}

/* ---------- reading an offer without trusting it ---------- */

/** An offer from JSON or an object, or null if it isn't one. Checks the shape only; `offerProblems` checks the rest. */
export function parseOffer(value: unknown): VaultOffer | null {
  let v = value;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const s = o.signed as Record<string, unknown> | undefined;
  const p = s?.payload as Record<string, unknown> | undefined;
  const ok =
    o.version === 1 &&
    isAccount(o.seller) &&
    isAccount(o.vaultContract) &&
    typeof o.tokenId === "string" &&
    /^\d{1,12}$/.test(o.tokenId) &&
    isAccount(o.payToken) &&
    typeof o.price === "string" &&
    /^[1-9]\d{0,38}$/.test(o.price) &&
    typeof o.deadline === "string" &&
    !Number.isNaN(Date.parse(o.deadline)) &&
    s?.standard === "nep413" &&
    typeof s.public_key === "string" &&
    typeof s.signature === "string" &&
    typeof p?.message === "string" &&
    p.message.length <= 4096 &&
    typeof p.nonce === "string" &&
    typeof p.recipient === "string";
  if (!ok) return null;
  return {
    version: 1,
    seller: o.seller as string,
    vaultContract: o.vaultContract as string,
    tokenId: o.tokenId as string,
    payToken: o.payToken as string,
    price: o.price as string,
    deadline: o.deadline as string,
    signed: {
      standard: "nep413",
      payload: { message: p!.message as string, nonce: p!.nonce as string, recipient: p!.recipient as string },
      public_key: s!.public_key as string,
      signature: s!.signature as string,
    },
  };
}

/**
 * Everything that can be checked without the chain: the signature, and that the signed message says
 * exactly what the plain fields say (so a page can't show one price while the offer signs another).
 * Empty means none found.
 */
export function offerProblems(offer: VaultOffer, o: { verifier?: string; now?: Date } = {}): string[] {
  const problems: string[] = [];
  const verifier = o.verifier ?? INTENTS_CONTRACT;
  const { message, nonce, recipient } = offer.signed.payload;
  let nonceBytes: Uint8Array | null = null;
  try {
    nonceBytes = base64.decode(nonce);
    if (nonceBytes.length !== 32) throw new Error();
  } catch {
    problems.push("Its nonce isn't 32 bytes of base64.");
    nonceBytes = null;
  }
  if (recipient !== verifier) problems.push(`It's signed for ${recipient}, not ${verifier}.`);
  if (nonceBytes) {
    try {
      const key = decodeEd25519(offer.signed.public_key, 32);
      const sig = decodeEd25519(offer.signed.signature, 64);
      if (!ed25519.verify(sig, nep413Hash(message, nonceBytes, recipient), key)) problems.push("Its signature doesn't verify.");
    } catch {
      problems.push("Its key or signature isn't a valid ed25519 one.");
    }
  }
  let signedTerms: { signer_id?: unknown; deadline?: unknown; intents?: unknown } = {};
  try {
    signedTerms = JSON.parse(message);
  } catch {
    problems.push("Its signed message isn't JSON.");
  }
  if (signedTerms.signer_id !== offer.seller) problems.push("It's signed for another account than the seller it names.");
  if (signedTerms.deadline !== offer.deadline) problems.push("Its signed deadline isn't the one it shows.");
  const expected = [{ intent: "token_diff", diff: { [nftTokenId(offer.vaultContract, offer.tokenId)]: "-1", [ftTokenId(offer.payToken)]: offer.price } }];
  if (JSON.stringify(signedTerms.intents) !== JSON.stringify(expected)) {
    problems.push("What it signs isn't the sale it shows: this vault for this price, and nothing else.");
  }
  const deadline = Date.parse(offer.deadline);
  if (!(deadline > (o.now ?? new Date()).getTime())) problems.push("It has expired.");
  return problems;
}

/* ---------- the buyer's check ---------- */

export interface OfferCheck {
  /** True only when no problem was found: safe to sign the buyer's half. */
  buyable: boolean;
  /** Why not, in plain words; empty when buyable. */
  problems: string[];
  /** The Verifier's fee in pips, and what the buyer pays with it; null if it couldn't be read. */
  feePips: bigint | null;
  buyerPays: bigint | null;
  /** The vault's seal check, read live. */
  seal: SealCheck | null;
}

export interface OfferCheckOptions {
  /** NEAR RPC. Default: mainnet's. */
  rpcUrl?: string;
  /** The Verifier. Default `intents.near`. */
  verifier?: string;
  /** Read the coins at the vault's addresses too. Default true. */
  contents?: boolean;
  now?: Date;
}

/**
 * The checks a buyer runs before signing (docs/INTENTS_SALE.md): the offer is genuine and current,
 * the seller holds the vault in Intents, and the vault is sealed with 0 signatures on a locked
 * contract. Never throws for an offer that fails: the reasons come back as `problems`.
 */
export async function checkOffer(offer: VaultOffer, o: OfferCheckOptions = {}): Promise<OfferCheck> {
  const verifier = o.verifier ?? INTENTS_CONTRACT;
  const rpcUrl = o.rpcUrl ?? NETWORKS.mainnet.endpoints.near;
  const near = new NearRpc(rpcUrl);
  const problems = offerProblems(offer, { verifier, now: o.now });
  const read = <T>(p: Promise<T>) => p.then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e: String((e as Error)?.message ?? e).slice(0, 160) }));

  const [keys, used, held, fee, seal] = await Promise.all([
    read(near.view<string[]>(verifier, "public_keys_of", { account_id: offer.seller })),
    read(near.view<boolean>(verifier, "is_nonce_used", { account_id: offer.seller, nonce: offer.signed.payload.nonce })),
    read(near.view<string>(verifier, "mt_balance_of", { account_id: offer.seller, token_id: nftTokenId(offer.vaultContract, offer.tokenId) })),
    read(near.view<number>(verifier, "fee")),
    read(
      checkSeal(offer.tokenId, {
        network: "mainnet",
        contractId: offer.vaultContract,
        endpoints: { near: rpcUrl },
        contents: o.contents !== false,
        holdingContracts: { [verifier]: { kind: "intents", label: "NEAR Intents' Verifier, holding it in the seller's Intents balance" } },
        siteUrl: null,
      }),
    ),
  ]);

  // The key: one the Verifier lists for the seller, or an implicit account's own key.
  const signedKey = (() => {
    try {
      return decodeEd25519(offer.signed.public_key, 32);
    } catch {
      return null;
    }
  })();
  if (!keys.ok) problems.push(`Couldn't read the seller's keys on ${verifier}: ${keys.e}`);
  else if (signedKey) {
    const listed = keys.v.some((k) => {
      try {
        return hex.encode(decodeEd25519(k, 32)) === hex.encode(signedKey);
      } catch {
        return false;
      }
    });
    const ownImplicitKey = isImplicit(offer.seller) && hex.encode(signedKey) === offer.seller;
    if (!listed && !ownImplicitKey) problems.push(`The key it's signed with isn't one ${offer.seller} has registered with ${verifier}.`);
  }
  if (!used.ok) problems.push(`Couldn't read whether its nonce is used: ${used.e}`);
  else if (used.v) problems.push("It's been used or cancelled: its nonce is spent.");
  if (!held.ok) problems.push(`Couldn't read the seller's Intents balance: ${held.e}`);
  else if (held.v !== "1") problems.push(`${offer.seller} doesn't hold vault No. ${offer.tokenId} in NEAR Intents.`);

  let sealCheck: SealCheck | null = null;
  if (!seal.ok) problems.push(`Couldn't check the vault's seal: ${seal.e}`);
  else {
    sealCheck = seal.v;
    const c = seal.v;
    if (c.exists !== true) problems.push(`There's no vault No. ${offer.tokenId} on ${offer.vaultContract}, or it couldn't be read.`);
    else {
      if (c.sealed !== true) problems.push("The vault isn't sealed.");
      if (c.signaturesRequested !== 0) problems.push(`${c.signaturesRequested} signatures were requested for the vault.`);
      if (c.contractLocked !== true) problems.push(`${offer.vaultContract} isn't locked, or that couldn't be read.`);
      if (c.holder?.account !== verifier) problems.push(`The vault isn't in NEAR Intents: ${c.holder?.account ?? "nobody"} holds it.`);
    }
  }

  let feePips: bigint | null = null;
  let buyerPays: bigint | null = null;
  if (!fee.ok) problems.push(`Couldn't read the Verifier's fee: ${fee.e}`);
  else {
    feePips = BigInt(fee.v);
    buyerPays = vaultSaleIntents({ vaultContract: offer.vaultContract, tokenId: offer.tokenId, payToken: offer.payToken, price: BigInt(offer.price), feePips }).buyerPays;
  }
  return { buyable: problems.length === 0, problems, feePips, buyerPays, seal: sealCheck };
}

/* ---------- the buyer's half, and the sale ---------- */

/** What the buyer's wallet signs: the vault +1 and the payment −(price + fee), valid for minutes. */
export function buyerHalfToSign(
  offer: VaultOffer,
  o: { buyer: string; feePips: bigint; verifier?: string; nonce?: Uint8Array; now?: Date },
): ToSign & { buyerPays: bigint } {
  if (!isAccount(o.buyer)) throw new Error("ERR_BUYER: not a NEAR account id.");
  if (o.buyer === offer.seller) throw new Error("ERR_BUYER: the seller can't buy their own offer.");
  const sale = vaultSaleIntents({ vaultContract: offer.vaultContract, tokenId: offer.tokenId, payToken: offer.payToken, price: BigInt(offer.price), feePips: o.feePips });
  const deadline = new Date((o.now ?? new Date()).getTime() + BUYER_HALF_MINUTES * 60_000);
  return { message: intentMessage(o.buyer, deadline, [sale.buyer]), nonce: o.nonce ?? newIntentNonce(), recipient: o.verifier ?? INTENTS_CONTRACT, buyerPays: sale.buyerPays };
}

/** A message signed by a wallet, in the form the Verifier takes: the buyer's half, or a cancel. */
export function completeSigned(toSign: ToSign, signed: { publicKey: string | Uint8Array; signature: string | Uint8Array }): SignedNep413Intent {
  return signedNep413({ message: toSign.message, nonce: toSign.nonce, recipient: toSign.recipient, ...signed });
}

/** The buyer's half, once their wallet has signed `buyerHalfToSign`. */
export const completeBuyerHalf = completeSigned;
/** The cancel, once the seller's wallet has signed `cancelToSign`. */
export const completeCancel = completeSigned;

/**
 * Asks the Verifier to run both halves without committing them, against the newest state: a buyer
 * about to pay needs to see a cancel or a sale that landed a moment ago, which a final block may
 * not include yet. Never throws: a refusal comes back as `error`.
 *
 * Two kinds of refusal: the Verifier panics (a used nonce, a bad signature, a missing balance), or
 * it answers with `invariant_violated`, meaning the two halves don't balance. Both are failures.
 */
export async function simulateSale(
  offer: VaultOffer,
  buyerHalf: SignedNep413Intent,
  o: { rpcUrl?: string; verifier?: string } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const near = new NearRpc(o.rpcUrl ?? NETWORKS.mainnet.endpoints.near);
  try {
    const out = await near.view<{ invariant_violated?: unknown } | null>(
      o.verifier ?? INTENTS_CONTRACT,
      "simulate_intents",
      { signed: [offer.signed, buyerHalf] },
      "optimistic",
    );
    if (out && out.invariant_violated != null) {
      return { ok: false, error: `The two halves don't balance: ${JSON.stringify(out.invariant_violated).slice(0, 240)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) };
  }
}

/** The sale itself, on the Verifier: both halves in one `execute_intents`, sent by the buyer's wallet. */
export const saleCall = (offer: VaultOffer, buyerHalf: SignedNep413Intent): FunctionCall => executeIntentsCall([offer.signed, buyerHalf]);

/* ---------- cancelling ---------- */

/**
 * What the seller signs to cancel an offer: a message with the offer's own nonce and no intents.
 * Executed (`cancelCall`), it marks the nonce used, so the offer can never settle, even if the vault
 * is withdrawn and deposited again. Proven against the Verifier's own wasm in
 * contracts/tests/intents.test.ts.
 */
export function cancelToSign(offer: VaultOffer, o: { now?: Date } = {}): ToSign {
  const deadline = new Date((o.now ?? new Date()).getTime() + BUYER_HALF_MINUTES * 60_000);
  return { message: intentMessage(offer.seller, deadline, []), nonce: base64.decode(offer.signed.payload.nonce), recipient: offer.signed.payload.recipient };
}

/** The cancel, on the Verifier, sent by the seller's wallet. */
export const cancelCall = (signedCancel: SignedNep413Intent): FunctionCall => executeIntentsCall([signedCancel]);

/* ---------- publishing in SocialDB ---------- */

/** Where an offer lives: `<seller>/bearer/offers/<vault>`, one per vault per seller. */
export const offerKey = (seller: string, tokenId: string) => `${seller}/bearer/offers/${tokenId}`;

/** SocialDB's storage deposit for an offer: its bytes at NEAR's storage price, with room to spare. */
export const offerStorageDeposit = (offer: VaultOffer) => BigInt(JSON.stringify(offer).length + 512) * 10n ** 19n;

/** The seller publishes the offer under their own account: `set` on SocialDB. */
export function publishOfferCall(offer: VaultOffer): FunctionCall {
  return {
    methodName: "set",
    args: { data: { [offer.seller]: { bearer: { offers: { [offer.tokenId]: JSON.stringify(offer) } } } } },
    gas: 30n * TGAS,
    deposit: offerStorageDeposit(offer),
  };
}

/** The seller removes a published offer (after cancelling it): `set` to null on SocialDB. */
export function removeOfferCall(seller: string, tokenId: string): FunctionCall {
  return { methodName: "set", args: { data: { [seller]: { bearer: { offers: { [tokenId]: null } } } } }, gas: 30n * TGAS, deposit: 0n };
}

/**
 * The vaults NEAR Intents holds on the Bearer contract, each with the account that deposited it,
 * read from the vault's custody log: the holder just before the Verifier. That depositor is who can
 * have published an offer for it.
 *
 * Why not search SocialDB for every account's `bearer/offers` with a wildcard: on mainnet that read
 * scans every SocialDB account and runs out of gas (found 9 Dec 2026). Asking Bearer's own contract which vaults the
 * Verifier holds, then reading exactly those keys, costs one call per vault.
 *
 * Limit: a vault bought inside Intents and listed again without leaving it still shows its first
 * depositor, so the new owner's offer isn't found. Selling from the site takes the vault out to
 * the buyer by default.
 */
export async function listedVaults(o: { rpcUrl?: string; vaultContract?: string; verifier?: string; limit?: number } = {}): Promise<{ tokenId: string; depositor: string }[]> {
  const near = new NearRpc(o.rpcUrl ?? NETWORKS.mainnet.endpoints.near);
  const vaultContract = o.vaultContract ?? NETWORKS.mainnet.contractId;
  const verifier = o.verifier ?? INTENTS_CONTRACT;
  const tokens = await near.view<{ token_id: string }[]>(vaultContract, "nft_tokens_for_owner", {
    account_id: verifier,
    from_index: "0",
    limit: Math.min(Math.max(1, o.limit ?? 100), 100),
  });
  const out: { tokenId: string; depositor: string }[] = [];
  for (const t of tokens) {
    const v = await near.view<{ custody: { account_id: string }[] } | null>(vaultContract, "vault", { token_id: t.token_id });
    const custody = v?.custody ?? [];
    let i = custody.length - 1;
    while (i >= 0 && custody[i].account_id !== verifier) i--;
    const depositor = i > 0 ? custody[i - 1].account_id : null;
    if (depositor) out.push({ tokenId: t.token_id, depositor });
  }
  return out;
}

/**
 * The offers published for vaults now in NEAR Intents, parsed but not yet checked: each must still
 * pass `checkOffer`. An entry is kept only if it names the account and vault it's stored under.
 */
export async function readOffers(o: { rpcUrl?: string; socialDb?: string; vaultContract?: string; verifier?: string } = {}): Promise<VaultOffer[]> {
  const listed = await listedVaults(o);
  if (!listed.length) return [];
  const near = new NearRpc(o.rpcUrl ?? NETWORKS.mainnet.endpoints.near);
  const data = await near.view<Record<string, { bearer?: { offers?: Record<string, unknown> } }>>(o.socialDb ?? SOCIAL_DB_MAINNET, "get", {
    keys: listed.map((l) => offerKey(l.depositor, l.tokenId)),
  });
  const out: VaultOffer[] = [];
  for (const { tokenId, depositor } of listed) {
    const offer = parseOffer(data?.[depositor]?.bearer?.offers?.[tokenId]);
    if (offer && offer.seller === depositor && offer.tokenId === tokenId) out.push(offer);
  }
  return out;
}

/* ---------- getting paid ---------- */

/**
 * What an account must deposit with a fungible token's contract before it can receive the token
 * (NEP-145), or 0 if it's already registered. The seller needs this before `ftWithdrawCall`.
 */
export async function ftStorageNeeded(o: { token: string; accountId: string; rpcUrl?: string }): Promise<bigint> {
  const near = new NearRpc(o.rpcUrl ?? NETWORKS.mainnet.endpoints.near);
  const balance = await near.view<{ total: string } | null>(o.token, "storage_balance_of", { account_id: o.accountId });
  if (balance) return 0n;
  const bounds = await near.view<{ min: string }>(o.token, "storage_balance_bounds");
  return BigInt(bounds.min);
}
