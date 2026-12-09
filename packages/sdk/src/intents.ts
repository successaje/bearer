/**
 * Selling a sealed vault through NEAR Intents: the Verifier contract (`intents.near`, mainnet only)
 * holds the vault while it's for sale, and swaps it for a fungible token such as USDC in one
 * atomic settlement. Neither side can end up with both, or with neither.
 *
 * Why it works with no new contract:
 * - A vault is a NEP-171 token, and the Verifier takes NEP-171 deposits (`nft_on_transfer`). It
 *   credits the depositor's Intents account with `nep171:<vault contract>:<vault number>`.
 * - Bearer's transfer gate lets only sealed vaults move, so only sealed vaults can ever be
 *   deposited. While one is inside, its holder on the Bearer contract is `intents.near`, which never
 *   breaks a seal. So a buyer checks the same live facts as anywhere else: sealed, 0 signatures ever.
 * - A sale is two signed `token_diff` intents, the seller's and the buyer's, which anyone can submit
 *   together in one `execute_intents` call. The Verifier runs both and reverts the whole call
 *   unless every token balances.
 *
 * Read against the Verifier's source (github.com/near/intents): `TokenId` and `nep171.rs` in
 * `crates/primitives/token-id`, `TokenDiff` and its fee closure in
 * `contracts/defuse/core/src/intents/token_diff.rs`, NEP-413 in `crates/signatures/nep413`.
 * Pure functions only: no network, no keys. Callers sign with a wallet (NEP-413 `signMessage`) or
 * with a key they hold.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { base58, base64 } from "@scure/base";
import type { FunctionCall } from "./testnet/client";

/** The Verifier on NEAR mainnet. It has no testnet deployment. */
export const INTENTS_CONTRACT = "intents.near";
/** Circle's native USDC on NEAR mainnet (6 decimals). */
export const USDC_MAINNET = "17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1";
export const USDC_DECIMALS = 6;

const TGAS = 10n ** 12n;
const ONE_YOCTO = 1n;
/** Fees are in pips: millionths. 1 pip is 0.0001%. */
export const PIPS_MAX = 1_000_000n;

/* ---------- token ids, as the Verifier writes them ---------- */

export const nftTokenId = (contract: string, tokenId: string) => `nep171:${contract}:${tokenId}`;
export const ftTokenId = (contract: string) => `nep141:${contract}`;

/* ---------- the fee ---------- */

function checkFee(feePips: bigint) {
  if (feePips < 0n || feePips >= PIPS_MAX) throw new Error(`ERR_FEE: ${feePips} pips`);
}

/**
 * What the seller receives when the buyer gives `debit` of a fungible token. The Verifier takes its
 * fee only from what's given, rounding in its own favour:
 * `TokenDiff::supply_delta` is ceil(−debit × (1e6 − fee) / 1e6), and the seller's side is its negation.
 */
export function sellerCredit(debit: bigint, feePips: bigint): bigint {
  checkFee(feePips);
  if (debit < 0n) throw new Error("ERR_NEGATIVE");
  return (debit * (PIPS_MAX - feePips)) / PIPS_MAX;
}

/**
 * The least the buyer must give for the seller to receive exactly `price`: ceil(price × 1e6 /
 * (1e6 − fee)), as `TokenDiff::closure_delta` computes it. `sellerCredit` of the result is exactly
 * `price`, because the seller's credit rises by at most 1 for each unit the buyer adds.
 */
export function buyerDebit(price: bigint, feePips: bigint): bigint {
  checkFee(feePips);
  if (price < 0n) throw new Error("ERR_NEGATIVE");
  const den = PIPS_MAX - feePips;
  return (price * PIPS_MAX + den - 1n) / den;
}

/* ---------- a sale: two token_diff intents ---------- */

export interface TokenDiffIntent {
  intent: "token_diff";
  /** Token id → signed amount, as a decimal string. */
  diff: Record<string, string>;
}

