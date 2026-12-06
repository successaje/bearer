/**
 * The MCP server's write tools, live on NEAR testnet, driven the way an agent drives them: the real
 * stdio server (bin/bearer-mcp.mjs), one JSON-RPC line at a time.
 *
 * 1. A server acting for HOLDER (default bob under the test parent, key in ~/.near-credentials)
 *    lists five tools. create_vault makes "🧪 MCP write test" for it, once; later runs reuse it.
 * 2. transfer_vault refuses, before signing: an opened vault, someone else's vault, and an account
 *    that doesn't exist.
 * 3. transfer_vault hands the test vault to OTHER (default alice); check_vault shows it sealed, 0
 *    signatures, hers. A second server acting for OTHER hands it back the same way.
 * 4. send_as_link puts it into a new Bearer link. The link's key was saved (mode 600) before
 *    anything moved, and the contract names the link's account as the holder, sealed, 0 signatures.
 * 5. The link hands the vault back to HOLDER, and its NEAR goes back too.
 *
 * No key or link is printed or written to the report, which holds transaction hashes only.
 *   pnpm --filter @bearervault/mcp check:write
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { TESTNET_ENDPOINTS } from "@bearervault/sdk";
import { accountBalance, holderOf, keyWallet, parseLinkKey, type LinkKey } from "@bearervault/sdk/link";

const PARENT = process.env.BEARER_TESTNET_PARENT ?? "bearer-1108-ffb3.testnet";
const HOLDER = process.env.HOLDER ?? `bob.${PARENT}`;
const OTHER = process.env.OTHER ?? `alice.${PARENT}`;
const CONTRACT = "bearer.testnet";
const TEST_NAME = "🧪 MCP write test";
/** Bob's opened vault, and a vault someone else holds (finishr.testnet's No. 0009), for the refusals. */
const OPENED = "1";
const NOT_HELD = "9";
const RPC = TESTNET_ENDPOINTS.near;
const NEAR = 10n ** 24n;
const BIN = new URL("../bin/bearer-mcp.mjs", import.meta.url).pathname;
const CREDS = join(homedir(), ".near-credentials", "testnet");

let ok = true;
const steps: { label: string; pass: boolean; detail?: string }[] = [];
const txs: Record<string, string[]> = {};
const check = (label: string, pass: boolean, detail = "") => {
  console.log(`${pass ? "✓" : "✗"} ${label}${detail ? `: ${detail}` : ""}`);
  steps.push({ label, pass, ...(detail ? { detail } : {}) });
  ok &&= pass;
};

/** The real server over stdio, as an MCP client sees it. */
function mcp(account: string) {
  const child = spawn(process.execPath, [BIN], { env: { ...process.env, BEARER_ACCOUNT_ID: account }, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map<number, (r: any) => void>();
  createInterface({ input: child.stdout }).on("line", (line) => {
    const msg = JSON.parse(line);
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  });
  let next = 1;
  const rpc = (method: string, params?: object): Promise<any> =>
    new Promise((resolve) => {
      const id = next++;
      waiting.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  const tool = async (name: string, args: object) => (await rpc("tools/call", { name, arguments: args })).result;
  return { rpc, tool, close: () => child.stdin.end() };
}

/** A link hands the vault back to HOLDER and sweeps its NEAR after it; the key file goes once both have landed. */
async function linkHandsBack(key: LinkKey, vault: string, keyFile: string, label: string) {
  const w = keyWallet(key, RPC);
  const home = await w.send(CONTRACT, [{ methodName: "nft_transfer", args: { receiver_id: HOLDER, token_id: vault }, gas: 30n * 10n ** 12n, deposit: 1n }]);
  txs[`${label}_vault`] = [home.txHash];
  // Final blocks trail execution by a second or two.
  let homeAgain = false;
  for (let i = 0; i < 20 && !homeAgain; i++) {
    homeAgain = (await holderOf(RPC, CONTRACT, vault, "final")) === HOLDER;
    if (!homeAgain) await new Promise((res) => setTimeout(res, 1000));
  }
  const left = (await accountBalance(RPC, key.accountId, "optimistic"))?.spendable ?? 0n;
  if (left > NEAR / 100n) {
    const swept = await w.transfer(HOLDER, left - NEAR / 100n);
    txs[`${label}_near`] = [swept.txHash];
    await new Promise((res) => setTimeout(res, 3000));
  }
  // The link's account keeps only dust and its storage reserve, and the vault is home: the key has nothing left to guard.
  if (homeAgain) rmSync(keyFile, { force: true });
  return homeAgain;
}

/* ---------- 1. the server, and a test vault ---------- */

const bob = mcp(HOLDER);
const init = await bob.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "write-check", version: "1" } });
await bob.rpc("notifications/initialized");
const names = (await bob.rpc("tools/list")).result.tools.map((t: { name: string }) => t.name);
check(`a server acting for ${HOLDER} lists the five tools`, names.join() === "check_vault,vaults_held_by,create_vault,transfer_vault,send_as_link", names.join(", "));
check("its instructions say a link is the vault", /link is the vault itself/.test(init.result.instructions));

/** The test vault, wherever an earlier run left it: with HOLDER, or with OTHER. */
async function findTestVault(account: string): Promise<string | null> {
  const held = (await bob.tool("vaults_held_by", { account })).structuredContent.vaults as { vault: string; sealed: boolean; signaturesRequested: number }[];
  for (const v of held) {
    if (!v.sealed || v.signaturesRequested !== 0) continue;
    const page = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { request_type: "call_function", finality: "final", account_id: CONTRACT, method_name: "vault", args_base64: btoa(JSON.stringify({ token_id: v.vault })) } }),
    }).then((r) => r.json());
    const view = JSON.parse(new TextDecoder().decode(Uint8Array.from(page.result.result)));
    if (view?.name === TEST_NAME) return v.vault;
  }
  return null;
}

