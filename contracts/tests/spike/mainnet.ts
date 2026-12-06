/**
 * One Bearer vault on NEAR mainnet, with real transfers out of it on Base and Solana.
 *
 * The contract is the exact build locked on testnet (contracts/res/bearer.wasm, reproducibly built
 * from 71f194e), initialised for mainnet: NEAR's MPC signer `v1.signer` and Base (chain 8453).
 * Solana needs no setting: its transactions don't name a cluster. Bitcoin is left out: the build
 * shows and accepts only testnet4 (`tb1`) addresses and wasn't made for mainnet Bitcoin. Its
 * signatures aren't tied to a network (internal audit B3), so that check guards against typos, not
 * mainnet coins: don't send mainnet BTC to a vault's address.
 *
 * Every step that spends NEAR or ETH is run by the person whose accounts they are, and refuses to
 * run unless CONFIRM_MAINNET names that step. Read-only steps need no confirmation.
 *
 *   MAINNET_PARENT=you.near node spike/mainnet.ts plan                              # read-only
 *   CONFIRM_MAINNET=deploy    … node spike/mainnet.ts deploy     # parent pays ~3.6 NEAR for bearervault.near
 *   CONFIRM_MAINNET=create    … node spike/mainnet.ts create     # holder mints vault 1, 0.05 NEAR
 *   (the holder sends a little ETH on Base and SOL on Solana to the vault's addresses, from their own wallets)
 *   node spike/mainnet.ts status                                                    # read-only
 *   CONFIRM_MAINNET=handover  … node spike/mainnet.ts handover   # holder hands it on, sealed
 *   CONFIRM_MAINNET=withdraw  BASE_TO=0x… SOL_TO=… node spike/mainnet.ts withdraw
 *                             # recipient opens it and asks for both transfers in one NEAR transaction;
 *                             # MPC signs; the Solana one is checked and sent at once (its blockhash
 *                             # lasts about a minute)
 *   CONFIRM_MAINNET=broadcast … node spike/mainnet.ts broadcast  # the signed Base transfer, sent to Base
 *   CONFIRM_LOCK=bearervault.near node spike/mainnet.ts lock     # delete the contract's key
 *
 * Accounts: MAINNET_PARENT (pays for the contract account), MAINNET_CONTRACT (default
 * bearervault.near, created through the `near` registrar; a sub-account of the parent works too),
 * MAINNET_HOLDER (default the parent), MAINNET_RECIPIENT (a second account).
 * Keys come from ~/.near-credentials/mainnet, never the repo, and are never printed.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Account, KeyPair, PublicKey, actions } from "near-api-js";
import { PublicKey as SolPublicKey, SystemInstruction, SystemProgram, Transaction as SolTransaction } from "@solana/web3.js";
import { decodeFunctionResult, encodeFunctionData, getAddress, parseTransaction, recoverTransactionAddress, type TransactionSerializedEIP1559 } from "viem";

const RPC = process.env.NEAR_MAINNET_RPC ?? "https://rpc.mainnet.fastnear.com";
const BASE_RPC = process.env.BASE_MAINNET_RPC ?? "https://mainnet.base.org";
const BASE_CHAIN_ID = 8453;
const SOL_RPC = process.env.SOLANA_MAINNET_RPC ?? "https://api.mainnet-beta.solana.com";
/** Solana mainnet-beta's genesis hash: plan refuses any other cluster. */
const SOL_MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
/** One signature's fee, paid by the vault's own address. */
const SOL_FEE = 5000n;
const SIGNER = "v1.signer";
/** What bearer.testnet runs: the locked, reproducible build. Mainnet runs the same bytes. */
const TESTNET_TWIN = "bearer.testnet";
const WASM = join(import.meta.dirname, "..", "..", "res", "bearer.wasm");
const BASE_URI = "https://bearer-near.vercel.app/nft/mainnet";

const PARENT = process.env.MAINNET_PARENT;
const CONTRACT = process.env.MAINNET_CONTRACT ?? "bearervault.near";
/** Creates `<name>.near` accounts: `create_account({ new_account_id, new_public_key })`, the attached NEAR as their balance. */
const REGISTRAR = "near";
/** What the parent needs before deploy: the contract's NEAR, the first vault's 0.05, and gas. */
const PARENT_NEEDS = (contractNear: bigint) => contractNear + 150n * MILLI;
const HOLDER = process.env.MAINNET_HOLDER ?? PARENT;
const RECIPIENT = process.env.MAINNET_RECIPIENT;
const TOKEN_ID = process.env.MAINNET_TOKEN_ID ?? "1";
const CREDS = join(homedir(), ".near-credentials", "mainnet");

