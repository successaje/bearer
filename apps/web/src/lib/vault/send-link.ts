"use client";

import { base58 } from "@scure/base";
import { BEARER_CONTRACT, NEAR_RPC } from "@/lib/config";
import { linkBalance, linkWallet, newLinkKey, parseLinkKey, type LinkKey, type TxAction } from "./bearer-link";
import { fetchSealedNote, noteCall, NOTE_DEPOSIT, SOCIAL_DB, sealNote } from "./sealed-note";

/**
 * Send as a link: a holder signed in with a wallet puts a sealed vault into a new Bearer link
 * (`/claim#<key>`, see bearer-link.ts) to send in any message. The link's key is made in the
 * browser and never leaves it, except in the link itself. The wallet signs two transactions in one
 * approval: NEAR to the link's account for its holder's fees, then the vault. An optional sealed
 * note (sealed-note.ts) is then written by the link's own account.
 */

const NEAR = 10n ** 24n;
const TGAS = 10n ** 12n;

/**
 * NEAR that goes into the link with the vault, for its holder's fees: enough to break the seal and
 * withdraw on every chain, or to pass it on (a call's gas is taken up front; break_seal and a
 * Bitcoin withdrawal take about 0.12). The same as the links minted by spike/bearer-links.ts.
 */
export const LINK_NEAR = (2n * NEAR) / 10n;
/** And for a sealed note: SocialDB's storage deposit, and the call's gas. */
export const NOTE_NEAR = NOTE_DEPOSIT + NEAR / 100n;

export const linkFunding = (withNote: boolean) => LINK_NEAR + (withNote ? NOTE_NEAR : 0n);

export interface SendTx {
  receiverId: string;
  actions: TxAction[];
}

/**
 * The wallet's part, in order: fund the link's account, then hand it the vault, so the link never
 * holds the vault without NEAR for fees. Funding is left out once it has landed, so a retry after an
 * interruption only moves the vault.
 */
export function sendLinkTransactions(o: { tokenId: string; link: string; funded: boolean; withNote: boolean; contract?: string }): SendTx[] {
  const handOver: SendTx = {
    receiverId: o.contract ?? BEARER_CONTRACT,
    actions: [{ kind: "call", call: { methodName: "nft_transfer", args: { receiver_id: o.link, token_id: o.tokenId }, gas: 30n * TGAS, deposit: 1n } }],
  };
  return o.funded ? [handOver] : [{ receiverId: o.link, actions: [{ kind: "transfer", yocto: linkFunding(o.withNote) }] }, handOver];
}

/** Who holds a vault now, read from the contract's NEP-171 view. */
export async function holderOf(tokenId: string, contract = BEARER_CONTRACT, finality: "final" | "optimistic" = "optimistic"): Promise<string | null> {
  const res = await fetch(NEAR_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "query",
      params: {
        request_type: "call_function",
        finality,
        account_id: contract,
        method_name: "nft_token",
        args_base64: btoa(JSON.stringify({ token_id: tokenId })),
      },
    }),
  });
  const body = await res.json();
  if (body.error || body.result?.error) throw new Error(JSON.stringify(body.error ?? body.result.error));
  const token = JSON.parse(new TextDecoder().decode(Uint8Array.from(body.result.result as number[]))) as { owner_id: string } | null;
  return token?.owner_id ?? null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Moves the vault from `from` into the link, finishing whatever an interruption left: it checks who
 * holds the vault and whether the link is funded first. `send` signs and sends the transactions
 * (the connected wallet, in the app). Resolves once the contract names the link as the holder.
 */
export async function moveVaultIntoLink(
  o: { tokenId: string; from: string; key: LinkKey; withNote: boolean; contract?: string },
  send: (txs: SendTx[]) => Promise<unknown>,
) {
  const contract = o.contract ?? BEARER_CONTRACT;
  const holder = await holderOf(o.tokenId, contract);
  if (holder === o.key.accountId) return;
  if (holder !== o.from) throw new Error(`The vault isn't held by ${o.from} any more.`);
  const funded = (await linkBalance(o.key.accountId, "optimistic")) !== null;
  await send(sendLinkTransactions({ tokenId: o.tokenId, link: o.key.accountId, funded, withNote: o.withNote, contract }));
  for (let i = 0; i < 15; i++) {
    if ((await holderOf(o.tokenId, contract)) === o.key.accountId) return;
    await sleep(1000);
  }
  throw new Error("The wallet sent it, but the vault isn't in the link yet. Check again in a moment.");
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
