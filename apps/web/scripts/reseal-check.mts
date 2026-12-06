/**
 * Reseal, live on NEAR testnet, through the same SDK calls the page uses (planReseal, reseal,
 * broadcast, trackWithdrawal):
 *
 * 1. HOLDER (default bob under the test parent, its key in ~/.near-credentials) holds an opened vault
 *    with coins left: FROM (default No. 0001, the attack lab's vault, whose remaining Base ETH this
 *    moves). Nothing `pnpm verify` or the README relies on changes: it stays opened, and its earlier
 *    withdrawals are untouched.
 * 2. A new vault is made for HOLDER, named "From No. 0001", and the reseal is planned against it.
 * 3. A clean target is required: FROM itself, an opened vault and a vault HOLDER doesn't hold are
 *    each refused before anything is signed.
 * 4. One NEAR transaction requests every leg that moves; each is broadcast and followed to its
 *    chain's confirmation.
 * 5. After: the new vault is sealed with 0 signatures and holds what moved; FROM is still opened,
 *    its signature count up by one per withdrawal; findReseal reads the link back from the chain.
 *
 * No key is printed; the report in scripts/reports/ holds transaction hashes only.
 *   pnpm --filter web check:reseal
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TestnetBearerClient, type VaultView } from "@bearervault/sdk";
import { BASE_RPC, BEARER_CONTRACT, ESPLORA_API, NEAR_RPC, SOLANA_RPC } from "../src/lib/config";
import { linkWallet, parseLinkKey } from "../src/lib/vault/bearer-link";
import { findReseal, resealName } from "../src/lib/vault/reseal";

const HOLDER = process.env.HOLDER ?? `bob.${process.env.BEARER_TESTNET_PARENT ?? "bearer-1108-ffb3.testnet"}`;
const FROM = process.env.FROM ?? "1";
/** A vault someone else holds, for the refusal: No. 0009, finishr.testnet's. */
const NOT_HELD = process.env.NOT_HELD ?? "9";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const creds = JSON.parse(readFileSync(join(homedir(), ".near-credentials", "testnet", `${HOLDER}.json`), "utf8")) as { private_key: string };
const key = parseLinkKey(creds.private_key);
if (!key) throw new Error(`can't read ${HOLDER}'s key`);
const wallet = linkWallet({ ...key, accountId: HOLDER });
const txs: string[] = [];
const client = new TestnetBearerClient({
  contractId: BEARER_CONTRACT,
  wallet: {
    accountId: () => HOLDER,
    send: async (receiverId, calls) => {
      const r = await wallet.send(receiverId, calls);
      txs.push(r.txHash);
      return r;
    },
  },
  endpoints: { near: NEAR_RPC, esplora: ESPLORA_API, evm: BASE_RPC, solana: SOLANA_RPC },
});

let ok = true;
const steps: { label: string; pass: boolean; detail?: string }[] = [];
const check = (label: string, pass: boolean, detail = "") => {
  console.log(`${pass ? "✓" : "✗"} ${label}${detail ? `: ${detail}` : ""}`);
  steps.push({ label, pass, ...(detail ? { detail } : {}) });
  ok &&= pass;
};
async function refused(label: string, p: Promise<unknown>, expect: RegExp) {
  try {
    await p;
    check(label, false, "it wasn't refused");
  } catch (e) {
    check(label, expect.test(String(e)), String(e).slice(0, 120));
  }
}

/* ---------- 1. the opened vault ---------- */

const from = (await client.getVault(FROM)) as VaultView;
check(`${HOLDER} holds opened vault ${FROM}`, from?.owner_id === HOLDER && from.state.kind === "opened", `${from?.owner_id}, ${from?.state.kind}`);
const before = { signatures: from.signatures_requested, withdrawals: from.withdrawal_count };
const balances = Object.fromEntries((await client.observe(from, { history: false })).map((o) => [o.chain, o.confirmed]));
console.log(`  in it: ${JSON.stringify(balances)}`);

/* ---------- 2. a new vault for it ---------- */

let target: VaultView | null = null;
for (const v of await client.listVaults(HOLDER)) if (v.name === resealName(FROM) && v.state.kind === "sealed" && v.signatures_requested === 0) target = v;
if (!target) target = await client.createVault({ name: resealName(FROM), finish: from.finish }, HOLDER);
check(`a clean new vault, "${resealName(FROM)}"`, target.state.kind === "sealed" && target.signatures_requested === 0 && !!target.evm_address, `No. ${target.token_id.padStart(4, "0")}`);

/* ---------- 3. a clean target is required ---------- */