const MILLI = 10n ** 21n;
const TGAS = 10n ** 12n;
const ONE_YOCTO = 1n;
/** 345 KB of code at 1 NEAR per 100 KB is 3.45 NEAR; the rest covers state and the contract's own gas. */
const CONTRACT_NEAR = BigInt(Math.round(Number(process.env.MAINNET_CONTRACT_NEAR ?? "3.6") * 1000)) * MILLI;
/** The same settings as bearer.testnet, with Base mainnet in place of Base Sepolia. */
const CONFIG = {
  evm_chain_ids: [BASE_CHAIN_ID],
  max_btc_inputs: 4,
  create_deposit: (50n * MILLI).toString(),
  withdraw_deposit: (10n * MILLI).toString(),
  mpc_sign_deposit: "1",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const explorer = (hash: string) => `https://nearblocks.io/txns/${hash}`;
const baseExplorer = (hash: string) => `https://basescan.org/tx/${hash}`;
const solExplorer = (sig: string) => `https://explorer.solana.com/tx/${sig}`;
const sol = (lamports: bigint) => `${(Number(lamports) / 1e9).toFixed(9)} SOL`;
const near = (yocto: bigint) => `${(Number(yocto / 10n ** 18n) / 1e6).toFixed(6)} NEAR`;
const eth = (wei: bigint) => `${(Number(wei / 10n ** 9n) / 1e9).toFixed(9)} ETH`;

function need<T>(value: T | null | undefined, what: string): T {
  if (!value) throw new Error(`Set ${what}.`);
  return value;
}

function confirm(step: string) {
  if (process.env.CONFIRM_MAINNET !== step) throw new Error(`This step spends real funds on mainnet. Run it again with CONFIRM_MAINNET=${step}.`);
}

/** near-cli writes <id>.json; near-cli-rs's legacy keychain also writes <id>/<public key>.json. */
function keyFile(id: string) {
  const flat = join(CREDS, `${id}.json`);
  if (existsSync(flat)) return flat;
  const dir = join(CREDS, id);
  const file = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(".json")) : undefined;
  return file ? join(dir, file) : null;
}

function account(id: string) {
  const file = keyFile(id);
  if (!file) throw new Error(`No key for ${id} in ${CREDS}. Import it first (near-cli-rs: near account import-account, then save to the legacy keychain).`);
  const { private_key } = JSON.parse(readFileSync(file, "utf8"));
  return new Account(id, RPC, private_key);
}

