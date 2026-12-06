/**
 * A sealed note: a message that travels with a vault sent as a Bearer link, readable only by whoever
 * holds the link. Nobody else can read it: not Bearer, not NEAR's indexers, not anyone reading the
 * chain.
 *
 * - **Encrypted in the browser.** AES-256-GCM, with a key derived (HKDF-SHA256) from the link's own
 *   secret and the vault's number. The plain text never leaves the browser that wrote it.
 * - **Kept by the link itself.** The ciphertext is stored in NEAR's SocialDB under the link's own
 *   NEAR account, written by that account: no server, no database of ours, nothing to take down.
 * - **Read by the holder.** `/claim` fetches it and decrypts it with the link's key, in the browser.
 *
 * Works in browsers and Node alike (WebCrypto). The key is the link: anyone with the link can read
 * the note, as they can take the vault.
 */
import type { FunctionCall } from "@bearervault/sdk";
import { NEAR_RPC } from "@/lib/config";

/** NEAR's SocialDB on testnet. */
export const SOCIAL_DB = process.env.NEXT_PUBLIC_SOCIAL_DB || "v1.social08.testnet";
/** Long enough for a card's worth of words; short enough to keep its storage at a cent or two of NEAR. */
export const MAX_NOTE = 500;
/** SocialDB's minimum storage for a new account (0.02 NEAR), plus room for one note. */
export const NOTE_DEPOSIT = 25n * 10n ** 21n;
const NOTE_GAS = 20n * 10n ** 12n;
const VERSION = "bn1";

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The note's AES key: the link's 32-byte secret, stretched with HKDF for this one vault. */
async function noteKey(seed: Uint8Array, tokenId: string) {
  const base = await crypto.subtle.importKey("raw", seed as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("bearer-sealed-note"), info: enc.encode(`${VERSION}:${tokenId}`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** `bn1:` and base64 of a fresh 12-byte IV followed by the AES-GCM ciphertext and tag. */
export async function sealNote(seed: Uint8Array, tokenId: string, text: string): Promise<string> {
  const body = text.trim().slice(0, MAX_NOTE);
  if (!body) throw new Error("The note is empty.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await noteKey(seed, tokenId), enc.encode(body)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return `${VERSION}:${b64(out)}`;
}

/** The note's text, or null if this key can't open it (another link's note, or tampered with). */
export async function openNote(seed: Uint8Array, tokenId: string, sealed: string): Promise<string | null> {
  if (!sealed.startsWith(`${VERSION}:`)) return null;
  try {
    const raw = unb64(sealed.slice(VERSION.length + 1));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await noteKey(seed, tokenId), raw.slice(12));
    return dec.decode(pt);
  } catch {
    return null;
  }
}

/** The SocialDB write: the link's own account stores the ciphertext under its own name. */
export function noteCall(linkAccount: string, tokenId: string, sealed: string): FunctionCall {
  return {
    methodName: "set",
    args: { data: { [linkAccount]: { bearer: { notes: { [tokenId]: sealed } } } } },
    gas: NOTE_GAS,
    deposit: NOTE_DEPOSIT,
  };
}

/** The sealed note a link's account keeps for this vault, as stored (still encrypted), or null. */
export async function fetchSealedNote(linkAccount: string, tokenId: string): Promise<string | null> {
  const args = b64(enc.encode(JSON.stringify({ keys: [`${linkAccount}/bearer/notes/${tokenId}`] })));
  const res = await fetch(NEAR_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "bearer",
      method: "query",
      params: { request_type: "call_function", finality: "optimistic", account_id: SOCIAL_DB, method_name: "get", args_base64: args },
    }),
  });
  const body = (await res.json()) as { result?: { result?: number[] } };
  if (!body.result?.result) return null;
  const data = JSON.parse(dec.decode(new Uint8Array(body.result.result))) as Record<string, { bearer?: { notes?: Record<string, unknown> } }>;
  const v = data[linkAccount]?.bearer?.notes?.[tokenId];
  return typeof v === "string" ? v : null;
}