export interface VaultSale {
  /** The Bearer contract the vault lives on, such as `bearer.<owner>.near`. */
  vaultContract: string;
  tokenId: string;
  /** The fungible token paid, such as USDC_MAINNET. */
  payToken: string;
  /** What the seller receives, in the token's smallest unit. */
  price: bigint;
  /** The Verifier's current fee (its `fee` view), in pips. Vaults pay none: NFTs are exempt. */
  feePips: bigint;
}

/**
 * The seller gives the vault and gets `price`; the buyer gets the vault and gives `buyerPays`,
 * which covers the Verifier's fee on the payment. Executed together, every token balances.
 */
export function vaultSaleIntents(s: VaultSale): { seller: TokenDiffIntent; buyer: TokenDiffIntent; buyerPays: bigint } {
  if (s.price <= 0n) throw new Error("ERR_PRICE");
  const vault = nftTokenId(s.vaultContract, s.tokenId);
  const pay = ftTokenId(s.payToken);
  const buyerPays = buyerDebit(s.price, s.feePips);
  return {
    seller: { intent: "token_diff", diff: { [vault]: "-1", [pay]: s.price.toString() } },
    buyer: { intent: "token_diff", diff: { [vault]: "1", [pay]: `-${buyerPays}` } },
    buyerPays,
  };
}

/* ---------- signing: NEP-413 ---------- */

/** RFC 3339, to the second: the Verifier reads `deadline` as a UTC timestamp. */
export const intentDeadline = (at: Date) => at.toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * The NEP-413 `message` the Verifier reads as `Nep413DefuseMessage`: who signs, until when, and
 * the intents. The wallet shows this text and signs it with `intents.near` as the recipient.
 */
export function intentMessage(signerId: string, deadline: Date, intents: object[]): string {
  return JSON.stringify({ signer_id: signerId, deadline: intentDeadline(deadline), intents });
}

/** Nonces starting with these bytes get the Verifier's versioned (salted, expiring) checks. */
const VERSIONED_NONCE_PREFIX = [0x56, 0x28, 0xf6, 0xc6];

/** 32 random bytes the Verifier marks used, so a signed intent runs at most once. */
export function newIntentNonce(random: (bytes: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)): Uint8Array {
  for (;;) {
    const nonce = random(new Uint8Array(32));
    if (!VERSIONED_NONCE_PREFIX.every((b, i) => nonce[i] === b)) return nonce;
  }
}

/** 2^31 + 413: NEP-461's prefix, so a signed message can never be a valid transaction. */
const NEP413_TAG = 2 ** 31 + 413;

function borshString(s: string) {
  const bytes = new TextEncoder().encode(s);
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length, true);
  out.set(bytes, 4);
  return out;
}

/** What an ed25519 key signs for NEP-413: SHA-256 of the tag and the Borsh-encoded payload (no callback URL). */
export function nep413Hash(message: string, nonce: Uint8Array, recipient: string): Uint8Array {
  if (nonce.length !== 32) throw new Error("ERR_NONCE_LENGTH");
  const tag = new Uint8Array(4);
  new DataView(tag.buffer).setUint32(0, NEP413_TAG, true);
  const parts = [tag, borshString(message), nonce, borshString(recipient), new Uint8Array([0])];
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  return sha256(bytes);
}

/** A signed intent in the Verifier's `MultiPayload` form, standard `nep413`. */
export interface SignedNep413Intent {
  standard: "nep413";
  payload: { message: string; nonce: string; recipient: string };
  public_key: string;
  signature: string;
}

const ed25519Text = (bytes: Uint8Array) => `ed25519:${base58.encode(bytes)}`;

/** Wallets return NEP-413 signatures in base64; keys and some wallets use base58 or `ed25519:`. */
export function decodeEd25519(value: string | Uint8Array, length: 32 | 64): Uint8Array {
  if (typeof value !== "string") {
    if (value.length !== length) throw new Error("ERR_KEY_OR_SIGNATURE_LENGTH");
    return value;
  }
  const raw = value.includes(":") ? value.slice(value.indexOf(":") + 1) : value;
  for (const decode of [base58.decode, base64.decode]) {
    try {
      const b = decode(raw);
      if (b.length === length) return b;
    } catch {}
  }
  throw new Error("ERR_KEY_OR_SIGNATURE_FORMAT");
}

