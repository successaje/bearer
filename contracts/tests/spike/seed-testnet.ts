/**
 * Demo data on NEAR testnet, so the live site's market and lending pages show the contracts in use:
 * vaults for sale, loan requests and running loans, scheduled handovers and earnings streams. All of
 * it is made by Bearer's own test accounts (sub-accounts of BEARER_TESTNET_PARENT), through the same
 * locked contracts anyone uses; docs/features/demo-data.md lists it.
 *
 *   node spike/seed-testnet.ts plan       # what it will make, and what each account needs
 *   node spike/seed-testnet.ts accounts   # top up the parent from FUNDER; create ada., mira., tunde., zara.
 *   node spike/seed-testnet.ts run        # mint, list, pledge, lend, schedule and stream; skips what's done
 *   node spike/seed-testnet.ts addresses  # each seeded vault's BTC, Base and Solana addresses
 *
 * Keys come from ~/.near-credentials/testnet, never the repo; new accounts' keys are written there.
 * Progress is kept in spike/reports/seed-testnet-state.json, so a run that stops can be resumed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Account, KeyPair, actions } from "near-api-js";

const RPC = process.env.NEAR_RPC ?? "https://test.rpc.fastnear.com";
const PARENT = process.env.BEARER_TESTNET_PARENT;
if (!PARENT) throw new Error("Set BEARER_TESTNET_PARENT to the faucet-created parent of the test accounts.");
/** A spare test account whose testnet NEAR pays for the accounts below. */
const FUNDER = process.env.SEED_FUNDER ?? "bearer-v2.testnet";
const BEARER = process.env.BEARER_CONTRACT_ID ?? "bearer.testnet";
const MARKET = "bearer-market.testnet";
const LEND = "bearer-lend.testnet";
const SCHEDULE = "bearer-schedule.testnet";
const EARN = "bearer-earn.testnet";
const CREDS = join(homedir(), ".near-credentials", "testnet");
const REPORTS = join(import.meta.dirname, "reports");
const STATE_FILE = join(REPORTS, "seed-testnet-state.json");

const NEAR = 10n ** 24n;
const MILLI = 10n ** 21n;
const TGAS = 10n ** 12n;
const ONE_YOCTO = 1n;
const CREATE_DEPOSIT = 50n * MILLI;
const ESCROW_DEPOSIT = 10n * MILLI; // listing, loan and schedule deposits are all 0.01 NEAR
const STREAM_STORAGE = 10n * MILLI;
const DAY_NS = 86_400n * 1_000_000_000n;

const who = (name: string) => `${name}.${PARENT}`;
const near = (n: number) => (BigInt(Math.round(n * 1000)) * NEAR) / 1000n;
const fmt = (yocto: bigint) => `${(Number(yocto / 10n ** 18n) / 1e6).toFixed(3)} NEAR`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const explorer = (hash: string) => `https://testnet.nearblocks.io/txns/${hash}`;

type Finish = "obsidian" | "champagne" | "graphite" | "ivory" | "midnight" | "sage";
type Vault = { key: string; owner: string; name: string; finish: Finish };
type Item =
  | (Vault & { kind: "listing"; price: number })
  | (Vault & { kind: "loan"; principal: number; repayment: number; days: number; lender?: string })
  | (Vault & { kind: "schedule"; recipient: string; at: string; cancellable: boolean });
type Stream = { key: string; vault: string; funder: string; amount: number; days: number; stoppable: boolean; memo: string };

/** New people, so the market isn't two sellers; each starts with this much testnet NEAR. */
const PEOPLE: Record<string, number> = { ada: 0.3, mira: 0.3, tunde: 0.2, zara: 0.2 };
/** Top-ups for the accounts that already exist. */
const TOP_UPS: Record<string, number> = {};

