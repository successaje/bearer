"use client";

import { LINK_NEAR, holderOf as sdkHolderOf, moveVaultIntoLink as sdkMove, sendLinkTransactions as sdkSendLinkTransactions, type SendTx } from "@bearervault/sdk/link";
import { base58 } from "@scure/base";
import { BEARER_CONTRACT, NEAR_RPC } from "@/lib/config";
import { linkBalance, linkWallet, newLinkKey, parseLinkKey, type LinkKey } from "./bearer-link";
import { fetchSealedNote, noteCall, NOTE_DEPOSIT, SOCIAL_DB, sealNote } from "./sealed-note";

/**
 * Send as a link: a holder signed in with a wallet puts a sealed vault into a new Bearer link
 * (`/claim#<key>`, see bearer-link.ts) to send in any message. The link's key is made in the
 * browser and never leaves it, except in the link itself. The wallet signs two transactions in one
 * approval: NEAR to the link's account for its holder's fees, then the vault. An optional sealed
 * note (sealed-note.ts) is then written by the link's own account.
 */

const NEAR = 10n ** 24n;

/**
 * NEAR that goes into the link with the vault, for its holder's fees: enough to break the seal and
 * withdraw on every chain, or to pass it on. The same as the links minted by spike/bearer-links.ts.
 */
export { LINK_NEAR, type SendTx };
/** And for a sealed note: SocialDB's storage deposit, and the call's gas. */
export const NOTE_NEAR = NOTE_DEPOSIT + NEAR / 100n;

export const linkFunding = (withNote: boolean) => LINK_NEAR + (withNote ? NOTE_NEAR : 0n);

/**
 * The wallet's part, in order: fund the link's account, then hand it the vault, so the link never
 * holds the vault without NEAR for fees. Funding is left out once it has landed.
 */
export function sendLinkTransactions(o: { tokenId: string; link: string; funded: boolean; withNote: boolean; contract?: string }): SendTx[] {
  return sdkSendLinkTransactions({ tokenId: o.tokenId, link: o.link, funded: o.funded, funding: linkFunding(o.withNote), contract: o.contract ?? BEARER_CONTRACT });
}

/** Who holds a vault now, read from the contract's NEP-171 view. */
export const holderOf = (tokenId: string, contract = BEARER_CONTRACT, finality: "final" | "optimistic" = "optimistic") =>
  sdkHolderOf(NEAR_RPC, contract, tokenId, finality);

/**
 * Moves the vault from `from` into the link, finishing whatever an interruption left. `send` signs
 * and sends the transactions (the connected wallet, in the app). Resolves once the contract names
 * the link as the holder.
 */
export function moveVaultIntoLink(
  o: { tokenId: string; from: string; key: LinkKey; withNote: boolean; contract?: string },
  send: (txs: SendTx[]) => Promise<unknown>,
) {
  return sdkMove({ rpcUrl: NEAR_RPC, contract: o.contract ?? BEARER_CONTRACT, tokenId: o.tokenId, from: o.from, link: o.key.accountId, funding: linkFunding(o.withNote) }, send);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Whether a send or a pass-on can be forgotten: the vault is still with `from` at the newest block
 * and at the final one, read twice a few seconds apart, so no transfer into the link is landing.
 * Forgetting the link's key while one is would lose the vault (internal audit G1).
 */
export async function stillWith(tokenId: string, from: string) {
  for (let i = 0; i < 2; i++) {
    if (i) await sleep(3000);
    const [newest, final] = await Promise.all([holderOf(tokenId, BEARER_CONTRACT, "optimistic"), holderOf(tokenId, BEARER_CONTRACT, "final")]);
    if (newest !== from || final !== from) return false;
  }
  return true;
}

/**
 * The sealed note: encrypted here with the link's key, and written to SocialDB by the link's own
 * account, which pays for it from the NEAR that went with the vault. Skipped if the link already
 * has one (a retry after a reload).
 */
export async function writeLinkNote(key: LinkKey, tokenId: string, text: string) {
  if (await fetchSealedNote(key.accountId, tokenId)) return { written: false };
  const spendable = (await linkBalance(key.accountId, "optimistic"))?.spendable ?? 0n;
  if (spendable < NOTE_NEAR) throw new Error("The link doesn't have enough NEAR to keep a note.");
  const sealed = await sealNote(key.seed, tokenId, text);
  const { txHash } = await linkWallet(key).send(SOCIAL_DB, [noteCall(key.accountId, tokenId, sealed)]);
  return { written: true, txHash };
}

/* ---------- a send in progress: the link is kept in this browser before anything moves ---------- */

/**
 * The new link's seed, and the note to seal into it, kept in this browser (localStorage) from before
 * the wallet signs until the sender presses Done, so a wallet that redirects, a reload or a closed tab
 * can't lose the vault. One per vault.
 */
export interface PendingSend {
  tokenId: string;
  from: string;
  seed: string;
  note: string;
  startedAt: number;
}

const SEND_PREFIX = "bearer:send-link:";

export function newPendingSend(from: string, tokenId: string): PendingSend {
  return { tokenId, from, seed: base58.encode(newLinkKey().seed), note: "", startedAt: Date.now() };
}

export function pendingSend(tokenId: string): PendingSend | null {
  try {
    const raw = localStorage.getItem(SEND_PREFIX + tokenId);
    const p = raw ? (JSON.parse(raw) as PendingSend) : null;
    return p && p.tokenId === tokenId && parseLinkKey(p.seed) ? p : null;
  } catch {
    return null;
  }
}

/** Returns false if the browser won't keep it, so the caller doesn't move anything. */
export function savePendingSend(p: PendingSend) {
  try {
    localStorage.setItem(SEND_PREFIX + p.tokenId, JSON.stringify(p));
    return localStorage.getItem(SEND_PREFIX + p.tokenId) !== null;
  } catch {
    return false;
  }
}

export function clearPendingSend(tokenId: string) {
  try {
    localStorage.removeItem(SEND_PREFIX + tokenId);
  } catch {}
}