async function rpc<T>(method: string, params: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = await res.json();
    const err = body.error ?? body.result?.error;
    if (err && attempt < 20 && /TIMEOUT|UNKNOWN_TRANSACTION|timeout|429/i.test(JSON.stringify(err))) {
      await sleep(1500);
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

const viewAccount = (id: string) => rpc<{ amount: string; locked: string; code_hash: string; storage_usage: number }>("query", { request_type: "view_account", finality: "final", account_id: id });
const keyCount = async (id: string) => (await rpc<{ keys: unknown[] }>("query", { request_type: "view_access_key_list", finality: "final", account_id: id })).keys.length;
async function exists(id: string) {
  try {
    await viewAccount(id);
    return true;
  } catch {
    return false;
  }
}

async function baseRpc<T>(method: string, params: unknown[]): Promise<T> {
  const body = await fetch(BASE_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
  if (body.error) throw new Error(`Base ${method}: ${JSON.stringify(body.error).slice(0, 300)}`);
  return body.result as T;
}

async function solRpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const body = await fetch(SOL_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
  if (body.error) throw new Error(`Solana ${method}: ${JSON.stringify(body.error).slice(0, 300)}`);
  return body.result as T;
}
const solBalance = async (address: string) => BigInt((await solRpc<{ value: number }>("getBalance", [address, { commitment: "confirmed" }])).value);

/** base58(sha256(wasm)), NEAR's code hash. */
function codeHashOf(bytes: Buffer) {
  const digest = createHash("sha256").update(bytes).digest();
  const a = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${digest.toString("hex")}`);
  let s = "";
  while (n > 0n) {
    s = a[Number(n % 58n)] + s;
    n /= 58n;
  }
  return s;
}

type Outcome = {
  transaction: { hash: string };
  status: { SuccessValue?: string; Failure?: unknown };
  receipts_outcome: { outcome: { executor_id: string; gas_burnt: number; status: Record<string, unknown>; logs: string[] } }[];
};

async function send(who: Account, receiverId: string, acts: ReturnType<typeof actions.functionCall>[], label: string) {
  const signed = await who.createSignedTransaction({ receiverId, actions: acts });
  const r = await rpc<Outcome>("send_tx", { signed_tx_base64: Buffer.from(signed.encode()).toString("base64"), wait_until: "FINAL" });
  const failures = [r.status.Failure, ...r.receipts_outcome.map((x) => x.outcome.status.Failure)].filter(Boolean);
  const gas = r.receipts_outcome.reduce((s, x) => s + BigInt(x.outcome.gas_burnt), 0n);
  console.log(`${label}: ${failures.length ? `FAILED ${JSON.stringify(failures).slice(0, 300)}` : "ok"} · ${(Number(gas / 10n ** 9n) / 1000).toFixed(1)} Tgas · ${explorer(r.transaction.hash)}`);
  if (failures.length) throw new Error(`${label} failed`);
  return r;
}

function saveReport(name: string, data: unknown) {
  const dir = join(import.meta.dirname, "reports");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}-${new Date().toISOString().replace(/[:]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2));
  console.log(`report: ${file}`);
}

type VaultView = { token_id: string; owner_id: string; state: { kind: string }; signatures_requested: number; withdrawal_count: number; evm_address: string | null; sol_address: string | null; keys: unknown };
type Withdrawal = { index: number; status: string; error: string | null; signed_raw_tx: string | null; payload_hashes: string[]; params?: { chain?: string } };

const isSealed = (v: VaultView) => v.state.kind === "sealed" && v.signatures_requested === 0;

/* ---------- commands ---------- */

async function plan() {
  const wasm = readFileSync(WASM);
  const hash = codeHashOf(wasm);
  const twin = await fetch("https://test.rpc.fastnear.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { request_type: "view_account", finality: "final", account_id: TESTNET_TWIN } }) }).then((r) => r.json());
  console.log(`build: contracts/res/bearer.wasm, ${wasm.length.toLocaleString("en-US")} bytes, code hash ${hash} (${twin.result?.code_hash === hash ? "the same as" : "DIFFERENT from"} ${TESTNET_TWIN})`);
  console.log(`signer: ${SIGNER} ${await view<string>(SIGNER, "version")}`);
  console.log(`Base: chain ${parseInt(await baseRpc<string>("eth_chainId", []), 16)} at ${BASE_RPC}`);
  const genesis = await solRpc<string>("getGenesisHash");
  console.log(`Solana: ${genesis === SOL_MAINNET_GENESIS ? "mainnet-beta" : `NOT mainnet-beta (genesis ${genesis})`} at ${SOL_RPC}`);
  console.log("Bitcoin: left out; this build shows and accepts only testnet4 (tb1) addresses. Don't send mainnet BTC to a vault");
  for (const [role, id] of [["parent", PARENT], ["contract", CONTRACT], ["holder", HOLDER], ["recipient", RECIPIENT]] as const) {
    if (!id) {
      console.log(`${role}: not set`);
      continue;
    }
    const there = await exists(id);
    const balance = there ? near(BigInt((await viewAccount(id)).amount)) : "";
    console.log(`${role}: ${id} · ${there ? `exists, ${balance}` : "doesn't exist yet"} · key on this machine: ${keyFile(id) ? "yes" : "no"}`);
  }
  if (CONTRACT && PARENT) console.log(`the contract account is ${CONTRACT}, ${createdBy(CONTRACT, PARENT)}`);
  if (PARENT && (await exists(PARENT)) && !(await exists(CONTRACT))) {
    const has = BigInt((await viewAccount(PARENT)).amount);
    const needs = PARENT_NEEDS(CONTRACT_NEAR);
    console.log(has >= needs ? `${PARENT} has enough for deploy and the first vault` : `${PARENT} is short: it has ${near(has)} and needs about ${near(needs)}, so ${near(needs - has)} more`);
  }
  console.log(`
Costs, all real:
  deploy     the parent sends ${near(CONTRACT_NEAR)} to ${CONTRACT}: ~3.45 NEAR of it pays for the code's storage
             and stays there; after the lock nobody can take any of it out
  create     the holder attaches 0.05 NEAR (the vault's storage) and ~0.01 NEAR of gas
  deposit    the holder sends a little ETH on Base and SOL on Solana to the vault's addresses, from their own wallets
  handover   1 yoctoNEAR and ~0.001 NEAR of gas
  withdraw   the recipient attaches 0.01 NEAR + 1 yoctoNEAR per chain (each record) and ~0.03 NEAR of gas
  broadcast  Base gas and its L1 fee, paid from the vault's ETH; Solana's 5,000-lamport fee, from its SOL`);
}

/** How the contract account comes to exist: the parent's own sub-account, or a `.near` name from the registrar. */
function createdBy(id: string, parent: string) {
  if (id.endsWith(`.${parent}`)) return `a sub-account ${parent} creates`;
  if (/^[a-z0-9_-]+\.near$/.test(id)) return `created through the registrar \`${REGISTRAR}\`, paid by ${parent}`;
  throw new Error(`${id} is neither a sub-account of ${parent} nor a <name>.near account`);
}

async function deploy() {
  confirm("deploy");
  const parent = need(PARENT, "MAINNET_PARENT");
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  const wasm = readFileSync(WASM);
  const hash = codeHashOf(wasm);

  if (!(await exists(id))) {
    const how = createdBy(id, parent);
    const has = BigInt((await viewAccount(parent)).amount);
    if (has < PARENT_NEEDS(CONTRACT_NEAR)) throw new Error(`${parent} has ${near(has)}; deploy and the first vault need about ${near(PARENT_NEEDS(CONTRACT_NEAR))}. Nothing was sent.`);
    // Saved before the account exists, so the key can't be lost if the script stops halfway. A rerun
    // reuses it: a creation still in flight from an earlier run then lands with a key we hold.
    const saved = keyFile(id);
    const kp = saved ? KeyPair.fromString(JSON.parse(readFileSync(saved, "utf8")).private_key) : KeyPair.fromRandom("ed25519");
    if (!saved) {
      mkdirSync(CREDS, { recursive: true });
      writeFileSync(join(CREDS, `${id}.json`), JSON.stringify({ account_id: id, public_key: kp.getPublicKey().toString(), private_key: kp.toString() }), { mode: 0o600 });
    }
    let r: Outcome;
    if (id.endsWith(`.${parent}`)) {
      r = (await account(parent).createSubAccount({ accountOrPrefix: id, publicKey: kp.getPublicKey(), nearToTransfer: CONTRACT_NEAR })) as unknown as Outcome;
    } else {
      // The registrar answers false, and returns the NEAR, if it couldn't create the account.
      r = await send(account(parent), REGISTRAR, [actions.functionCall("create_account", { new_account_id: id, new_public_key: kp.getPublicKey().toString() }, 100n * TGAS, CONTRACT_NEAR)], `${parent} pays the registrar for ${id}`);
      const created = Buffer.from(r.status.SuccessValue ?? "", "base64").toString();
      if (created !== "true" || !(await exists(id))) throw new Error(`the registrar didn't create ${id} (it answered ${created || "nothing"}); its NEAR goes back to ${parent}`);
    }
    console.log(`${id}: ${how}, with ${near(CONTRACT_NEAR)} · ${explorer(r.transaction.hash)}`);
  }
  if ((await viewAccount(id)).code_hash !== hash) {
    const r = (await account(id).deployContract(wasm)) as unknown as Outcome;
    console.log(`${id}: deployed contracts/res/bearer.wasm · ${explorer(r.transaction.hash)}`);
  }
  let initialised = true;
  try {
    await view(id, "get_config");
  } catch {
    initialised = false;
  }
  if (!initialised) await send(account(id), id, [actions.functionCall("new", { signer_id: SIGNER, config: CONFIG, base_uri: BASE_URI }, 30n * TGAS, 0n)], `${id}: initialise for ${SIGNER} and Base`);

  const a = await viewAccount(id);
  const report = { measured_at: new Date().toISOString(), contract: id, code_hash: a.code_hash, same_as_testnet_build: a.code_hash === hash, signer: SIGNER, signer_version: await view<string>(SIGNER, "version"), config: await view(id, "get_config"), metadata: await view(id, "nft_metadata"), balance: near(BigInt(a.amount)), storage_bytes: a.storage_usage, keys: await keyCount(id) };
  console.log(JSON.stringify(report, null, 2));
  saveReport("mainnet-deploy", report);
}

async function create() {
  confirm("create");
  const holder = need(HOLDER, "MAINNET_HOLDER");
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  const name = process.env.MAINNET_VAULT_NAME ?? "The first mainnet vault";
  const r = await send(account(holder), id, [actions.functionCall("create_vault", { name, finish: "champagne" }, 100n * TGAS, 50n * MILLI)], `${holder} creates a vault`);
  const tokenId = JSON.parse(Buffer.from(r.status.SuccessValue ?? "", "base64").toString() || "null") as string | null;
  let v: VaultView | null = null;
  for (let i = 0; i < 60 && !v?.evm_address; i++) {
    if (i) await sleep(1000);
    v = await view<VaultView | null>(id, "vault", { token_id: tokenId ?? TOKEN_ID });
  }
  console.log(`vault ${v?.token_id}: owner ${v?.owner_id}, Base address ${v?.evm_address}, Solana address ${v?.sol_address}`);
  console.log(`Next, from your own wallets: a little ETH on Base mainnet (chain ${BASE_CHAIN_ID}) to ${v?.evm_address}, and a little SOL on Solana mainnet to ${v?.sol_address}.`);
  saveReport("mainnet-create", { measured_at: new Date().toISOString(), contract: id, holder, tx: explorer(r.transaction.hash), vault: v });
}

async function status() {
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  const v = await view<VaultView | null>(id, "vault", { token_id: TOKEN_ID });
  if (!v) return console.log(`${id}: no vault ${TOKEN_ID}`);
  console.log(`vault ${v.token_id}: owner ${v.owner_id}, state ${JSON.stringify(v.state)}, signatures ${v.signatures_requested}, withdrawals ${v.withdrawal_count}`);
  if (v.evm_address) {
    const [balance, nonce] = await Promise.all([baseRpc<string>("eth_getBalance", [v.evm_address, "latest"]), baseRpc<string>("eth_getTransactionCount", [v.evm_address, "latest"])]);
    console.log(`Base ${v.evm_address}: ${eth(BigInt(balance))}, nonce ${parseInt(nonce, 16)}`);
  }
  if (v.sol_address) console.log(`Solana ${v.sol_address}: ${sol(await solBalance(v.sol_address))}`);
  const ws = await view<Withdrawal[]>(id, "withdrawals", { token_id: TOKEN_ID, from_index: 0, limit: 20 });
  for (const w of ws) console.log(`withdrawal ${w.index} (${w.params?.chain ?? "?"}): ${w.status}${w.error ? ` (${w.error})` : ""}`);
  console.log(`${id}: ${await keyCount(id)} key(s)`);
}

async function handover() {
  confirm("handover");
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  const holder = need(HOLDER, "MAINNET_HOLDER");
  const recipient = need(RECIPIENT, "MAINNET_RECIPIENT");
  if (!(await exists(recipient))) throw new Error(`${recipient} doesn't exist`);
  const v = need(await view<VaultView | null>(id, "vault", { token_id: TOKEN_ID }), `a vault ${TOKEN_ID}`);
  if (v.owner_id !== holder) throw new Error(`vault ${TOKEN_ID} is ${v.owner_id}'s, not ${holder}'s`);
  if (!isSealed(v)) throw new Error(`vault ${TOKEN_ID} isn't sealed with 0 signatures: ${JSON.stringify(v.state)}, ${v.signatures_requested}`);
  const balance = v.evm_address ? BigInt(await baseRpc<string>("eth_getBalance", [v.evm_address, "latest"])) : 0n;
  const lamports = v.sol_address ? await solBalance(v.sol_address) : 0n;
  if (!balance && !lamports) throw new Error(`the vault's Base and Solana addresses hold nothing yet; deposit first`);
  const r = await send(account(holder), id, [actions.functionCall("nft_transfer", { receiver_id: recipient, token_id: TOKEN_ID }, 30n * TGAS, ONE_YOCTO)], `${holder} hands vault ${TOKEN_ID} to ${recipient}, sealed, holding ${eth(balance)} and ${sol(lamports)}`);
  const after = await view<VaultView>(id, "vault", { token_id: TOKEN_ID });
  saveReport("mainnet-handover", { measured_at: new Date().toISOString(), contract: id, from: holder, to: recipient, base_balance_wei: balance.toString(), sol_balance_lamports: lamports.toString(), tx: explorer(r.transaction.hash), after });
}

/** The OP-stack L1 data fee comes on top of gas, so the vault keeps an upper bound of it back. */
async function l1FeeUpperBound(size: number) {
  const abi = [{ type: "function", name: "getL1FeeUpperBound", stateMutability: "view", inputs: [{ name: "_unsignedTxSize", type: "uint256" }], outputs: [{ type: "uint256" }] }] as const;
  const data = encodeFunctionData({ abi, functionName: "getL1FeeUpperBound", args: [BigInt(size)] });
  const out = await baseRpc<`0x${string}`>("eth_call", [{ to: "0x420000000000000000000000000000000000000F", data }, "latest"]);
  return decodeFunctionResult({ abi, functionName: "getL1FeeUpperBound", data: out });
}

/** Waits for a withdrawal record to leave `pending`: signed, or failed. */
async function settled(id: string, index: number) {
  let w: Withdrawal | undefined;
  for (let i = 0; i < 240; i++) {
    w = (await view<Withdrawal[]>(id, "withdrawals", { token_id: TOKEN_ID, from_index: index, limit: 1 }))[0];
    if (w && w.status !== "pending") break;
    await sleep(500);
  }
  return w;
}

/**
 * The recipient opens the vault (if it's still sealed) and asks for a transfer out on each chain it
 * names, all in one NEAR transaction: BASE_TO for everything on Base but its fees, SOL_TO for
 * everything on Solana but its fee. Each signed transaction is checked against what was asked for.
 * The Solana one is sent at once, since its blockhash lasts about a minute; the Base one waits for
 * `broadcast`.
 */
async function withdraw() {
  confirm("withdraw");
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  const recipient = need(RECIPIENT, "MAINNET_RECIPIENT");
  const baseTo = process.env.BASE_TO ? getAddress(process.env.BASE_TO) : null;
  const solTo = process.env.SOL_TO ? new SolPublicKey(process.env.SOL_TO).toBase58() : null;
  if (!baseTo && !solTo) throw new Error("Set BASE_TO (a Base address), SOL_TO (a Solana address), or both.");
  const v = need(await view<VaultView | null>(id, "vault", { token_id: TOKEN_ID }), `a vault ${TOKEN_ID}`);
  if (v.owner_id !== recipient) throw new Error(`vault ${TOKEN_ID} is ${v.owner_id}'s, not ${recipient}'s`);

  const acts: ReturnType<typeof actions.functionCall>[] = [];
  const legs: { chain: "evm" | "sol"; index: number; amount: bigint; params: Record<string, string> }[] = [];
  let index = v.withdrawal_count;

  if (baseTo) {
    const from = need(v.evm_address, "a vault with keys");
    const [balanceHex, nonceHex, block, tipHex] = await Promise.all([
      baseRpc<string>("eth_getBalance", [from, "latest"]),
      baseRpc<string>("eth_getTransactionCount", [from, "pending"]),
      baseRpc<{ baseFeePerGas: string }>("eth_getBlockByNumber", ["latest", false]),
      baseRpc<string>("eth_maxPriorityFeePerGas", []),
    ]);
    const balance = BigInt(balanceHex);
    const tip = BigInt(tipHex) > 1_000_000n ? BigInt(tipHex) : 1_000_000n;
    const maxFee = 2n * BigInt(block.baseFeePerGas) + tip;
    const l1 = await l1FeeUpperBound(150);
    const keep = 21_000n * maxFee + 2n * l1;
    const amount = balance - keep;
    if (amount <= 0n) throw new Error(`the vault holds ${eth(balance)} on Base, less than the ${eth(keep)} its fees need`);
    const params = { chain_id: String(BASE_CHAIN_ID), nonce: String(parseInt(nonceHex, 16)), to: baseTo, amount_wei: amount.toString(), gas_limit: "21000", max_fee_per_gas: maxFee.toString(), max_priority_fee_per_gas: tip.toString() };
    console.log(`Base: withdrawing ${eth(amount)} of ${eth(balance)} to ${baseTo}; keeping ${eth(keep)} for gas and the L1 fee`);
    acts.push(actions.functionCall("withdraw_evm", { token_id: TOKEN_ID, params }, 120n * TGAS, 10n * MILLI + ONE_YOCTO));
    legs.push({ chain: "evm", index: index++, amount, params });
  }

  if (solTo) {
    const from = need(v.sol_address, "a vault with keys");
    const [balance, toBalance, rent] = await Promise.all([solBalance(from), solBalance(solTo), solRpc<number>("getMinimumBalanceForRentExemption", [0])]);
    const amount = balance - SOL_FEE;
    if (amount <= 0n) throw new Error(`the vault holds ${sol(balance)} on Solana, not more than the ${sol(SOL_FEE)} fee`);
    if (toBalance === 0n && amount < BigInt(rent)) throw new Error(`${solTo} is empty, and Solana refuses less than ${sol(BigInt(rent))} into an empty address`);
    // Fetched last, just before the NEAR transaction: the signed transfer must reach Solana within about a minute.
    const { value } = await solRpc<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const params = { recent_blockhash: value.blockhash, to: solTo, lamports: amount.toString() };
    console.log(`Solana: withdrawing ${sol(amount)} of ${sol(balance)} to ${solTo}; the vault pays the ${sol(SOL_FEE)} fee`);
    acts.push(actions.functionCall("withdraw_sol", { token_id: TOKEN_ID, params }, 60n * TGAS, 10n * MILLI + ONE_YOCTO));
    legs.push({ chain: "sol", index: index++, amount, params });
  }

  if (isSealed(v)) acts.unshift(actions.functionCall("break_seal", { token_id: TOKEN_ID }, 30n * TGAS, ONE_YOCTO));
  const r = await send(account(recipient), id, acts, `${recipient} ${isSealed(v) ? "breaks the seal and " : ""}asks for ${legs.map((l) => (l.chain === "evm" ? "the Base" : "the Solana")).join(" and ")} transfer to be signed`);

  for (const leg of legs) {
    const w = await settled(id, leg.index);
    if (!w?.signed_raw_tx) throw new Error(`withdrawal ${leg.index} (${leg.chain}): ${w?.status} ${w?.error ?? ""}`);
    const rawHex = w.signed_raw_tx.replace(/^0x/, "");

    if (leg.chain === "evm") {
      const raw = `0x${rawHex}` as TransactionSerializedEIP1559;
      const tx = parseTransaction(raw);
      const signer = await recoverTransactionAddress({ serializedTransaction: raw });
      const checks = { from_vault: signer === getAddress(need(v.evm_address, "")), chain: tx.chainId === BASE_CHAIN_ID, to: !!tx.to && getAddress(tx.to) === baseTo, value: tx.value === leg.amount };
      console.log(`Base, signed: ${JSON.stringify(checks)}`);
      if (!Object.values(checks).every(Boolean)) throw new Error("the signed Base transaction isn't the one asked for");
      saveReport("mainnet-withdraw", { measured_at: new Date().toISOString(), contract: id, by: recipient, tx: explorer(r.transaction.hash), chain: "base", index: leg.index, params: leg.params, payload_hashes: w.payload_hashes, raw_tx: raw, checks });
      console.log(`Next: CONFIRM_MAINNET=broadcast MAINNET_WITHDRAWAL=${leg.index} node spike/mainnet.ts broadcast`);
      continue;
    }

    const tx = SolTransaction.from(Buffer.from(rawHex, "hex"));
    const ix = tx.instructions.length === 1 ? tx.instructions[0] : null;
    const transfer = ix && ix.programId.equals(SystemProgram.programId) ? SystemInstruction.decodeTransfer(ix) : null;
    const checks = {
      from_vault: tx.feePayer?.toBase58() === v.sol_address && transfer?.fromPubkey.toBase58() === v.sol_address,
      to: transfer?.toPubkey.toBase58() === solTo,
      lamports: transfer?.lamports === leg.amount,
      signature_valid: tx.verifySignatures(),
      one_transfer_only: !!transfer,
    };
    console.log(`Solana, signed: ${JSON.stringify(checks)}`);
    if (!Object.values(checks).every(Boolean)) throw new Error("the signed Solana transaction isn't the one asked for");
    const signature = await solRpc<string>("sendTransaction", [Buffer.from(rawHex, "hex").toString("base64"), { encoding: "base64" }]);
    console.log(`sent to Solana: ${solExplorer(signature)}`);
    let status: { confirmationStatus: string | null; err: unknown } | null = null;
    for (let i = 0; i < 60 && !(status && (status.err || status.confirmationStatus === "finalized")); i++) {
      if (i) await sleep(2000);
      status = (await solRpc<{ value: ({ confirmationStatus: string | null; err: unknown } | null)[] }>("getSignatureStatuses", [[signature], { searchTransactionHistory: true }])).value[0];
    }
    console.log(`Solana: ${status ? (status.err ? `FAILED ${JSON.stringify(status.err)}` : status.confirmationStatus) : "not seen yet; check the explorer"}`);
    saveReport("mainnet-withdraw-sol", { measured_at: new Date().toISOString(), contract: id, by: recipient, tx: explorer(r.transaction.hash), chain: "solana", index: leg.index, params: leg.params, payload_hashes: w.payload_hashes, raw_tx: rawHex, checks, solana_tx: solExplorer(signature), signature, status });
  }
}

async function broadcast() {
  confirm("broadcast");
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  const v = need(await view<VaultView | null>(id, "vault", { token_id: TOKEN_ID }), `a vault ${TOKEN_ID}`);
  const all = await view<Withdrawal[]>(id, "withdrawals", { token_id: TOKEN_ID, from_index: 0, limit: Math.max(v.withdrawal_count, 1) });
  // The newest Base transfer, unless MAINNET_WITHDRAWAL names one. Solana's is sent by withdraw itself.
  const w = process.env.MAINNET_WITHDRAWAL ? all.find((x) => x.index === Number(process.env.MAINNET_WITHDRAWAL)) : [...all].reverse().find((x) => x.params?.chain === "evm");
  const index = w?.index ?? -1;
  if (w?.params?.chain !== "evm") throw new Error(`withdrawal ${index} isn't a Base transfer; withdraw sends the Solana one as soon as it's signed`);
  if (!w.signed_raw_tx) throw new Error(`withdrawal ${index} isn't signed`);
  const raw = `0x${w.signed_raw_tx.replace(/^0x/, "")}`;
  const hash = await baseRpc<string>("eth_sendRawTransaction", [raw]);
  console.log(`sent to Base: ${baseExplorer(hash)}`);
  let receipt: { status: string; blockNumber: string; gasUsed: string; effectiveGasPrice: string; l1Fee?: string } | null = null;
  for (let i = 0; i < 60 && !receipt; i++) {
    if (i) await sleep(2000);
    receipt = await baseRpc("eth_getTransactionReceipt", [hash]);
  }
  if (!receipt) throw new Error(`no receipt yet for ${hash}; run status later`);
  console.log(`block ${parseInt(receipt.blockNumber, 16)}, status ${receipt.status === "0x1" ? "success" : "FAILED"}`);
  saveReport("mainnet-broadcast", { measured_at: new Date().toISOString(), contract: id, index, base_tx: baseExplorer(hash), hash, block: parseInt(receipt.blockNumber, 16), status: receipt.status, gas_used: parseInt(receipt.gasUsed, 16), effective_gas_price_wei: BigInt(receipt.effectiveGasPrice).toString(), l1_fee_wei: receipt.l1Fee ? BigInt(receipt.l1Fee).toString() : null });
}

/** Deletes every key on the contract account (T11), only if it runs exactly contracts/res/bearer.wasm. */
async function lock() {
  const id = need(CONTRACT, "MAINNET_CONTRACT");
  if (process.env.CONFIRM_LOCK !== id) throw new Error(`Locking ${id} can't be undone. Run again with CONFIRM_LOCK=${id}.`);
  const expected = codeHashOf(readFileSync(WASM));
  const { code_hash } = await viewAccount(id);
  if (code_hash !== expected) throw new Error(`${id} runs ${code_hash}, not contracts/res/bearer.wasm (${expected}); refusing to lock`);
  type Keys = { keys: { public_key: string }[] };
  const { keys } = await rpc<Keys>("query", { request_type: "view_access_key_list", finality: "final", account_id: id });
  if (!keys.length) return console.log(`${id} is already locked`);
  const own = (JSON.parse(readFileSync(need(keyFile(id), `a key file for ${id}`), "utf8")) as { public_key: string }).public_key;
  const ordered = [...keys.filter((k) => k.public_key !== own), ...keys.filter((k) => k.public_key === own)];
  const r = (await account(id).signAndSendTransaction({ receiverId: id, actions: ordered.map((k) => actions.deleteKey(PublicKey.fromString(k.public_key))), waitUntil: "FINAL" })) as unknown as Outcome;
  const after = await keyCount(id);
  const report = { measured_at: new Date().toISOString(), contract: id, code_hash, deleted_keys: ordered.map((k) => k.public_key), tx: explorer(r.transaction.hash), keys_after: after };
  console.log(JSON.stringify(report, null, 2));
  saveReport("mainnet-lock", report);
  if (after) throw new Error(`${id} still has ${after} key(s)`);
}

const [cmd] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = { plan, deploy, create, status, handover, withdraw, broadcast, lock };
if (commands[cmd]) await commands[cmd]();
else console.log(`usage: node spike/mainnet.ts ${Object.keys(commands).join("|")}`);