const ITEMS: Item[] = [
  // For sale, from six sellers, 0.25 to 5 NEAR.
  { key: "gift", kind: "listing", owner: "mira", name: "🎁 A gift for whoever's next", finish: "ivory", price: 0.8 },
  { key: "graduation", kind: "listing", owner: "tunde", name: "🎂 Graduation fund", finish: "sage", price: 1.2 },
  { key: "bounty", kind: "listing", owner: "zara", name: "🏆 Hackathon bounty", finish: "champagne", price: 3 },
  { key: "letter", kind: "listing", owner: "ada", name: "💌 A love letter, sealed", finish: "midnight", price: 0.4 },
  { key: "college", kind: "listing", owner: "carol", name: "🐷 College fund", finish: "graphite", price: 5 },
  { key: "loot", kind: "listing", owner: "bob", name: "💰 Loot from the last quest", finish: "obsidian", price: 0.25 },
  { key: "coupon", kind: "listing", owner: "carol", name: "💰 Coupon stash", finish: "champagne", price: 1.8 },
  // Asking for a loan.
  { key: "rainy", kind: "loan", owner: "ada", name: "🐷 Rainy-day fund", finish: "sage", principal: 0.5, repayment: 0.52, days: 30 },
  { key: "hodl", kind: "loan", owner: "tunde", name: "🚀 HODL stack", finish: "obsidian", principal: 1, repayment: 1.06, days: 60 },
  { key: "pot", kind: "loan", owner: "mira", name: "🏆 Prize pot", finish: "champagne", principal: 0.3, repayment: 0.31, days: 14 },
  { key: "later", kind: "loan", owner: "zara", name: "⏳ Saved for later", finish: "ivory", principal: 0.8, repayment: 0.84, days: 90 },
  // Running: funded, due in a month or more.
  { key: "pizza", kind: "loan", owner: "bob", name: "🍕 Pizza night", finish: "graphite", principal: 0.3, repayment: 0.315, days: 30, lender: "alice" },
  { key: "emergency", kind: "loan", owner: "carol", name: "💰 Emergency stash", finish: "midnight", principal: 0.25, repayment: 0.26, days: 45, lender: "bob" },
  // Scheduled handovers.
  { key: "eighteenth", kind: "schedule", owner: "alice", name: "🎂 For Zara's 18th", finish: "ivory", recipient: "zara", at: "2027-06-01T10:00:00Z", cancellable: true },
  { key: "graduation-gift", kind: "schedule", owner: "mira", name: "🎁 Graduation gift", finish: "sage", recipient: "tunde", at: "2026-12-24T18:00:00Z", cancellable: false },
];

const STREAMS: Stream[] = [
  { key: "coupon-stream", vault: "coupon", funder: "alice", amount: 0.25, days: 90, stoppable: false, memo: "Pays whoever holds it, for 90 days" },
  { key: "allowance", vault: "eighteenth", funder: "alice", amount: 0.15, days: 365, stoppable: true, memo: "An allowance until her 18th" },
];

/* ---------- chain ---------- */

function account(id: string) {
  const { private_key } = JSON.parse(readFileSync(join(CREDS, `${id}.json`), "utf8"));
  return new Account(id, RPC, private_key);
}

async function rpc<T>(method: string, params: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = res.status === 429 ? { error: "rate limited" } : await res.json();
    const err = body.error ?? body.result?.error;
    if (err && attempt < 20 && /TIMEOUT|UNKNOWN_TRANSACTION|timeout|rate limited/i.test(JSON.stringify(err))) {
      await sleep(1500 + attempt * 500);
      continue;
    }
    if (err) throw new Error(`${method}: ${JSON.stringify(err).slice(0, 400)}`);
    return body.result as T;
  }
}

async function view<T>(contractId: string, method: string, args: object = {}): Promise<T> {
  const r = await rpc<{ result: number[] }>("query", { request_type: "call_function", finality: "final", account_id: contractId, method_name: method, args_base64: Buffer.from(JSON.stringify(args)).toString("base64") });
  return JSON.parse(Buffer.from(r.result).toString());
}

const balance = async (id: string) => BigInt((await rpc<{ amount: string }>("query", { request_type: "view_account", finality: "final", account_id: id })).amount);
async function exists(id: string) {
  try {
    await balance(id);
    return true;
  } catch {
    return false;
  }
}

type Outcome = { transaction: { hash: string }; status: { SuccessValue?: string; Failure?: unknown }; receipts_outcome: { outcome: { status: Record<string, unknown> } }[] };

/** Signs here, sends and waits for finality; fails loudly on any failed receipt. */
async function send(from: string, receiverId: string, acts: ReturnType<typeof actions.transfer>[], label: string) {
  const signed = await account(from).createSignedTransaction({ receiverId, actions: acts });
  const r = await rpc<Outcome>("send_tx", { signed_tx_base64: Buffer.from(signed.encode()).toString("base64"), wait_until: "FINAL" });
  const failures = [r.status.Failure, ...r.receipts_outcome.map((x) => x.outcome.status.Failure)].filter(Boolean);
  console.log(`${label}: ${failures.length ? "FAILED" : "ok"} · ${explorer(r.transaction.hash)}`);
  if (failures.length) throw new Error(`${label}: ${JSON.stringify(failures).slice(0, 300)}`);
  return { hash: r.transaction.hash, value: r.status.SuccessValue ? JSON.parse(Buffer.from(r.status.SuccessValue, "base64").toString() || "null") : null };
}
/** 60 Tgas by default: measured burns are 27 Tgas to create a vault and 9 to list one, and an account
 *  must hold the deposit plus the attached gas's price, so 150 Tgas would strand the small accounts. */
