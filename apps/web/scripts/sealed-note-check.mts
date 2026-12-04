/**
 * A sealed note, end to end on NEAR testnet, the way /claim uses it:
 *
 *   pnpm --filter web check:note
 *
 * 1. A fresh link key is made here (its account is the implicit account of its public key), and a
 *    test account funds it, from ~/.near-credentials (FUNDER, default alice under the test parent).
 * 2. The note is encrypted with that key, and the link's own account writes it to SocialDB.
 * 3. It's read back from the chain: the same key opens it, a different key can't, and what's on chain
 *    is ciphertext, not the words. No key is printed.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { linkWallet, newLinkKey, parseLinkKey } from "../src/lib/vault/bearer-link";
import { fetchSealedNote, noteCall, openNote, sealNote, SOCIAL_DB } from "../src/lib/vault/sealed-note";

const FUNDER = process.env.FUNDER ?? `alice.${process.env.BEARER_TESTNET_PARENT ?? "bearer-1108-ffb3.testnet"}`;
const creds = JSON.parse(readFileSync(join(homedir(), ".near-credentials", "testnet", `${FUNDER}.json`), "utf8")) as { private_key: string };
const funderKey = parseLinkKey(creds.private_key);
if (!funderKey) throw new Error(`can't read ${FUNDER}'s key`);
const funder = linkWallet({ ...funderKey, accountId: FUNDER });

const TOKEN = "46"; // the note is bound to a vault number; the vault itself isn't touched
const TEXT = "Happy 18th, Zara. This was always yours. Open it when you're ready.";
const link = newLinkKey();
let ok = true;
const check = (label: string, pass: boolean, detail = "") => {
  console.log(`${pass ? "✓" : "✗"} ${label}${detail ? `: ${detail}` : ""}`);
  ok &&= pass;
};

const funded = await funder.transfer(link.accountId, 8n * 10n ** 22n); // 0.08 NEAR
check("a fresh link account funded", true, `https://testnet.nearblocks.io/txns/${funded.txHash}`);

const sealed = await sealNote(link.seed, TOKEN, TEXT);
check("encrypted in place", sealed.startsWith("bn1:") && !sealed.includes("Zara"), `${sealed.length} characters of ciphertext`);
const wrote = await linkWallet(link).send(SOCIAL_DB, [noteCall(link.accountId, TOKEN, sealed)]);
check("written to SocialDB by the link's own account", true, `https://testnet.nearblocks.io/txns/${wrote.txHash}`);

let onChain: string | null = null;
for (let i = 0; i < 10 && !onChain; i++) {
  onChain = await fetchSealedNote(link.accountId, TOKEN);
  if (!onChain) await new Promise((r) => setTimeout(r, 1500));
}
check("read back from the chain, still sealed", onChain === sealed && !onChain.includes("Zara"));
check("the link's key opens it", (await openNote(link.seed, TOKEN, onChain ?? "")) === TEXT);
check("another key can't", (await openNote(newLinkKey().seed, TOKEN, onChain ?? "")) === null);
check("bound to its vault: the same key can't open it as another vault's", (await openNote(link.seed, "47", onChain ?? "")) === null);
process.exitCode = ok ? 0 : 1;
