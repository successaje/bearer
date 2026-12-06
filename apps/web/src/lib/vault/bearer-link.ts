"use client";

import { accountBalance, keyWallet, newLinkKey, parseLinkKey, type LinkKey } from "@bearervault/sdk/link";
import { base58 } from "@scure/base";
import { NEAR_RPC } from "@/lib/config";

/**
 * A Bearer link, `/claim#<key>`, is a vault you can send in a message. The key is an ed25519 seed;
 * its NEAR implicit account (the public key in hex) holds the vault and a little NEAR for fees.
 * Whoever has the link controls that account, so the link is the vault, like cash. The key sits
 * after the `#`, which browsers never send to a server, and in this tab's sessionStorage while
 * the link is open. Handing the vault on moves it to another account, so an old copy of the link
 * is left with nothing.
 *
 * The keys and the signing are @bearervault/sdk/link's; this file binds them to the site's RPC and adds
 * what only a browser has: the open link in sessionStorage, and pass-ons kept in localStorage.
 */
export { newLinkKey, parseLinkKey, type LinkKey, type TxAction } from "@bearervault/sdk/link";

export const linkUrl = (key: LinkKey) => `${window.location.origin}/claim#${base58.encode(key.seed)}`;

export { shortAccount } from "./format";

/* ---------- this tab's open link ---------- */

const SESSION_KEY = "bearer:link";

export function storedLinkKey(): LinkKey | null {
  try {
    const s = sessionStorage.getItem(SESSION_KEY);
    return s ? parseLinkKey(s) : null;
  } catch {
    return null;
  }
}

export function storeLinkKey(key: LinkKey | null) {
  try {
    if (key) sessionStorage.setItem(SESSION_KEY, base58.encode(key.seed));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Blocked storage: the link lasts until the page reloads.
  }
}

/* ---------- passing a vault on: the new link is saved before anything moves ---------- */

/**
 * A pass-on in progress: the new link's seed, kept in this browser (localStorage) from before
 * the first transaction until the holder presses Done, so a reload, a closed tab or a crash
 * halfway can't lose the vault. Keyed by the old link's account.
 */
export interface PendingPass {
  from: string;
  tokenId: string;
  seed: string;
  startedAt: number;
}

const PASS_PREFIX = "bearer:pass-on:";

export function newPendingPass(from: string, tokenId: string): PendingPass {
  return { from, tokenId, seed: base58.encode(newLinkKey().seed), startedAt: Date.now() };
}

export function pendingPasses(): PendingPass[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PASS_PREFIX))
      .map((k) => JSON.parse(localStorage.getItem(k) as string) as PendingPass)
      .filter((p) => p && parseLinkKey(p.seed))
      .sort((a, b) => b.startedAt - a.startedAt);
  } catch {
    return [];
  }
}

/** Returns false if the browser won't keep it, so the caller doesn't move anything. */
export function savePendingPass(p: PendingPass) {
  try {
    localStorage.setItem(PASS_PREFIX + p.from, JSON.stringify(p));
    return localStorage.getItem(PASS_PREFIX + p.from) !== null;
  } catch {
    return false;
  }
}

export function clearPendingPass(from: string) {
  try {
    localStorage.removeItem(PASS_PREFIX + from);
  } catch {}
}

/* ---------- signing NEAR transactions with the link's key ---------- */

/** What the link's account holds in NEAR: its balance, and the part storage doesn't keep. */
export const linkBalance = (accountId: string, finality: "final" | "optimistic" = "final") => accountBalance(NEAR_RPC, accountId, finality);

/** The link's key as a wallet: builds, signs and sends each transaction in the browser. */
export const linkWallet = (key: LinkKey) => keyWallet(key, NEAR_RPC);
