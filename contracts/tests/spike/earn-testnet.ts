/**
 * Vault earnings on NEAR testnet (contracts/earn, docs/features/earn.md), against the locked Bearer
 * contract (bearer.testnet).
 *
 *   node spike/earn-testnet.ts setup   # create bearer-earn.testnet and carol., deploy EARN_WASM, initialise
 *   node spike/earn-testnet.ts run     # carol streams NEAR to alice's sealed vault; alice claims, hands it to
 *                                      # bob, is refused; bob claims; a stop; an unknown vault; the stream's end
 *   CONFIRM_LOCK=bearer-earn.testnet node spike/earn-testnet.ts lock   # delete every key
 *
 * Needs BEARER_TESTNET_PARENT (the faucet-created parent of alice., bob. and carol.). Keys come from
 * ~/.near-credentials/testnet, never the repo. Every number in a report is measured on testnet.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { Account, KeyPair, PublicKey, actions } from "near-api-js";

const RPC = process.env.NEAR_RPC ?? "https://test.rpc.fastnear.com";
const PARENT = process.env.BEARER_TESTNET_PARENT;
if (!PARENT) throw new Error("Set BEARER_TESTNET_PARENT to the faucet-created parent of the test accounts.");
const BEARER = process.env.BEARER_CONTRACT_ID ?? "bearer.testnet";
const EARN = process.env.EARN_CONTRACT_ID ?? "bearer-earn.testnet";
const ALICE = `alice.${PARENT}`;
const BOB = `bob.${PARENT}`;
const CAROL = `carol.${PARENT}`;
// The deployed, locked build (contracts/res); EARN_WASM=../out/earn.wasm for a local one.
const EARN_WASM = process.env.EARN_WASM ?? join(import.meta.dirname, "..", "..", "res", "earn.wasm");
const CREDS = join(homedir(), ".near-credentials", "testnet");

const MILLI = 10n ** 21n;
const TGAS = 10n ** 12n;
const SECOND = 1_000_000_000n;
const ONE_YOCTO = 1n;
const CREATE_DEPOSIT = 50n * MILLI;
const STREAM_STORAGE = 10n * MILLI;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const explorer = (hash: string) => `https://testnet.nearblocks.io/txns/${hash}`;
const near = (yocto: bigint) => `${(Number(yocto / 10n ** 18n) / 1e6).toFixed(6)} NEAR`;

function account(id: string) {
  const { private_key } = JSON.parse(readFileSync(join(CREDS, `${id}.json`), "utf8"));
  return new Account(id, RPC, private_key);
}

async function rpc<T>(method: string, params: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = await res.json();
    const err = body.error ?? body.result?.error;
    if (err && attempt < 20 && /TIMEOUT|UNKNOWN_TRANSACTION|timeout/i.test(JSON.stringify(err))) {
      await sleep(1500);
      continue;
    }
    if (err) throw new Error(`${method}: ${JSON.stringify(err).slice(0, 400)}`);
    return body.result as T;
  }
}

async function view<T>(contractId: string, method: string, args: object = {}): Promise<T> {
  const r = await rpc<{ result: number[] }>("query", {
    request_type: "call_function",
    finality: "final",
    account_id: contractId,
    method_name: method,
    args_base64: Buffer.from(JSON.stringify(args)).toString("base64"),
  });
  return JSON.parse(Buffer.from(r.result).toString());
}

const viewAccount = (id: string) => rpc<{ amount: string; code_hash: string; storage_usage: number }>("query", { request_type: "view_account", finality: "final", account_id: id });
async function exists(id: string) {
  try {
    await viewAccount(id);
    return true;
  } catch {
    return false;
  }
}

type Outcome = {
  transaction: { hash: string };
  status: { SuccessValue?: string; Failure?: unknown };
  transaction_outcome: { outcome: { gas_burnt: number } };
  receipts_outcome: { outcome: { executor_id: string; gas_burnt: number; status: Record<string, unknown>; logs: string[] } }[];
};
type Event = { standard: string; event: string; data: Record<string, unknown>[] };

const steps: Record<string, unknown>[] = [];

/** Signs here and sends with send_tx; returns the outcome and this contract's NEP-297 events. */
async function tx(who: Account, receiverId: string, method: string, args: object, deposit: bigint, label: string, opts: { expect?: string; event?: string; gas?: bigint } = {}) {
  const signed = await who.createSignedTransaction({ receiverId, actions: [actions.functionCall(method, args, opts.gas ?? 100n * TGAS, deposit)] });
  const r = await rpc<Outcome>("send_tx", { signed_tx_base64: Buffer.from(signed.encode()).toString("base64"), wait_until: "FINAL" });
  const failures = [r.status.Failure, ...r.receipts_outcome.map((x) => x.outcome.status.Failure)].filter(Boolean);
  const code = failures.length ? (JSON.stringify(failures).match(/ERR_[A-Z_]+/)?.[0] ?? "failed") : null;
  const ours = r.receipts_outcome
    .flatMap((x) => x.outcome.logs)
    .filter((l) => l.startsWith("EVENT_JSON:"))
    .map((l) => JSON.parse(l.slice(11)) as Event)
    .filter((e) => e.standard === "bearer_earn");
  const tgas = (r.transaction_outcome.outcome.gas_burnt + r.receipts_outcome.reduce((s, x) => s + x.outcome.gas_burnt, 0)) / 1e12;
  const step = { step: label, by: who.accountId, call: `${receiverId}.${method}`, tx: explorer(r.transaction.hash), tx_hash: r.transaction.hash, tgas: Math.round(tgas * 1000) / 1000, refused: code, bearer_earn: ours.map((e) => ({ event: e.event, ...e.data[0] })) };
  steps.push(step);
  console.log(`${label}: ${code ? `refused, ${code}` : "ok"} · ${step.tgas} Tgas · ${ours.map((e) => e.event).join(", ") || "no events"} · ${step.tx}`);
  if (opts.expect !== undefined ? code !== opts.expect : code) throw new Error(`${label}: expected ${opts.expect ?? "success"}, got ${code ?? "success"}`);
  if (opts.event && !ours.some((e) => e.event === opts.event)) throw new Error(`${label}: expected a ${opts.event} event, got ${ours.map((e) => e.event).join(", ") || "none"}`);
  return { r, ours, event: (name: string) => ours.find((e) => e.event === name)?.data[0] };
}