await refused("the vault the coins leave can't be the target", client.planReseal(FROM, FROM, HOLDER), /the coins are leaving/);
const openedOther = (await client.listVaults(HOLDER)).find((v) => v.state.kind === "opened" && v.token_id !== FROM);
if (openedOther) await refused(`an opened vault (No. ${openedOther.token_id}) can't be the target`, client.planReseal(FROM, openedOther.token_id, HOLDER), /isn't a new seal/);
await refused(`a vault ${HOLDER} doesn't hold (No. ${NOT_HELD}) can't be the target`, client.planReseal(FROM, NOT_HELD, HOLDER), /don't hold it/);

/* ---------- 4. plan, request, broadcast, confirm ---------- */

const { legs } = await client.planReseal(FROM, target.token_id, HOLDER);
for (const l of legs) console.log(`  ${l.chain}: ${l.status}, amount ${l.amount}, fee ${l.fee}${l.note ? ` (${l.note})` : ""}`);
const moving = legs.filter((l) => l.status === "moves");
check("the plan moves something, each leg to the new vault's own address", moving.length > 0 && moving.every((l) => [target!.btc_address, target!.evm_address, target!.sol_address].includes(l.to)));

const requested = await client.reseal(FROM, legs, HOLDER);
check(`one NEAR transaction requested ${moving.length} withdrawal(s)`, requested.length === moving.length, requested.map((w) => `#${w.index} ${w.params.chain}`).join(", "));

const finals: { index: number; chain: string; stage: string; chainTx: string | null }[] = [];
for (const w of requested) {
  let p = await client.trackWithdrawal(FROM, w.index);
  for (let i = 0; i < 40 && p.stage === "signing"; i++) {
    await sleep(2000);
    p = await client.trackWithdrawal(FROM, w.index);
  }
  if (p.stage === "broadcasting") p = await client.broadcast(FROM, w.index);
  // Base and Solana confirm in seconds; Bitcoin testnet4 may take many minutes, so it's left in the mempool here.
  for (let i = 0; i < 60 && p.stage !== "confirmed" && p.stage !== "failed" && w.params.chain !== "btc"; i++) {
    await sleep(2000);
    p = await client.trackWithdrawal(FROM, w.index);
  }
  finals.push({ index: w.index, chain: w.params.chain, stage: p.stage, chainTx: p.chainTxHash });
  check(`withdrawal #${w.index} (${w.params.chain}) signed, broadcast and ${w.params.chain === "btc" ? "in the mempool or confirmed" : "confirmed"}`, w.params.chain === "btc" ? ["confirming", "confirmed"].includes(p.stage) : p.stage === "confirmed", `${p.stage} ${p.explorerUrl ?? ""}`);
}

/* ---------- 5. after ---------- */

await sleep(3000);
const fromAfter = (await client.getVault(FROM)) as VaultView;
const targetAfter = (await client.getVault(target.token_id)) as VaultView;
check(`No. ${FROM.padStart(4, "0")} is still opened, its signatures up by ${requested.reduce((n, w) => n + w.payload_hashes.length, 0)}`,
  fromAfter.state.kind === "opened" && fromAfter.signatures_requested === before.signatures + requested.reduce((n, w) => n + w.payload_hashes.length, 0),
  `${before.signatures} → ${fromAfter.signatures_requested}`);
check(`No. ${target.token_id.padStart(4, "0")} is sealed with 0 signatures`, targetAfter.state.kind === "sealed" && targetAfter.signatures_requested === 0 && targetAfter.withdrawal_count === 0);
const got = Object.fromEntries((await client.observe(targetAfter, { history: false })).map((o) => [o.chain, o.confirmed]));
for (const l of moving.filter((l) => l.chain !== "btc"))
  check(`No. ${target.token_id.padStart(4, "0")} holds the ${l.chain} that moved`, BigInt(got[l.chain] ?? "0") >= BigInt(l.amount), `${got[l.chain]} (moved ${l.amount})`);
const left = Object.fromEntries((await client.observe(fromAfter, { history: false })).map((o) => [o.chain, o.confirmed]));
console.log(`  left in No. ${FROM.padStart(4, "0")}: ${JSON.stringify(left)}`);
const found = findReseal(fromAfter, await client.getWithdrawals(FROM), await client.listVaults(HOLDER));
check("findReseal reads the link back from the chain", found?.target.token_id === target.token_id && found.legs.length >= requested.length, found ? `No. ${found.target.token_id}, ${found.legs.length} leg(s)` : "not found");

const report = {
  run_at: new Date().toISOString(),
  contract: BEARER_CONTRACT,
  holder: HOLDER,
  from: FROM,
  to: target.token_id,
  before,
  after: { signatures: fromAfter.signatures_requested, withdrawals: fromAfter.withdrawal_count },
  legs: legs.map((l) => ({ chain: l.chain, status: l.status, amount: l.amount, fee: l.fee, to: l.to, note: l.note })),
  withdrawals: finals,
  near_txs: txs.map((h) => `https://testnet.nearblocks.io/txns/${h}`),
  left_in_from: left,
  in_target: got,
  steps,
  passed: ok,
};
const dir = join(import.meta.dirname, "reports");
mkdirSync(dir, { recursive: true });
const file = join(dir, `reseal-${FROM}-${new Date().toISOString().slice(0, 10)}.json`);
writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`${ok ? "PASS" : "FAIL"} · report: ${file}`);
process.exit(ok ? 0 : 1);
