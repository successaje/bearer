/**
 * Testnet coins for the demo vaults (No. 0042–0056, made by seed-testnet.ts), so the market and
 * lending cards show what's inside them. Faucets need a person: each asks for a CAPTCHA or a sign-in,
 * and Solana's allows about 2 requests per 8 hours. So a person asks each faucet once, into one
 * funding address per chain, and this splits what arrived across the vaults: one Solana transaction,
 * one Bitcoin transaction, and one Base transfer per vault.
 *
 *   node spike/fill-testnet.ts funders                # make (once) and print the funding addresses
 *   node spike/fill-testnet.ts plan                   # what each funder holds, what each vault would get
 *   node spike/fill-testnet.ts spread [btc|evm|sol] [vault numbers]
 *                                                     # send it: every chain and demo vault, or only those named
 *
 * The funding keys are testnet keys, kept in ~/.near-credentials/bearer-fill-funders.json (0600),
 * never in the repo, and never printed. Each vault's share follows its NEAR figure (its price, its
 * loan, or 1 for a scheduled gift), so a vault listed for 5 NEAR holds 20 times what one listed for
 * 0.25 holds. Every spread is recorded in spike/reports/fill-testnet-state.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import * as bitcoin from "bitcoinjs-lib";
import { createPublicClient, createWalletClient, formatEther, http, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { publicActionsL2 } from "viem/op-stack";

const NEAR_RPC = process.env.NEAR_RPC ?? "https://test.rpc.fastnear.com";
const ESPLORA = process.env.ESPLORA_API ?? "https://blockstream.info/testnet4/api";
const BASE_RPC = process.env.BASE_SEPOLIA_RPC ?? "https://sepolia.base.org";
const SOL_RPC = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";
const BEARER = process.env.BEARER_CONTRACT_ID ?? "bearer.testnet";
const KEYS_FILE = process.env.FILL_FUNDERS_FILE ?? join(homedir(), ".near-credentials", "bearer-fill-funders.json");
const REPORTS = join(import.meta.dirname, "reports");
const SEED_STATE = join(REPORTS, "seed-testnet-state.json");
const STATE_FILE = join(REPORTS, "fill-testnet-state.json");

const BTC_NET = bitcoin.networks.testnet; // testnet4 shares testnet3's address prefixes (tb1…)
const BTC_DUST = 294n; // Bitcoin Core's dust limit for a P2WPKH output
const SOL_FEE = 5_000n; // one signature
const SOL_RENT_MIN = 890_880n; // the least a new Solana account may hold
const EVM_TRANSFER_GAS = 21_000n;

/** Each vault's share: the NEAR figure seed-testnet.ts gave it (price or loan), 1 for a scheduled gift. */
const SHARES: Record<string, number> = {
  gift: 0.8, graduation: 1.2, bounty: 3, letter: 0.4, college: 5, loot: 0.25, coupon: 1.8,
  rainy: 0.5, hodl: 1, pot: 0.3, later: 0.8, pizza: 0.3, emergency: 0.25,
  eighteenth: 1, "graduation-gift": 1,
};