const codeHashOf = (wasm: Buffer) => base58(createHash("sha256").update(wasm).digest());
function base58(buf: Buffer) {
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${buf.toString("hex")}`);
  let s = "";
  while (n > 0n) {
    s = A[Number(n % 58n)] + s;
    n /= 58n;
  }
  return s;
}

function saveReport(name: string, data: unknown) {
  const dir = join(import.meta.dirname, "reports");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}-${new Date().toISOString().replace(/[:]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2));
  console.log(`report: ${file}`);
}

function newKey(id: string) {
  const kp = KeyPair.fromRandom("ed25519");
  // Saved before the account exists, so the key can't be lost if the script stops halfway.
  writeFileSync(join(CREDS, `${id}.json`), JSON.stringify({ account_id: id, public_key: kp.getPublicKey().toString(), private_key: kp.toString() }), { mode: 0o600 });
  return kp;
}

async function waitFor(id: string) {
  for (let i = 0; i < 20 && !(await exists(id)); i++) await sleep(1000); // reads wait for finality
}

type StreamView = { id: string; token_id: string; funder: string; total: string; start_ns: string; end_ns: string; stoppable: boolean; stopped_at_ns: string | null; claimed: string; accrued: string; claimable: string; memo: string | null };
const streamsOf = (id: string) => view<StreamView[]>(EARN, "streams_of", { token_id: id });

/* ---------- commands ---------- */

async function setup() {
  const parent = account(PARENT!);
  if (!(await exists(EARN))) {
    // Top-level testnet names come from testnet's own registrar.
    const kp = newKey(EARN);
    await tx(parent, "testnet", "create_account", { new_account_id: EARN, new_public_key: kp.getPublicKey().toString() }, 2_400n * MILLI, `create ${EARN}`);
    await waitFor(EARN);
  }
  if (!(await exists(CAROL))) {
    const kp = newKey(CAROL);
    await parent.createSubAccount({ accountOrPrefix: CAROL, publicKey: kp.getPublicKey(), nearToTransfer: 600n * MILLI });
    await waitFor(CAROL);
    console.log(`created ${CAROL}`);
  }
  const wasm = readFileSync(EARN_WASM);
  if ((await viewAccount(EARN)).code_hash !== codeHashOf(wasm)) await account(EARN).deployContract(wasm);
  for (let i = 0; i < 20 && (await viewAccount(EARN)).code_hash !== codeHashOf(wasm); i++) await sleep(1000);
  try {
    await view(EARN, "get_config");
    console.log("already initialised");
  } catch {
    await tx(account(EARN), EARN, "new", { nft_contract: BEARER }, 0n, "initialise", { gas: 30n * TGAS });
  }
  const a = await viewAccount(EARN);
  console.log(`${EARN}: code ${a.code_hash} (${a.code_hash === codeHashOf(wasm) ? "matches" : "DIFFERS from"} ${relative(join(import.meta.dirname, "..", "..", ".."), EARN_WASM)}), ${near(BigInt(a.amount))}, ${a.storage_usage} bytes`);
  console.log(JSON.stringify(await view(EARN, "get_config")));
}

async function run() {
  const [alice, bob, carol] = [account(ALICE), account(BOB), account(CAROL)];
  const claim = (who: Account, id: string, label: string, opts: { expect?: string; event?: string } = {}) => tx(who, EARN, "claim", { token_id: id }, ONE_YOCTO, label, { ...opts, gas: 100n * TGAS });
  const fund = (id: string, amount: bigint, secs: number, stoppable: boolean, memo: string | null, label: string, event = "funded") =>
    tx(carol, EARN, "fund", { token_id: id, term_secs: String(secs), stoppable, memo }, amount + STREAM_STORAGE, label, { event, gas: 60n * TGAS });

  // 1. alice's new, sealed vault; carol streams 0.3 NEAR to it over five minutes, for good.
  const created = await tx(alice, BEARER, "create_vault", { name: "Pays its holder", finish: "sage" }, CREATE_DEPOSIT, "alice creates a vault", { gas: 60n * TGAS });
  const id = JSON.parse(Buffer.from(created.r.status.SuccessValue ?? "", "base64").toString()) as string;
  const f1 = await fund(id, 300n * MILLI, 300, false, "Coupon, 5 minutes", `carol streams 0.3 NEAR to vault ${id} over 5 minutes, unstoppable`);
  const stream1 = String(f1.event("funded")?.stream_id);

  // 2. A minute in, alice claims while the vault stays sealed.
  await sleep(60_000);
  const c1 = await claim(alice, id, "alice claims, vault sealed", { event: "claimed" });
  const v1 = await view<{ owner_id: string; state: { kind: string }; signatures_requested: number }>(BEARER, "vault", { token_id: id });
  if (v1.state.kind !== "sealed" || v1.signatures_requested !== 0) throw new Error("claiming touched the seal");

  // 3. A stranger, then alice after handing the vault to bob, are refused; bob is paid.
  await claim(bob, id, "bob claims before holding it", { event: "claim_refused" });
  await tx(alice, BEARER, "nft_transfer", { receiver_id: BOB, token_id: id }, ONE_YOCTO, "alice hands the vault to bob, sealed", { gas: 30n * TGAS });
  await sleep(20_000);
  await claim(alice, id, "alice claims after handing it on", { event: "claim_refused" });
  const c2 = await claim(bob, id, "bob claims", { event: "claimed" });

  // 4. A stoppable stream from carol, stopped half a minute in: what accrued stays with the vault.
  const f2 = await fund(id, 200n * MILLI, 3600, true, "Stoppable, 1 hour", "carol streams 0.2 NEAR over an hour, stoppable");
  const stream2 = String(f2.event("funded")?.stream_id);
  await sleep(30_000);
  await tx(bob, EARN, "stop", { stream_id: stream2 }, ONE_YOCTO, "bob tries to stop carol's stream", { expect: "ERR_NOT_FUNDER" });
  await finishRun(id, stream1, stream2);
}

/** Steps 4 (the funder's stops) to 6, on vault `id`; `finish <id>` resumes a run that stopped there. */
async function finishRun(id: string, stream1: string, stream2: string) {
  const [bob, carol] = [account(BOB), account(CAROL)];
  const claim = (who: Account, label: string, opts: { expect?: string; event?: string } = {}) => tx(who, EARN, "claim", { token_id: id }, ONE_YOCTO, label, { ...opts, gas: 100n * TGAS });
  const fund = (tid: string, amount: bigint, secs: number, label: string, event: string) =>
    tx(carol, EARN, "fund", { token_id: tid, term_secs: String(secs), stoppable: false, memo: null }, amount + STREAM_STORAGE, label, { event, gas: 60n * TGAS });
  await tx(carol, EARN, "stop", { stream_id: stream1 }, ONE_YOCTO, "carol tries to stop the unstoppable stream", { expect: "ERR_NOT_STOPPABLE" });
  const stopped = await tx(carol, EARN, "stop", { stream_id: stream2 }, ONE_YOCTO, "carol stops the stoppable stream", { event: "stopped" });

  // 5. Funding a vault that doesn't exist comes back.
  await fund("999999", 100n * MILLI, 60, "carol funds a vault that doesn't exist", "funding_refused");

  // 6. At the end of the first stream, bob claims the rest; both streams close.
  const [s1] = (await streamsOf(id)).filter((s) => s.id === stream1);
  // What holders had claimed from stream 1 before its last claim; the stream closes with that claim.
  const claimedBefore = BigInt(s1.claimed);
  for (let i = 0; i < 120; i++) {
    const b = (await rpc<{ header: { timestamp_nanosec: string } }>("block", { finality: "final" })).header.timestamp_nanosec;
    if (BigInt(b) > BigInt(s1.end_ns) + 2n * SECOND) break;
    await sleep(5000);
  }
  const c3 = await claim(bob, "bob claims after the first stream ends", { event: "claimed" });

  const last = (c3.event("claimed")?.streams as { stream_id: string; amount: string }[]).filter((s) => s.stream_id === stream1).reduce((n, s) => n + BigInt(s.amount), 0n);
  const paid1 = claimedBefore + last;
  const report = {
    measured_at: new Date().toISOString(),
    contract: EARN,
    code_hash: (await viewAccount(EARN)).code_hash,
    bearer: BEARER,
    token_id: id,
    stream_1: { id: stream1, total_yocto: (300n * MILLI).toString(), paid_to_holders_yocto: paid1.toString(), claimed_before_last_yocto: claimedBefore.toString(), last_claim_yocto: last.toString(), exact: paid1 === 300n * MILLI },
    stream_2: { id: stream2, stopped: stopped.event("stopped") },
    vault_after: await view(BEARER, "vault", { token_id: id }),
    streams_after: await streamsOf(id),
    steps,
  };
  console.log(JSON.stringify({ ...report, steps: undefined }, null, 2));
  saveReport("testnet-earn", report);
  if (!report.stream_1.exact) throw new Error(`stream 1 paid ${paid1}, not 0.3 NEAR`);
  if (report.streams_after.length) throw new Error("streams left open");
}

/** Deletes every access key on the earnings account (E10), only if it runs the given build. */
async function lock() {
  if (process.env.CONFIRM_LOCK !== EARN) throw new Error(`Locking ${EARN} can't be undone. Run again with CONFIRM_LOCK=${EARN}.`);
  const expected = codeHashOf(readFileSync(EARN_WASM));
  const { code_hash } = await viewAccount(EARN);
  if (code_hash !== expected) throw new Error(`${EARN} runs ${code_hash}, not the given build (${expected}); refusing to lock`);
  type Keys = { keys: { public_key: string }[] };
  const keyList = () => rpc<Keys>("query", { request_type: "view_access_key_list", finality: "final", account_id: EARN });
  const { keys } = await keyList();
  if (!keys.length) return console.log(`${EARN} is already locked`);
  const own = (JSON.parse(readFileSync(join(CREDS, `${EARN}.json`), "utf8")) as { public_key: string }).public_key;
  const ordered = [...keys.filter((k) => k.public_key !== own), ...keys.filter((k) => k.public_key === own)];
  const r = (await account(EARN).signAndSendTransaction({ receiverId: EARN, actions: ordered.map((k) => actions.deleteKey(PublicKey.fromString(k.public_key))), waitUntil: "FINAL" })) as unknown as Outcome;
  const after = await keyList();
  const report = { measured_at: new Date().toISOString(), contract: EARN, code_hash, wasm: relative(join(import.meta.dirname, "..", "..", ".."), EARN_WASM), deleted_keys: ordered.map((k) => k.public_key), tx: explorer(r.transaction.hash), keys_after: after.keys.length };
  console.log(JSON.stringify(report, null, 2));
  saveReport("testnet-earn-lock", report);
  if (after.keys.length) throw new Error(`${EARN} still has ${after.keys.length} key(s)`);
}

const [cmd] = process.argv.slice(2);
if (cmd === "setup") await setup();
else if (cmd === "run") await run();
else if (cmd === "finish") {
  // Resumes a run that stopped after "bob tries to stop carol's stream": the vault's two streams,
  // the unstoppable one first.
  const id = process.argv[3] ?? "";
  const ids = (await streamsOf(id)).map((s) => s.id);
  if (ids.length !== 2) throw new Error(`vault ${id} has ${ids.length} streams, not the run's two`);
  await finishRun(id, ids[0], ids[1]);
}
else if (cmd === "lock") await lock();
else console.log("usage: node spike/earn-testnet.ts setup|run|finish <vault>|lock");
