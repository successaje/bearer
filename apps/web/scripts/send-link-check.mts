/**
 * Send as a link, end to end on NEAR testnet, through the same code the vault page runs:
 *
 *   pnpm --filter web check:send-link
 *
 * 1. SENDER (default bob under the test parent, its key in ~/.near-credentials) holds a sealed test
 *    vault, "🧪 Send-as-a-link test", made on the first run and reused after that. No other vault
 *    is touched.
 * 2. A fresh link key is made here. moveVaultIntoLink sends what the page asks the wallet to sign
 *    (NEAR to the link's account, then the vault), signed here with the sender's key in place of a
 *    wallet. writeLinkNote then seals a note into the link.
 * 3. Opened as a link: the vault is in the link's account, still sealed with no signature ever
 *    requested; the link has NEAR for its holder's fees; the note opens with the link's key and only
 *    with it. Running the send again changes nothing.
 * 4. The link hands the vault back to the sender, as a holder keeping it would, and its NEAR goes
 *    back too. No key is printed; the report in scripts/reports/ holds transaction hashes only.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { linkBalance, linkWallet, newLinkKey, parseLinkKey } from "../src/lib/vault/bearer-link";
import { fetchSealedNote, openNote } from "../src/lib/vault/sealed-note";
import { holderOf, LINK_NEAR, moveVaultIntoLink, sendLinkTransactions, writeLinkNote, type SendTx } from "../src/lib/vault/send-link";
import { NEAR_RPC } from "../src/lib/config";

const CONTRACT = "bearer.testnet";
const SENDER = process.env.SENDER ?? `bob.${process.env.BEARER_TESTNET_PARENT ?? "bearer-1108-ffb3.testnet"}`;
const TEST_NAME = "🧪 Send-as-a-link test";
const NEAR = 10n ** 24n;
const TGAS = 10n ** 12n;
const tx = (hash: string) => `https://testnet.nearblocks.io/txns/${hash}`;
const near = (y: bigint) => `${(Number(y) / 1e24).toFixed(4)} NEAR`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const creds = JSON.parse(readFileSync(join(homedir(), ".near-credentials", "testnet", `${SENDER}.json`), "utf8")) as { private_key: string };
const senderKey = parseLinkKey(creds.private_key);
if (!senderKey) throw new Error(`can't read ${SENDER}'s key`);
const sender = linkWallet({ ...senderKey, accountId: SENDER });

async function view<T>(method: string, args: object): Promise<T> {
  const res = await fetch(NEAR_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "query",
      params: { request_type: "call_function", finality: "optimistic", account_id: CONTRACT, method_name: method, args_base64: btoa(JSON.stringify(args)) },
    }),
  });
  const body = await res.json();
  if (body.error || body.result?.error) throw new Error(JSON.stringify(body.error ?? body.result.error));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(body.result.result as number[]))) as T;
}

type Vault = { token_id: string; owner_id: string; name: string | null; state: { kind: string }; signatures_requested: number; keys: unknown; custody: { account_id: string }[] };

let ok = true;
const steps: { label: string; pass: boolean; detail?: string }[] = [];
const check = (label: string, pass: boolean, detail = "") => {
  console.log(`${pass ? "✓" : "✗"} ${label}${detail ? `: ${detail}` : ""}`);
  steps.push({ label, pass, ...(detail ? { detail } : {}) });
  ok &&= pass;
};

/* ---------- 1. the sender's test vault ---------- */

const held = await view<{ token_id: string }[]>("nft_tokens_for_owner", { account_id: SENDER, from_index: "0", limit: 100 });
let vault: Vault | null = null;
for (const t of held) {
  const v = await view<Vault>("vault", { token_id: t.token_id });
  if (v.name === TEST_NAME && v.state.kind === "sealed") vault = v;
}
if (!vault) {
  const { create_deposit } = await view<{ create_deposit: string }>("get_config", {});
  const made = await sender.send(CONTRACT, [{ methodName: "create_vault", args: { name: TEST_NAME, finish: "sage" }, gas: 60n * TGAS, deposit: BigInt(create_deposit) }]);
  const id = String(made.returnValue);
  for (let i = 0; i < 30 && !vault?.keys; i++) {
    await sleep(1000);
    vault = await view<Vault>("vault", { token_id: id });
  }
  check(`${SENDER} made test vault No. ${id.padStart(4, "0")}`, !!vault?.keys, tx(made.txHash));
}
if (!vault) throw new Error("no test vault");
const TOKEN = vault.token_id;
console.log(`  vault No. ${TOKEN.padStart(4, "0")}, held by ${vault.owner_id}, ${vault.state.kind}`);