const call = (from: string, contract: string, method: string, args: object, deposit: bigint, label: string, gas = 60n * TGAS) =>
  send(from, contract, [actions.functionCall(method, args, gas, deposit)], label);

/* ---------- progress ---------- */

type Done = Record<string, { token_id?: string; txs: Record<string, string> }>;
const state: Done = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
function record(key: string, step: string, hash: string, tokenId?: string) {
  state[key] ??= { txs: {} };
  state[key].txs[step] = explorer(hash);
  if (tokenId) state[key].token_id = tokenId;
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}
const done = (key: string, step: string) => !!state[key]?.txs[step];

/* ---------- commands ---------- */

function needs() {
  const need: Record<string, bigint> = {};
  const add = (name: string, n: bigint) => (need[name] = (need[name] ?? 0n) + n);
  for (const i of ITEMS) {
    add(i.owner, CREATE_DEPOSIT + ESCROW_DEPOSIT + 20n * MILLI); // and about 0.02 NEAR of gas
    if (i.kind === "loan" && i.lender) add(i.lender, near(i.principal) + 5n * MILLI);
  }
  for (const s of STREAMS) add(s.funder, near(s.amount) + STREAM_STORAGE + 5n * MILLI);
  return need;
}

async function plan() {
  console.log(`From ${FUNDER} through ${PARENT}:`);
  for (const [name, n] of Object.entries(needs())) {
    const id = who(name);
    const has = (await exists(id)) ? await balance(id) : 0n;
    const gets = near(PEOPLE[name] ?? TOP_UPS[name] ?? 0);
    console.log(`  ${id.padEnd(34)} needs ~${fmt(n)}, has ${fmt(has)}, gets ${fmt(gets)}${has + gets < n ? "  ← SHORT" : ""}`);
  }
  for (const i of ITEMS) console.log(`  ${i.kind.padEnd(8)} ${i.name} (${i.owner})${state[i.key]?.token_id ? ` · vault ${state[i.key].token_id}` : ""}`);
}

async function accounts() {
  const total = near(Object.values(PEOPLE).reduce((s, n) => s + n, 0) + Object.values(TOP_UPS).reduce((s, n) => s + n, 0) + 0.03);
  const parentHas = await balance(PARENT!);
  if (parentHas < total && !done("accounts", "parent-top-up")) {
    // Only what the funder can spare: the rest of its balance pays for its own storage.
    const f = await rpc<{ amount: string; storage_usage: number }>("query", { request_type: "view_account", finality: "final", account_id: FUNDER });
    const spare = BigInt(f.amount) - BigInt(f.storage_usage) * 10n ** 19n - 20n * MILLI;
    const want = total - parentHas + 20n * MILLI;
    if (spare < want) throw new Error(`${FUNDER} can spare ${fmt(spare)}, ${PARENT} needs ${fmt(want)} more`);
    const r = await send(FUNDER, PARENT!, [actions.transfer(want)], `${FUNDER} tops up ${PARENT}`);
    record("accounts", "parent-top-up", r.hash);
  }
  for (const [name, amount] of Object.entries(PEOPLE)) {
    const id = who(name);
    if (await exists(id)) continue;
    const kp = KeyPair.fromRandom("ed25519");
    // Saved before the account exists, so the key can't be lost if the script stops halfway.
    writeFileSync(join(CREDS, `${id}.json`), JSON.stringify({ account_id: id, public_key: kp.getPublicKey().toString(), private_key: kp.toString() }), { mode: 0o600 });
    const r = await send(PARENT!, id, [actions.createAccount(), actions.transfer(near(amount)), actions.addFullAccessKey(kp.getPublicKey())], `create ${id}`);
    record("accounts", `create-${name}`, r.hash);
  }
  for (const [name, amount] of Object.entries(TOP_UPS)) {
    if (done("accounts", `top-up-${name}`)) continue;
    const r = await send(PARENT!, who(name), [actions.transfer(near(amount))], `top up ${who(name)}`);
    record("accounts", `top-up-${name}`, r.hash);
  }
}

async function mint(i: Item) {
  if (state[i.key]?.token_id) return state[i.key].token_id!;
  const r = await call(who(i.owner), BEARER, "create_vault", { name: i.name, finish: i.finish }, CREATE_DEPOSIT, `${i.owner} creates "${i.name}"`);
  const id = String(r.value);
  record(i.key, "create", r.hash, id);
  return id;
}