type Chain = "btc" | "evm" | "sol";
const CHAINS: Chain[] = ["sol", "btc", "evm"];
const UNIT: Record<Chain, string> = { btc: "tBTC", evm: "ETH", sol: "SOL" };
const DECIMALS: Record<Chain, number> = { btc: 8, evm: 18, sol: 9 };
const fmt = (chain: Chain, base: bigint) => {
  const d = DECIMALS[chain];
  const whole = base / 10n ** BigInt(d);
  const frac = (base % 10n ** BigInt(d)).toString().padStart(d, "0").slice(0, chain === "evm" ? 6 : d).replace(/0+$/, "");
  return `${whole}${frac ? `.${frac}` : ""} ${UNIT[chain]}`;
};
const EXPLORER: Record<Chain, { tx: (h: string) => string; address: (a: string) => string }> = {
  btc: { tx: (h) => `https://mempool.space/testnet4/tx/${h}`, address: (a) => `https://mempool.space/testnet4/address/${a}` },
  evm: { tx: (h) => `https://sepolia.basescan.org/tx/${h}`, address: (a) => `https://sepolia.basescan.org/address/${a}` },
  sol: { tx: (h) => `https://explorer.solana.com/tx/${h}?cluster=devnet`, address: (a) => `https://explorer.solana.com/address/${a}?cluster=devnet` },
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- funding keys ---------- */

type Keys = { btc: string; evm: Hex; sol: string };

function loadKeys(create: boolean): Keys {
  if (existsSync(KEYS_FILE)) return JSON.parse(readFileSync(KEYS_FILE, "utf8"));
  if (!create) throw new Error(`No funding keys yet: run "funders" first (they go in ${KEYS_FILE}).`);
  const keys: Keys = {
    btc: Buffer.from(secp256k1.utils.randomSecretKey()).toString("hex"),
    evm: generatePrivateKey(),
    sol: Buffer.from(Keypair.generate().secretKey).toString("base64"),
  };
  writeFileSync(KEYS_FILE, JSON.stringify({ note: "Testnet only: Bearer's demo-vault funders (contracts/tests/spike/fill-testnet.ts).", ...keys }, null, 2), { mode: 0o600, flag: "wx" });
  return keys;
}

function funders(k: Keys) {
  const btcKey = Uint8Array.from(Buffer.from(k.btc, "hex"));
  const btcPub = secp256k1.getPublicKey(btcKey, true);
  const p2wpkh = bitcoin.payments.p2wpkh({ pubkey: btcPub, network: BTC_NET });
  const sol = Keypair.fromSecretKey(Uint8Array.from(Buffer.from(k.sol, "base64")));
  const evm = privateKeyToAccount(k.evm);
  return {
    btc: { address: p2wpkh.address!, script: p2wpkh.output!, signer: { publicKey: btcPub, sign: (hash: Uint8Array) => secp256k1.sign(hash, btcKey, { prehash: false }) } },
    evm: { address: evm.address, account: evm },
    sol: { address: sol.publicKey.toBase58(), keypair: sol },
  };
}
type Funders = ReturnType<typeof funders>;

/* ---------- reads ---------- */

async function solRpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(SOL_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = await res.json().catch(() => null);
  if (!body) throw new Error(`${method}: HTTP ${res.status}`);
  if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error).slice(0, 300)}`);
  return body.result as T;
}

type Utxo = { txid: string; vout: number; value: number; status: { confirmed: boolean } };
const utxos = async (address: string) => (await (await fetch(`${ESPLORA}/address/${address}/utxo`)).json()) as Utxo[];
const base = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });

async function holdings(f: Funders): Promise<Record<Chain, bigint>> {
  const [btc, evm, sol] = await Promise.all([
    utxos(f.btc.address).then((us) => us.reduce((s, u) => s + BigInt(u.value), 0n)),
    base.getBalance({ address: f.evm.address }),
    solRpc<{ value: number }>("getBalance", [f.sol.address, { commitment: "confirmed" }]).then((r) => BigInt(r.value)),
  ]);
  return { btc, evm, sol };
}

type Vault = { key: string; tokenId: string; btc: string; evm: string; sol: string };

async function vaults(): Promise<Vault[]> {
  const seeded: Record<string, { token_id?: string }> = JSON.parse(readFileSync(SEED_STATE, "utf8"));
  const out: Vault[] = [];
  for (const key of Object.keys(SHARES)) {
    const tokenId = seeded[key]?.token_id;
    if (!tokenId) throw new Error(`seed-testnet.ts hasn't made "${key}" yet`);
    const res = await fetch(NEAR_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { request_type: "call_function", finality: "final", account_id: BEARER, method_name: "vault", args_base64: Buffer.from(JSON.stringify({ token_id: tokenId })).toString("base64") } }),
    });
    const v = JSON.parse(Buffer.from((await res.json()).result.result).toString());
    if (!v?.btc_address || !v.evm_address || !v.sol_address) throw new Error(`vault ${tokenId} has no addresses yet`);
    out.push({ key, tokenId, btc: v.btc_address, evm: v.evm_address, sol: v.sol_address });
  }
  return out;
}

/** Splits `total` by SHARES; the rounding remainder goes to the largest share, so it all goes out. */
function split(total: bigint, vs: Vault[]) {
  const milli = vs.map((v) => BigInt(Math.round(SHARES[v.key] * 1000)));
  const sum = milli.reduce((s, m) => s + m, 0n);
  const amounts = milli.map((m) => (total * m) / sum);
  const largest = milli.indexOf(milli.reduce((a, b) => (b > a ? b : a)));
  amounts[largest] += total - amounts.reduce((s, a) => s + a, 0n);
  return amounts;
}

/* ---------- state ---------- */

type Spread = { at: string; tx: string[]; explorer: string[]; total: string; fee: string; per_vault: Record<string, string> };
const state: Partial<Record<Chain, Spread[]>> = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
function record(chain: Chain, s: Spread) {
  (state[chain] ??= []).push(s);
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}
const perVault = (chain: Chain, vs: Vault[], amounts: bigint[]) => Object.fromEntries(vs.map((v, i) => [v.tokenId, fmt(chain, amounts[i])]));

/* ---------- spreading ---------- */