// OTHER signs one handover back; at testnet's gas price, 30 Tgas needs about 0.031 NEAR up front.
const bobKey = parseLinkKey((JSON.parse(readFileSync(join(CREDS, `${HOLDER}.json`), "utf8")) as { private_key: string }).private_key)!;
const otherSpendable = (await accountBalance(RPC, OTHER))?.spendable ?? 0n;
if (otherSpendable < NEAR / 20n) {
  const top = await keyWallet({ ...bobKey, accountId: HOLDER }, RPC).transfer(OTHER, NEAR / 20n - otherSpendable);
  txs.top_up_other = [top.txHash];
  console.log(`  topped ${OTHER} up to 0.05 NEAR for its gas`);
}

const alice = mcp(OTHER);
await alice.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "write-check", version: "1" } });

let vault: string | null = await findTestVault(HOLDER);
// A run stopped between send_as_link and the hand-back leaves the vault in a link whose key it saved.
for (const f of vault ? [] : readdirSync(CREDS).filter((n) => /^[0-9a-f]{64}\.json$/.test(n))) {
  const inLink = await findTestVault(f.slice(0, -5));
  const key = inLink ? parseLinkKey((JSON.parse(readFileSync(join(CREDS, f), "utf8")) as { private_key: string }).private_key) : null;
  if (!inLink || !key) continue;
  check(`an earlier run's test vault (No. ${inLink.padStart(4, "0")}) came back from its link`, await linkHandsBack(key, inLink, join(CREDS, f), "recovered_link"));
  vault = inLink;
}
const leftWithOther = vault ? null : await findTestVault(OTHER);
if (leftWithOther) {
  const r = await alice.tool("transfer_vault", { vault: leftWithOther, receiver: HOLDER });
  txs.recovered = r.structuredContent?.txHashes ?? [];
  check(`an earlier run's test vault (No. ${leftWithOther.padStart(4, "0")}) came back from ${OTHER}`, r.isError === false && r.structuredContent.holder === HOLDER, r.content[0].text);
  vault = leftWithOther;
}
if (vault) {
  check(`reusing ${HOLDER}'s test vault`, true, `No. ${vault.padStart(4, "0")}`);
} else {
  const made = await bob.tool("create_vault", { name: TEST_NAME, finish: "graphite" });
  vault = made.structuredContent?.vault ?? null;
  txs.create = made.structuredContent?.txHashes ?? [];
  check("create_vault made a sealed vault with its three addresses", !made.isError && !!made.structuredContent?.addresses?.evm, made.content[0].text.split("\n")[0]);
}
if (!vault) throw new Error("no test vault");
const no = `No. ${vault.padStart(4, "0")}`;

/* ---------- 2. refused before anything is signed ---------- */