export function signedNep413(o: {
  message: string;
  nonce: Uint8Array;
  recipient?: string;
  publicKey: string | Uint8Array;
  signature: string | Uint8Array;
}): SignedNep413Intent {
  return {
    standard: "nep413",
    payload: { message: o.message, nonce: base64.encode(o.nonce), recipient: o.recipient ?? INTENTS_CONTRACT },
    public_key: ed25519Text(decodeEd25519(o.publicKey, 32)),
    signature: ed25519Text(decodeEd25519(o.signature, 64)),
  };
}

/* ---------- the NEAR calls around a sale ---------- */

/**
 * The seller puts the vault in their Intents account: `nft_transfer_call` on the Bearer contract.
 * An empty `msg` credits the caller; Bearer refuses unless the vault is sealed. `verifier` is the
 * Verifier's account: `intents.near`, or a copy in a sandbox.
 */
export function depositVaultCall(tokenId: string, creditTo?: string, verifier = INTENTS_CONTRACT): FunctionCall {
  return {
    methodName: "nft_transfer_call",
    args: { receiver_id: verifier, token_id: tokenId, msg: creditTo ?? "" },
    gas: 100n * TGAS,
    deposit: ONE_YOCTO,
  };
}

/** The buyer puts the payment in their Intents account: `ft_transfer_call` on the token's contract. */
export function depositFtCall(amount: bigint, creditTo?: string, verifier = INTENTS_CONTRACT): FunctionCall {
  return {
    methodName: "ft_transfer_call",
    args: { receiver_id: verifier, amount: amount.toString(), msg: creditTo ?? "" },
    gas: 100n * TGAS,
    deposit: ONE_YOCTO,
  };
}

/**
 * A named account's key must be added to the Verifier before it can sign intents (implicit
 * accounts, such as a Bearer link's, are accepted with their own key). On `intents.near`.
 */
export function addPublicKeyCall(publicKey: string | Uint8Array): FunctionCall {
  return { methodName: "add_public_key", args: { public_key: ed25519Text(decodeEd25519(publicKey, 32)) }, gas: 10n * TGAS, deposit: ONE_YOCTO };
}

/** Both signed intents, in one call to `intents.near`. Anyone can send it; the sender pays the gas. */
export function executeIntentsCall(signed: SignedNep413Intent[]): FunctionCall {
  return { methodName: "execute_intents", args: { signed }, gas: 150n * TGAS, deposit: 0n };
}

/** The buyer takes the vault out of Intents to their own account: `nft_withdraw` on `intents.near`. */
export function withdrawVaultCall(vaultContract: string, tokenId: string, receiverId: string): FunctionCall {
  return { methodName: "nft_withdraw", args: { token: vaultContract, receiver_id: receiverId, token_id: tokenId }, gas: 100n * TGAS, deposit: ONE_YOCTO };
}

/**
 * The seller takes the payment out of Intents: `ft_withdraw` on `intents.near`. The receiver must be
 * registered with the token's contract first (`ftStorageDepositCall`), or the token refuses it.
 */
export function ftWithdrawCall(token: string, receiverId: string, amount: bigint): FunctionCall {
  return { methodName: "ft_withdraw", args: { token, receiver_id: receiverId, amount: amount.toString() }, gas: 100n * TGAS, deposit: ONE_YOCTO };
}

/** Registers an account with a fungible token's contract (NEP-145), on the token's contract. */
export function ftStorageDepositCall(accountId: string, deposit: bigint): FunctionCall {
  return { methodName: "storage_deposit", args: { account_id: accountId, registration_only: true }, gas: 30n * TGAS, deposit };
}