/* ---------- 2. send it as a link, as the page does ---------- */

const link = newLinkKey();
const NOTE = "For the test: if you can read this, the link opened its own note.";
const plan = sendLinkTransactions({ tokenId: TOKEN, link: link.accountId, funded: false, withNote: true, contract: CONTRACT });
check(
  "the wallet is asked for two transactions: NEAR to the link, then the vault",
  plan.length === 2 && plan[0].receiverId === link.accountId && plan[0].actions[0].kind === "transfer" && plan[1].receiverId === CONTRACT,
  `${near((plan[0].actions[0] as { yocto: bigint }).yocto)}, then nft_transfer`,
);

const hashes: Record<string, string> = {};
let sent = 0;
const walletSend = async (txs: SendTx[]) => {
  for (const t of txs) {
    const r = await sender.sendActions(t.receiverId, t.actions);
    hashes[t.receiverId === CONTRACT ? "vault_to_link" : "fund_link"] = r.txHash;
    sent++;
  }
};
await moveVaultIntoLink({ tokenId: TOKEN, from: SENDER, key: link, withNote: true, contract: CONTRACT }, walletSend);
check("NEAR reached the link's account first", !!hashes.fund_link, tx(hashes.fund_link));
check("then the vault", !!hashes.vault_to_link, tx(hashes.vault_to_link));

const note = await writeLinkNote(link, TOKEN, NOTE);
if (note.txHash) hashes.note = note.txHash;
check("the link's own account sealed the note into SocialDB", note.written, note.txHash ? tx(note.txHash) : "");

/* ---------- 3. what whoever opens the link finds ---------- */

const inLink = await view<Vault>("vault", { token_id: TOKEN });
check("the link holds the vault", (await holderOf(TOKEN, CONTRACT)) === link.accountId && inLink.custody.at(-1)?.account_id === link.accountId);
check("still sealed, no signature ever requested", inLink.state.kind === "sealed" && inLink.signatures_requested === 0);
const fees = (await linkBalance(link.accountId, "optimistic"))?.spendable ?? 0n;
check("the link has NEAR for its holder's fees", fees >= LINK_NEAR - NEAR / 50n, `${near(fees)} spendable`);
let onChain: string | null = null;
for (let i = 0; i < 10 && !onChain; i++) {
  onChain = await fetchSealedNote(link.accountId, TOKEN);
  if (!onChain) await sleep(1500);
}
check("the note on chain is ciphertext", !!onChain && !onChain.includes("link opened"));
check("the link's key opens it", (await openNote(link.seed, TOKEN, onChain ?? "")) === NOTE);
check("another key can't", (await openNote(newLinkKey().seed, TOKEN, onChain ?? "")) === null);

const before = sent;
await moveVaultIntoLink({ tokenId: TOKEN, from: SENDER, key: link, withNote: true, contract: CONTRACT }, walletSend);
check("sending again changes nothing", sent === before);
const again = await writeLinkNote(link, TOKEN, NOTE);
check("sealing the note again changes nothing", !again.written);

/* ---------- 4. the link hands it back, and its NEAR ---------- */

const back = await linkWallet(link).send(CONTRACT, [{ methodName: "nft_transfer", args: { receiver_id: SENDER, token_id: TOKEN }, gas: 30n * TGAS, deposit: 1n }]);
hashes.link_to_sender = back.txHash;
const home = await view<Vault>("vault", { token_id: TOKEN });
check(`the link handed it back to ${SENDER}, still sealed`, home.owner_id === SENDER && home.state.kind === "sealed" && home.signatures_requested === 0, tx(back.txHash));
await sleep(2500);
const left = (await linkBalance(link.accountId, "optimistic"))?.spendable ?? 0n;
if (left > NEAR / 100n) {
  const swept = await linkWallet(link).transfer(SENDER, left - NEAR / 100n);
  hashes.sweep = swept.txHash;
  check("the link's NEAR went back to the sender", true, `${near(left - NEAR / 100n)}, ${tx(swept.txHash)}`);
}

const dir = new URL("./reports/", import.meta.url);
mkdirSync(dir, { recursive: true });
const file = new URL(`send-link-${TOKEN}-${new Date().toISOString().slice(0, 10)}.json`, dir);
writeFileSync(file, `${JSON.stringify({ token_id: TOKEN, sender: SENDER, link_account: link.accountId, transactions: hashes, steps, passed: ok }, null, 2)}\n`);
console.log(`\n${ok ? "All passed." : "Something failed."} Report (no keys): ${file.pathname.split("/apps/web/")[1]}`);
process.exitCode = ok ? 0 : 1;