const refused = async (label: string, args: object, why: RegExp) => {
  const r = await bob.tool("transfer_vault", args);
  check(label, r.isError === true && why.test(r.content[0].text), r.content[0].text);
};
await refused(`an opened vault (No. ${OPENED.padStart(4, "0")}) isn't handed over`, { vault: OPENED, receiver: OTHER }, /opened vault can never change hands/);
await refused(`a vault ${HOLDER} doesn't hold (No. ${NOT_HELD.padStart(4, "0")}) isn't handed over`, { vault: NOT_HELD, receiver: OTHER }, /doesn't hold/);
await refused("nothing is sent to an account that doesn't exist", { vault, receiver: `nobody-${Date.now()}.testnet` }, /doesn't exist on NEAR testnet/);

/* ---------- 3. to an account, and back ---------- */

const sent = await bob.tool("transfer_vault", { vault, receiver: OTHER });
txs.to_other = sent.structuredContent?.txHashes ?? [];
check(`transfer_vault handed ${no} to ${OTHER}`, sent.isError === false && sent.structuredContent.holder === OTHER, sent.content[0].text);
const theirs = (await bob.tool("check_vault", { vault, contents: false })).structuredContent;
check(`check_vault: ${OTHER} holds it, sealed, 0 signatures`, theirs.holder.account === OTHER && theirs.sealed && theirs.signaturesRequested === 0, theirs.verdict);

const back = await alice.tool("transfer_vault", { vault, receiver: HOLDER });
txs.back_to_holder = back.structuredContent?.txHashes ?? [];
check(`a server acting for ${OTHER} handed it back`, back.isError === false && back.structuredContent.holder === HOLDER, back.content[0].text);
alice.close();

/* ---------- 4. into a link ---------- */

const before = (await accountBalance(RPC, HOLDER))!.yocto;
const linked = await bob.tool("send_as_link", { vault });
const r = linked.structuredContent ?? {};
txs.into_link = r.txHashes ?? [];
const fileKey = r.keySavedAt && existsSync(r.keySavedAt) ? parseLinkKey((JSON.parse(readFileSync(r.keySavedAt, "utf8")) as { private_key: string }).private_key) : null;
// The link appears once, in the text the agent reads (internal audit G5).
const linkInText = String(linked.content?.[0]?.text ?? "").match(/https:\/\/bearervault\.xyz\/claim#\S+/)?.[0];
const linkKey = linkInText ? parseLinkKey(linkInText) : null;
check("send_as_link returned a link, with the warning that it is the vault", linked.isError === false && !!linkKey && /This link is the vault/.test(linked.content[0].text), `link account ${String(r.linkAccount).slice(0, 8)}…`);
check("the link's key was saved, readable only by this user, and matches the link", !!fileKey && fileKey.accountId === linkKey?.accountId && (statSync(r.keySavedAt).mode & 0o777) === 0o600, r.keySavedAt ? `mode ${(statSync(r.keySavedAt).mode & 0o777).toString(8)}` : "no file");
const inLink = (await bob.tool("check_vault", { vault, contents: false })).structuredContent;
check("the contract names the link's account as the holder, sealed, 0 signatures", inLink.holder.account === r.linkAccount && inLink.holder.kind === "implicit" && inLink.sealed && inLink.signaturesRequested === 0, inLink.holder.label);
bob.close();

/* ---------- 5. the link hands it back, and its NEAR ---------- */

if (linkKey) {
  check(`the link handed ${no} back to ${HOLDER}`, await linkHandsBack(linkKey, vault, r.keySavedAt, "link_back"));
  const after = (await accountBalance(RPC, HOLDER))!.yocto;
  // Gas for four transactions, and the 0.01 NEAR plus storage reserve left in the link's account.
  check("the link's NEAR went back; the round cost the sender under 0.03 NEAR", before - after < (3n * NEAR) / 100n, `${Number(before - after) / 1e24} NEAR`);
}

const report = {
  run_at: new Date().toISOString(),
  contract: CONTRACT,
  holder: HOLDER,
  other: OTHER,
  vault,
  near_txs: Object.fromEntries(Object.entries(txs).map(([k, v]) => [k, v.map((h) => `https://testnet.nearblocks.io/txns/${h}`)])),
  steps,
  passed: ok,
};
const dir = join(import.meta.dirname, "reports");
mkdirSync(dir, { recursive: true });
const file = join(dir, `write-check-${new Date().toISOString().slice(0, 10)}.json`);
writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`${ok ? "PASS" : "FAIL"} · report: ${file}`);
process.exit(ok ? 0 : 1);