/** One transaction, one transfer per vault; the funder ends at exactly 0, which Solana allows. */
async function spreadSol(f: Funders, vs: Vault[], held: bigint) {
  const total = held - SOL_FEE;
  const amounts = split(total, vs);
  const least = amounts.reduce((a, b) => (b < a ? b : a));
  if (least < SOL_RENT_MIN) throw new Error(`${fmt("sol", held)} is too little: the smallest share would be ${fmt("sol", least)}, under Solana's ${fmt("sol", SOL_RENT_MIN)} minimum for a new account`);
  const { value } = await solRpc<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "finalized" }]);
  const tx = new Transaction({ feePayer: f.sol.keypair.publicKey, recentBlockhash: value.blockhash });
  vs.forEach((v, i) => tx.add(SystemProgram.transfer({ fromPubkey: f.sol.keypair.publicKey, toPubkey: new PublicKey(v.sol), lamports: amounts[i] })));
  tx.sign(f.sol.keypair);
  const sig = await solRpc<string>("sendTransaction", [tx.serialize().toString("base64"), { encoding: "base64" }]);
  console.log(`sol: sent ${fmt("sol", total)} to ${vs.length} vault${vs.length === 1 ? "" : "s"} · ${EXPLORER.sol.tx(sig)}`);
  for (let i = 0; i < 45; i++) {
    await sleep(2000);
    const { value: [s] } = await solRpc<{ value: ({ confirmationStatus?: string; err: unknown } | null)[] }>("getSignatureStatuses", [[sig]]);
    if (s?.err) throw new Error(`sol: failed on chain: ${JSON.stringify(s.err)}`);
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") {
      console.log(`sol: ${s.confirmationStatus}`);
      break;
    }
  }
  record("sol", { at: new Date().toISOString(), tx: [sig], explorer: [EXPLORER.sol.tx(sig)], total: fmt("sol", total), fee: fmt("sol", SOL_FEE), per_vault: perVault("sol", vs, amounts) });
}

/** One transaction spending every coin the funder holds, one output per vault, no change. */
async function spreadBtc(f: Funders, vs: Vault[]) {
  const coins = await utxos(f.btc.address);
  const held = coins.reduce((s, u) => s + BigInt(u.value), 0n);
  const estimates = (await (await fetch(`${ESPLORA}/fee-estimates`)).json()) as Record<string, number>;
  const rate = Math.max(2, Math.ceil(estimates["2"] ?? 2)); // sat/vB; at least 2, as the SDK does
  const build = (fee: bigint) => {
    const amounts = split(held - fee, vs);
    const psbt = new bitcoin.Psbt({ network: BTC_NET });
    for (const u of coins) psbt.addInput({ hash: u.txid, index: u.vout, witnessUtxo: { script: f.btc.script, value: BigInt(u.value) } });
    vs.forEach((v, i) => psbt.addOutput({ address: v.btc, value: amounts[i] }));
    psbt.signAllInputs(f.btc.signer);
    const ok = psbt.validateSignaturesOfAllInputs((pub, hash, sig) => secp256k1.verify(sig, hash, pub, { prehash: false }));
    if (!ok) throw new Error("btc: a signature doesn't verify");
    psbt.finalizeAllInputs();
    return { tx: psbt.extractTransaction(), amounts };
  };
  // Sign once to measure, then again with the fee that size needs.
  const fee = BigInt(Math.ceil(build(0n).tx.virtualSize() * rate));
  const { tx, amounts } = build(fee);
  const least = amounts.reduce((a, b) => (b < a ? b : a));
  if (least < BTC_DUST) throw new Error(`${fmt("btc", held)} is too little: the smallest share would be ${least} sats, under the ${BTC_DUST}-sat dust limit`);
  const res = await fetch(`${ESPLORA}/tx`, { method: "POST", body: tx.toHex() });
  const txid = (await res.text()).trim();
  if (!res.ok) throw new Error(`btc: broadcast refused: ${txid.slice(0, 300)}`);
  console.log(`btc: sent ${fmt("btc", held - fee)} to ${vs.length} vault${vs.length === 1 ? "" : "s"}, ${coins.length} coin(s) in, ${tx.virtualSize()} vB at ${rate} sat/vB · ${EXPLORER.btc.tx(txid)}`);
  record("btc", { at: new Date().toISOString(), tx: [txid], explorer: [EXPLORER.btc.tx(txid)], total: fmt("btc", held - fee), fee: `${fee} sats`, per_vault: perVault("btc", vs, amounts) });
}

/**
 * One plain transfer per vault, nonces in a row. Base charges each transaction an L1 data fee on top
 * of its gas, and the sender must hold both, so the budget is (gas × max fee + L1 fee) × 1.5 per
 * transfer; what's left over stays with the funder. Whatever was sent is recorded even if one fails.
 */