async function run() {
  for (const i of ITEMS) {
    const id = await mint(i);
    const owner = who(i.owner);
    if (i.kind === "listing" && !done(i.key, "list")) {
      await call(owner, MARKET, "deposit_for_listing", {}, ESCROW_DEPOSIT, `${i.owner} pays a listing deposit`, 20n * TGAS);
      const r = await call(owner, BEARER, "nft_transfer_call", { receiver_id: MARKET, token_id: id, msg: JSON.stringify({ price: near(i.price).toString() }) }, ONE_YOCTO, `${i.owner} lists vault ${id} for ${i.price} NEAR`);
      record(i.key, "list", r.hash);
    }
    if (i.kind === "loan") {
      const terms = { principal: near(i.principal).toString(), repayment: near(i.repayment).toString(), term_ns: (BigInt(i.days) * DAY_NS).toString() };
      if (!done(i.key, "pledge")) {
        await call(owner, LEND, "deposit_for_loan", {}, ESCROW_DEPOSIT, `${i.owner} pays a loan deposit`, 20n * TGAS);
        const r = await call(owner, BEARER, "nft_transfer_call", { receiver_id: LEND, token_id: id, msg: JSON.stringify(terms) }, ONE_YOCTO, `${i.owner} asks ${i.principal} NEAR against vault ${id}`);
        record(i.key, "pledge", r.hash);
      }
      if (i.lender && !done(i.key, "fund")) {
        const r = await call(who(i.lender), LEND, "fund", { token_id: id, repayment: terms.repayment, term_ns: terms.term_ns }, near(i.principal), `${i.lender} lends ${i.principal} NEAR on vault ${id}`);
        record(i.key, "fund", r.hash);
      }
    }
    if (i.kind === "schedule" && !done(i.key, "schedule")) {
      await call(owner, SCHEDULE, "deposit_for_schedule", {}, ESCROW_DEPOSIT, `${i.owner} pays a schedule deposit`, 20n * TGAS);
      const at = BigInt(Date.parse(i.at)) * 1_000_000n;
      const r = await call(owner, BEARER, "nft_transfer_call", { receiver_id: SCHEDULE, token_id: id, msg: JSON.stringify({ recipient: who(i.recipient), release_at_ns: at.toString(), cancellable: i.cancellable }) }, ONE_YOCTO, `${i.owner} schedules vault ${id} for ${i.recipient}`);
      record(i.key, "schedule", r.hash);
    }
  }
  for (const s of STREAMS) {
    if (done(s.key, "fund")) continue;
    const id = state[s.vault]?.token_id;
    if (!id) throw new Error(`no vault for ${s.vault}`);
    const r = await call(who(s.funder), EARN, "fund", { token_id: id, term_secs: String(s.days * 86_400), stoppable: s.stoppable, memo: s.memo }, near(s.amount) + STREAM_STORAGE, `${s.funder} streams ${s.amount} NEAR to vault ${id} over ${s.days} days`, 60n * TGAS);
    record(s.key, "fund", r.hash, id);
  }
  // What the contracts now say, for the report.
  const [listings, loans] = await Promise.all([view<unknown[]>(MARKET, "listings", { limit: 100 }), view<unknown[]>(LEND, "loans", { limit: 100 })]);
  const report = { measured_at: new Date().toISOString(), seeded: state, market_listings: listings.length, loans: loans.length };
  mkdirSync(REPORTS, { recursive: true });
  const file = join(REPORTS, `testnet-seed-${report.measured_at.replace(/[:]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`market listings: ${listings.length} · loans: ${loans.length} · report: ${file}`);
}

/**
 * Each seeded vault's three addresses, to send it testnet coins by hand. Solana devnet's RPC faucet
 * is closed to scripts (it answers 410 and points to faucet.solana.com), so nothing here asks a faucet.
 */
async function addresses() {
  for (const i of ITEMS) {
    const id = state[i.key]?.token_id;
    if (!id) continue;
    const v = await view<{ btc_address: string | null; evm_address: string | null; sol_address: string | null }>(BEARER, "vault", { token_id: id });
    console.log(`No. ${id.padStart(4, "0")}  ${i.name}\n  BTC (testnet4)    ${v.btc_address}\n  ETH (Base Sepolia) ${v.evm_address}\n  SOL (devnet)      ${v.sol_address}`);
  }
}

const [cmd] = process.argv.slice(2);
if (cmd === "plan") await plan();
else if (cmd === "accounts") await accounts();
else if (cmd === "run") await run();
else if (cmd === "addresses") await addresses();
else console.log("usage: node spike/seed-testnet.ts plan|accounts|run|addresses");