async function spreadEvm(f: Funders, vs: Vault[], held: bigint) {
  const { maxFeePerGas, maxPriorityFeePerGas } = await base.estimateFeesPerGas();
  const l1Fee = await base.extend(publicActionsL2()).estimateL1Fee({ account: f.evm.account, to: vs[0].evm as Hex, value: held / BigInt(vs.length), chain: baseSepolia });
  const gasBudget = ((EVM_TRANSFER_GAS * maxFeePerGas + l1Fee) * BigInt(vs.length) * 3n) / 2n;
  const total = held - gasBudget;
  if (total <= 0n) throw new Error(`${fmt("evm", held)} doesn't cover the fees for ${vs.length} transfers`);
  const amounts = split(total, vs);
  const wallet = createWalletClient({ account: f.evm.account, chain: baseSepolia, transport: http(BASE_RPC) });
  let nonce = await base.getTransactionCount({ address: f.evm.address, blockTag: "pending" });
  const hashes: Hex[] = [];
  try {
    for (const [i, v] of vs.entries()) {
      hashes.push(await wallet.sendTransaction({ to: v.evm as Hex, value: amounts[i], gas: EVM_TRANSFER_GAS, maxFeePerGas, maxPriorityFeePerGas, nonce: nonce++ }));
    }
    for (const h of hashes) {
      const r = await base.waitForTransactionReceipt({ hash: h, pollingInterval: 2000 });
      if (r.status !== "success") throw new Error(`evm: ${h} ${r.status}`);
    }
    console.log(`evm: sent ${fmt("evm", total)} to ${vs.length} vault${vs.length === 1 ? "" : "s"} in ${hashes.length} transfer${hashes.length === 1 ? "" : "s"}, all confirmed · ${EXPLORER.evm.address(f.evm.address)}`);
  } finally {
    const sent = vs.slice(0, hashes.length);
    if (hashes.length < vs.length) console.log(`evm: only ${hashes.length} of ${vs.length} transfers went out; recorded those`);
    if (hashes.length) record("evm", { at: new Date().toISOString(), tx: hashes, explorer: hashes.map(EXPLORER.evm.tx), total: fmt("evm", amounts.slice(0, hashes.length).reduce((s, a) => s + a, 0n)), fee: `up to ${formatEther(gasBudget)} ETH budgeted`, per_vault: perVault("evm", sent, amounts) });
  }
}

/* ---------- commands ---------- */

async function showFunders() {
  const created = !existsSync(KEYS_FILE);
  const f = funders(loadKeys(true));
  console.log(created ? `Made three funding keys in ${KEYS_FILE} (0600).` : `Funding keys: ${KEYS_FILE}`);
  console.log(`Ask each faucet once, into these:\n  SOL (devnet)       ${f.sol.address}\n  BTC (testnet4)     ${f.btc.address}\n  ETH (Base Sepolia) ${f.evm.address}`);
}

async function plan() {
  const f = funders(loadKeys(false));
  const [held, vs] = await Promise.all([holdings(f), vaults()]);
  for (const c of CHAINS) console.log(`${UNIT[c].padEnd(4)} funder ${f[c].address} holds ${fmt(c, held[c])} · ${EXPLORER[c].address(f[c].address)}`);
  console.log(`\n${"vault".padEnd(24)} ${"share".padStart(5)}${CHAINS.map((c) => `${UNIT[c]} (before fees)`.padEnd(24)).join("")}`);
  const splits = Object.fromEntries(CHAINS.map((c) => [c, split(held[c], vs)])) as Record<Chain, bigint[]>;
  vs.forEach((v, i) => console.log(`No. ${v.tokenId.padStart(4, "0")} ${v.key.padEnd(15)} ${String(SHARES[v.key]).padStart(5)}  ${CHAINS.map((c) => fmt(c, splits[c][i]).padEnd(24)).join("")}`));
}

async function spread(only: Chain[], tokens: string[]) {
  const f = funders(loadKeys(false));
  const [held, all] = await Promise.all([holdings(f), vaults()]);
  const vs = tokens.length ? all.filter((v) => tokens.includes(v.tokenId)) : all;
  if (!vs.length) throw new Error(`none of ${tokens.join(", ")} is a demo vault`);
  for (const c of only) {
    if (held[c] === 0n) {
      console.log(`${c}: the funder holds nothing yet (${EXPLORER[c].address(f[c].address)}), skipped`);
      continue;
    }
    if (c === "sol") await spreadSol(f, vs, held.sol);
    if (c === "btc") await spreadBtc(f, vs);
    if (c === "evm") await spreadEvm(f, vs, held.evm);
  }
}

const [cmd, ...rest] = process.argv.slice(2);
const named = rest.filter((r): r is Chain => (CHAINS as string[]).includes(r));
const tokens = rest.filter((r) => /^\d+$/.test(r)).map((r) => String(Number(r)));
if (cmd === "funders") await showFunders();
else if (cmd === "plan") await plan();
else if (cmd === "spread") await spread(named.length ? named : CHAINS, tokens);
else console.log("usage: node spike/fill-testnet.ts funders|plan|spread [btc|evm|sol] [vault numbers]");
