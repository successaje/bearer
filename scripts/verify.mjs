#!/usr/bin/env node
/**
 * Checks the README's claims against the public chains: NEAR testnet, Bitcoin testnet4, Base
 * Sepolia and Solana devnet, through public endpoints (two each for NEAR and Bitcoin).
 * Read-only: no wallet keys, no transactions, nothing to install (Node 22+).
 *
 * FASTNEAR_API_KEY, if set, is sent to FastNEAR's RPC hosts only (an Authorization header, never in
 * a URL or the output), so their free rate limits don't leave claims unchecked. Without it, the
 * free endpoints are used: the same answers, just more often a "?".
 *
 *   pnpm verify                      # or: node scripts/verify.mjs
 *   pnpm verify --json report.json   # also writes every result, with its source, as JSON
 *   pnpm verify --strict             # a claim that couldn't be checked fails too (exit 2)
 *   pnpm verify --recheck report.json --json report.json
 *                                    # checks again only the claims that report couldn't check
 *
 * Each line is ✓ (the chain agrees), ✗ (it doesn't) or ? (a public endpoint didn't answer; run it
 * again). Exits 1 if anything is ✗; with --strict, 2 if anything is ?, so a pass means every claim
 * was checked.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const FASTNEAR_KEY = process.env.FASTNEAR_API_KEY?.trim() || null;

const EP = {
  // FastNEAR documents keys on rpc.testnet.fastnear.com; test.rpc is its free host.
  near: FASTNEAR_KEY ? "https://rpc.testnet.fastnear.com" : "https://test.rpc.fastnear.com",
  nearFallback: "https://rpc.testnet.near.org",
  archival: "https://archival-rpc.testnet.fastnear.com",
  esplora: "https://blockstream.info/testnet4/api",
  esploraFallback: "https://mempool.emzy.de/testnet4/api",
  base: "https://sepolia.base.org",
  solana: "https://api.devnet.solana.com",
};

const BEARER = "bearer.testnet";
const ALICE = "alice.bearer-1108-ffb3.testnet";
const BOB = "bob.bearer-1108-ffb3.testnet";
const NEAR = 10n ** 24n;

/* ---------- outcomes: the chain disagrees (✗), or a source didn't answer (?) ---------- */

class Contradicted extends Error {}
class Unreachable extends Error {}

function expect(ok, message) {
  if (!ok) throw new Contradicted(message);
}

/* ---------- reading the chains ---------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * JSON (or text) from a public endpoint, retried on timeouts, 429 and 5xx; null on 404. `pause` is
 * the first wait before a retry, doubled each time.
 */
async function get(url, init, asText = false, pause = 800) {
  let last;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!res.ok) throw new Unreachable(`${new URL(url).host} answered HTTP ${res.status}: ${text.slice(0, 120)}`);
      if (asText) return text.trim();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch (e) {
      if (e instanceof Unreachable) throw e;
      last = e;
      await sleep(pause * 2 ** attempt);
    }
  }
  throw new Unreachable(`${new URL(url).host}: ${last?.message ?? "no answer"}`);
}

/** The API key's header, for FastNEAR's own hosts only. */
const fastnearAuth = (url) =>
  FASTNEAR_KEY && /(^|\.)fastnear\.com$/.test(new URL(url).hostname) ? { authorization: `Bearer ${FASTNEAR_KEY}` } : {};

async function rpc(url, method, params, pause) {
  const body = await get(
    url,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...fastnearAuth(url) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    false,
    pause,
  ).catch((e) => {
    if (fastnearAuth(url).authorization && /answered HTTP (401|402|403)/.test(e.message)) {
      throw new Unreachable(`${e.message.split(":")[0]}: FASTNEAR_API_KEY was refused (wrong, expired or out of credits)`);
    }
    throw e;
  });
  if (body?.error) throw new Unreachable(`${new URL(url).host} ${method}: ${JSON.stringify(body.error).slice(0, 160)}`);
  return body?.result;
}

/** NEAR testnet RPC: FastNear, then NEAR's own when FastNear doesn't answer (it rate-limits bursts). */
async function near(method, params) {
  try {
    return await rpc(EP.near, method, params);
  } catch (e) {
    if (!(e instanceof Unreachable) || !/HTTP (429|5\d\d)|no answer|aborted|timeout|fetch failed/i.test(e.message)) throw e;
    return rpc(EP.nearFallback, method, params);
  }
}

async function view(account, method, args = {}) {
  const r = await near("query", {
    request_type: "call_function",
    finality: "final",
    account_id: account,
    method_name: method,
    args_base64: Buffer.from(JSON.stringify(args)).toString("base64"),
  });
  return JSON.parse(Buffer.from(r.result).toString());
}

// The free archival nodes and Esplora servers rate-limit bursts, so each one's requests go one at a time.
function inTurn() {
  let tail = Promise.resolve();
  return (f) => {
    const run = tail.then(f, f);
    tail = run.then(() => sleep(200), () => sleep(200));
    return run;
  };
}
const oneAtATime = inTurn();
const bitcoinTurn = inTurn();

/**
 * A NEAR transaction from FastNear's archival node; null if it doesn't exist. Each is fetched once
 * per run, in turn, and a refusal is retried slowly (5, 10, 20 and 40 s): the free node allows only
 * so many requests. NEAR's own archival node is no longer a fallback: it refuses every request now.
 */
const txs = new Map();
const nearTx = (hash, sender) => {
  if (!txs.has(hash)) {
    txs.set(hash, fetchTx(hash, sender).catch((e) => (txs.delete(hash), Promise.reject(e))));
  }
  return txs.get(hash);
};
const fetchTx = (hash, sender) =>
  oneAtATime(async () => {
    try {
      return await rpc(EP.archival, "tx", { tx_hash: hash, sender_account_id: sender, wait_until: "NONE" }, 5_000);
    } catch (e) {
      if (/UNKNOWN_TRANSACTION|doesn't exist|not found/i.test(e.message)) return null;
      throw e;
    }
  });

const calls = (tx) => tx.transaction.actions.map((a) => a.FunctionCall).filter(Boolean);
const argsOf = (call) => JSON.parse(Buffer.from(call.args, "base64").toString());
const tokensBurnt = (tx) => [tx.transaction_outcome, ...tx.receipts_outcome].reduce((n, o) => n + BigInt(o.outcome.tokens_burnt), 0n);
const gasBurnt = (tx) => [tx.transaction_outcome, ...tx.receipts_outcome].reduce((n, o) => n + o.outcome.gas_burnt, 0);

/** Bitcoin testnet4 data from Blockstream's Esplora, or mempool.emzy.de's when Blockstream rate-limits. */
const esplora = (path) =>
  bitcoinTurn(async () => {
    try {
      return await get(`${EP.esplora}${path}`, undefined, path.endsWith("/hex"));
    } catch (e) {
      if (!(e instanceof Unreachable)) throw e;
      return get(`${EP.esploraFallback}${path}`, undefined, path.endsWith("/hex"));
    }
  });
const base = (method, params) => rpc(EP.base, method, params);
const solana = (method, params) => rpc(EP.solana, method, params);

const memo = (f) => {
  const seen = new Map();
  return (key) => {
    if (!seen.has(key)) seen.set(key, f(key));
    return seen.get(key);
  };
};
const vault = memo((id) => view(BEARER, "vault", { token_id: id }));

/* ---------- formatting ---------- */

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex") || "0"}`);
  let s = "";
  while (n > 0n) {
    s = B58[Number(n % 58n)] + s;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    s = `1${s}`;
  }
  return s;
}

const short = (h) => `${h.slice(0, 8)}…`;
const fmtNear = (yocto) => `${(Number(yocto) / 1e24).toFixed(6).replace(/0+$/, "")} NEAR`;
const sats = (n) => `${Number(n).toLocaleString("en-US")} sats`;

/* ---------- the claims ---------- */

const checks = [];
const claim = (group, text, source, run) => checks.push({ group, text, source, run });

// 1. The eight contracts are locked and run the builds committed in contracts/res.

const LOCKED = [
  { account: BEARER, wasm: "bearer.wasm", lockTx: "J87dPH7D1LG7PLwvyzqwFbBKMsQ7pAd7Nxfn1DrvsaVT" },
  { account: "bearer-market.testnet", wasm: "market.wasm", lockTx: "G8t9cc9xKa7ymc84hCtk8xeRG2JKBao8auFLKLg1SHVK" },
  { account: "bearer-schedule.testnet", wasm: "schedule.wasm", lockTx: "6wAyfjD218s7DvCwuzK7nEtAdLDQK5eZujY3caDJRekx" },
  { account: "bearer-lend.testnet", wasm: "lend.wasm", lockTx: "Cia5mDdMobJJCPWUx6kgcAhuNDiYhBxBPukb1XW4ZFuX" },
  { account: "bearer-switch.testnet", wasm: "switch.wasm", lockTx: "GyLmqGMPoCNf83WzN7BWvsy9EtK3KLxsDeQpvdtUfbnZ" },
  { account: "bearer-standing.testnet", wasm: "standing.wasm", lockTx: "AomwgGxHemBz2St6vCoRooPnSje7ZnGr2cYsfUkrrviX" },
  { account: "bearer-names.testnet", wasm: "names.wasm", lockTx: "7TBFWa5Wo8xCb3AFRPU56ERs5fWkKTjUyzJpNbYfzwT9" },
  { account: "bearer-earn.testnet", wasm: "earn.wasm", lockTx: "ECHEujFh6BraPRt2mYRjhbqZiwWvGPRMMnzQoXAvSQKo" },
];
const SUMS = readFileSync(join(ROOT, "contracts/res/SHA256SUMS"), "utf8");

for (const c of LOCKED) {
  const group = `Locked contract: ${c.account}`;

  claim(group, "No access keys: nobody can change or upgrade it", "NEAR RPC view_access_key_list", async () => {
    const { keys } = await near("query", { request_type: "view_access_key_list", finality: "final", account_id: c.account });
    expect(keys.length === 0, `${keys.length} access key(s): ${keys.map((k) => k.public_key).join(", ")}`);
    return "0 access keys";
  });

  claim(group, `Runs exactly contracts/res/${c.wasm}`, "NEAR RPC view_account, contracts/res/SHA256SUMS", async () => {
    const sha = createHash("sha256").update(readFileSync(join(ROOT, "contracts/res", c.wasm))).digest();
    const listed = SUMS.split("\n").find((l) => l.trim().endsWith(c.wasm))?.split(/\s+/)[0];
    expect(listed === sha.toString("hex"), `SHA256SUMS lists ${listed}, the file hashes to ${sha.toString("hex")}`);
    const { code_hash } = await near("query", { request_type: "view_account", finality: "final", account_id: c.account });
    expect(code_hash === base58(sha), `on chain ${code_hash}, the committed wasm is ${base58(sha)}`);
    return `code hash ${code_hash} = base58(sha256(${c.wasm}))`;
  });

  claim(group, "Names the commit it was built from, and that commit is in this repository", "contract_source_metadata, git", async () => {
    const meta = await view(c.account, "contract_source_metadata");
    const rev = meta.build_info?.source_code_snapshot?.match(/rev=([0-9a-f]{40})/)?.[1];
    expect(rev, `no commit in its source metadata: ${JSON.stringify(meta).slice(0, 120)}`);
    try {
      execFileSync("git", ["cat-file", "-e", `${rev}^{commit}`], { cwd: ROOT, stdio: "ignore" });
    } catch {
      throw new Unreachable(`commit ${rev} isn't in this checkout (a shallow clone?); fetch full history to check it`);
    }
    const [image, digest] = meta.build_info.build_environment.split("@");
    return `reproducible build of ${rev.slice(0, 7)} in ${image}${digest ? ", pinned by digest" : ""}`;
  });

  claim(group, "Its only key was deleted in a transaction of its own", `NEAR archival RPC, tx ${short(c.lockTx)}`, async () => {
    const tx = await nearTx(c.lockTx, c.account);
    expect(tx, `transaction ${c.lockTx} not found`);
    expect(tx.status.SuccessValue !== undefined, `it failed: ${JSON.stringify(tx.status)}`);
    const actions = tx.transaction.actions;
    expect(actions.length > 0 && actions.every((a) => a.DeleteKey), `its actions were ${JSON.stringify(actions).slice(0, 120)}`);
    return `tx ${short(c.lockTx)}: ${actions.length} DeleteKey, succeeded`;
  });
}

// 2. Bitcoin that changed hands without a Bitcoin transaction (vault No. 0006).

const G6 = "Bitcoin that changed hands without a Bitcoin transaction (vault No. 0006)";
const HANDOVER = "H3XPWh2n5cvDKaqKS8pY4kSCjXDCaPgG3fp6E8beJJYj";
const BTC_SPEND = "6002c967889d8185b4457837db9c44369b06af0208998cb445a64cea2b5e1e23";
const SOL_SPEND = "5FQ1wbWQrcLEpb4aqBgpCb3KC5D1UQvPR1aWFjaeEfLBW3eNqFQp2aLMxMKd4NwSeBy86sznnyDvAgoXe4T5XSqm";

claim(G6, "Handed from finishr.testnet to takaba.testnet in one NEAR transaction, for under 0.0004 NEAR", `NEAR archival RPC, tx ${short(HANDOVER)}`, async () => {
  const tx = await nearTx(HANDOVER, "finishr.testnet");
  expect(tx, "transaction not found");
  expect(tx.status.SuccessValue !== undefined, `it failed: ${JSON.stringify(tx.status)}`);
  const [call, ...rest] = calls(tx);
  const args = call && argsOf(call);
  expect(call?.method_name === "nft_transfer" && !rest.length && tx.transaction.receiver_id === BEARER, "it isn't one nft_transfer to bearer.testnet");
  expect(args.token_id === "6" && args.receiver_id === "takaba.testnet", `it moved ${args.token_id} to ${args.receiver_id}`);
  const fee = tokensBurnt(tx);
  expect(fee < 4n * 10n ** 20n, `it burnt ${fmtNear(fee)}`);
  return `nft_transfer of No. 0006, ${(gasBurnt(tx) / 1e12).toFixed(2)} Tgas, ${fmtNear(fee)} burnt`;
});

claim(G6, "Nothing moved on Bitcoin while it changed hands: the coin deposited stayed put until the new holder's withdrawal spent it", "Esplora (testnet4)", async () => {
  const [v, spend] = await Promise.all([vault("6"), esplora(`/tx/${BTC_SPEND}`)]);
  const input = spend.vin[0];
  expect(input.prevout.scriptpubkey_address === v.btc_address, `the withdrawal spends ${input.prevout.scriptpubkey_address}`);
  const [outspend, funding, txs] = await Promise.all([
    esplora(`/tx/${input.txid}/outspend/${input.vout}`),
    esplora(`/tx/${input.txid}`),
    esplora(`/address/${v.btc_address}/txs`),
  ]);
  expect(outspend?.spent && outspend.txid === BTC_SPEND, `the deposited coin was spent by ${outspend?.txid ?? "nothing"}`);
  // Anything that left the address before or alongside the withdrawal would be a spend the old owner made.
  const earlier = txs.filter(
    (t) => t.txid !== BTC_SPEND && t.status.confirmed && t.status.block_height <= spend.status.block_height && t.vin.some((i) => i.prevout?.scriptpubkey_address === v.btc_address),
  );
  expect(!earlier.length, `earlier spends from ${v.btc_address}: ${earlier.map((t) => short(t.txid)).join(", ")}`);
  return `${sats(input.prevout.value)} deposited in block ${funding.status.block_height.toLocaleString("en-US")} (${short(input.txid)}:${input.vout}); first spent by ${short(BTC_SPEND)}, in block ${spend.status.block_height.toLocaleString("en-US")}`;
});

claim(G6, "That spend is byte for byte the withdrawal the contract signed after takaba.testnet opened the vault", "bearer.testnet withdrawals view, Esplora raw tx", async () => {
  const v = await vault("6");
  expect(v.state.kind === "opened" && v.state.by === "takaba.testnet", `state ${JSON.stringify(v.state)}`);
  const [w] = await view(BEARER, "withdrawals", { token_id: "6", from_index: 0, limit: 1 });
  expect(w?.params.chain === "btc" && w.status === "signed", `withdrawal 0 is ${JSON.stringify(w?.params?.chain)} ${w?.status}`);
  expect(BigInt(w.requested_at_ns) >= BigInt(v.state.at_ns), "it was requested before the seal was broken");
  const raw = await esplora(`/tx/${BTC_SPEND}/hex`);
  expect(raw?.toLowerCase() === w.signed_raw_tx.toLowerCase(), "the confirmed transaction's bytes differ from the contract's signed record");
  return `withdrawal 0 of No. 0006 = tx ${short(BTC_SPEND)} (${raw.length / 2} bytes)`;
});

claim(G6, "It confirmed in testnet4 block 160,228, paying 300,000 sats to sealed vault No. 0009", "Esplora (testnet4)", async () => {
  const [tx, v9] = await Promise.all([esplora(`/tx/${BTC_SPEND}`), vault("9")]);
  expect(tx?.status.confirmed && tx.status.block_height === 160228, `status ${JSON.stringify(tx?.status)}`);
  const out = tx.vout.find((o) => o.scriptpubkey_address === v9.btc_address);
  expect(out?.value === 300000, `No. 0009's address got ${out?.value ?? 0} sats`);
  return `block 160,228; ${sats(out.value)} to ${v9.btc_address}, fee ${sats(tx.fee)}`;
});

claim(G6, "0.5 SOL also went to vault No. 0009, finalized in devnet slot 520,527,063", "Solana devnet RPC", async () => {
  const [tx, v6, v9] = await Promise.all([
    solana("getTransaction", [SOL_SPEND, { encoding: "json", commitment: "finalized", maxSupportedTransactionVersion: 0 }]),
    vault("6"),
    vault("9"),
  ]);
  if (!tx) throw new Unreachable("the devnet RPC no longer returns this transaction (devnet keeps limited history)");
  expect(tx.meta.err === null && tx.slot === 520527063, `slot ${tx.slot}, error ${JSON.stringify(tx.meta.err)}`);
  const keys = tx.transaction.message.accountKeys;
  expect(keys[0] === v6.sol_address, `paid by ${keys[0]}, not No. 0006's ${v6.sol_address}`);
  const i = keys.indexOf(v9.sol_address);
  const got = i < 0 ? 0 : tx.meta.postBalances[i] - tx.meta.preBalances[i];
  expect(got === 500_000_000, `No. 0009's address got ${got} lamports`);
  return `slot 520,527,063, from No. 0006's ${short(v6.sol_address)} to No. 0009's ${short(v9.sol_address)}: 0.5 SOL`;
});

claim(G6, "Vault No. 0009 is sealed, has never had a withdrawal requested, and holds those coins", "bearer.testnet vault view, Esplora, Solana RPC", async () => {
  const v = await vault("9");
  expect(v.state.kind === "sealed" && v.signatures_requested === 0 && v.withdrawal_count === 0, `state ${v.state.kind}, ${v.signatures_requested} signatures`);
  const [addr, lamports] = await Promise.all([esplora(`/address/${v.btc_address}`), solana("getBalance", [v.sol_address, { commitment: "finalized" }])]);
  const held = addr.chain_stats.funded_txo_sum - addr.chain_stats.spent_txo_sum;
  expect(held >= 300000, `its Bitcoin address holds ${held} sats`);
  expect(lamports.value >= 500_000_000, `its Solana address holds ${lamports.value} lamports`);
  return `sealed, 0 signatures; ${sats(held)} and ${lamports.value / 1e9} SOL at its addresses`;
});

// 3. A funded withdrawal through a browser wallet (vault No. 0005).

const G5 = "A withdrawal through a browser wallet (vault No. 0005)";
const WALLET_TX = "9ioTWzebJRgkTaRLG9ZVNQzFKdyX9RSqkxMKwjN4UKwf";
const BASE_SPEND = "0x167897cae482d693f5a321ec459c3204270efcd735d11bb5ff95c0ea0ab65017";

claim(G5, "finishr.testnet broke the seal and requested a Base withdrawal in one NEAR transaction", `NEAR archival RPC, tx ${short(WALLET_TX)}`, async () => {
  const tx = await nearTx(WALLET_TX, "finishr.testnet");
  expect(tx, "transaction not found");
  expect(tx.status.SuccessValue !== undefined, `it failed: ${JSON.stringify(tx.status)}`);
  const methods = calls(tx).map((c) => c.method_name);
  expect(methods.includes("break_seal") && methods.includes("withdraw_evm"), `its calls were ${methods.join(", ")}`);
  return `${methods.join(" + ")}, ${(gasBurnt(tx) / 1e12).toFixed(1)} Tgas`;
});

claim(G5, "Base Sepolia confirmed it in block 56,685,109: 0.0002 ETH from the vault to a separate address", "Base Sepolia RPC", async () => {
  const [tx, receipt, v, [w]] = await Promise.all([
    base("eth_getTransactionByHash", [BASE_SPEND]),
    base("eth_getTransactionReceipt", [BASE_SPEND]),
    vault("5"),
    view(BEARER, "withdrawals", { token_id: "5", from_index: 0, limit: 1 }),
  ]);
  expect(tx && receipt?.status === "0x1" && Number(receipt.blockNumber) === 56685109, `receipt ${JSON.stringify(receipt?.status)} in ${receipt?.blockNumber}`);
  expect(tx.from.toLowerCase() === v.evm_address.toLowerCase(), `sent from ${tx.from}, not No. 0005's ${v.evm_address}`);
  expect(BigInt(tx.value) === 2n * 10n ** 14n && tx.to.toLowerCase() === w.params.to.toLowerCase(), `${tx.value} wei to ${tx.to}`);
  expect(tx.to.toLowerCase() !== v.evm_address.toLowerCase(), "it paid the vault itself");
  return `block 56,685,109; 0.0002 ETH from ${short(v.evm_address)} to ${short(tx.to)}, as the contract's withdrawal 0 says`;
});

// 4. Two signatures for one nonce on a real chain (T10, vault No. 0001).

const G1 = "Two signatures for one nonce on Base Sepolia (T10, vault No. 0001)";
const NONCE_TXS = ["0xcda94fc2657424ccc34d972c4015e517f12a75bfaca0aeeeea52d7b89ffded00", "0xec7e7f860048c298ddfa502c01d1925e2f4e786d84354afc0d83334e702f8b60"];

claim(G1, "The contract signed two Base withdrawals for nonce 0", "bearer.testnet withdrawals view", async () => {
  const ws = await view(BEARER, "withdrawals", { token_id: "1", from_index: 15, limit: 2 });
  expect(ws.length === 2 && ws.every((w) => w.params.chain === "evm" && w.params.nonce === "0" && w.status === "signed"), `withdrawals 15 and 16: ${JSON.stringify(ws.map((w) => [w.params.nonce, w.status]))}`);
  return `withdrawals 15 and 16, both nonce 0, ${ws.map((w) => `${Number(w.params.amount_wei) / 1e9} gwei`).join(" and ")}`;
});

claim(G1, "Base Sepolia confirmed one, in block 56,635,535, and never the other", "Base Sepolia RPC", async () => {
  const [receipt, tx, other, v] = await Promise.all([
    base("eth_getTransactionReceipt", [NONCE_TXS[0]]),
    base("eth_getTransactionByHash", [NONCE_TXS[0]]),
    base("eth_getTransactionByHash", [NONCE_TXS[1]]),
    vault("1"),
  ]);
  expect(receipt?.status === "0x1" && Number(receipt.blockNumber) === 56635535 && tx.nonce === "0x0", `first: ${receipt?.status} in ${receipt?.blockNumber}, nonce ${tx?.nonce}`);
  expect(tx.from.toLowerCase() === v.evm_address.toLowerCase(), `sent from ${tx.from}`);
  expect(other === null, `the second is on chain too, in ${other?.blockNumber}`);
  return `${short(NONCE_TXS[0])} confirmed at nonce 0; ${short(NONCE_TXS[1])} unknown to Base Sepolia`;
});

// 4a. The same on Bitcoin testnet4 (T10, vault No. 0011): two signed spends of one coin, both
// broadcast; the chain took one.

const GB = "Two signed spends of one coin on Bitcoin testnet4 (T10, vault No. 0011)";
const COIN = { txid: "edaa764536522f06c680f3205c38145941587bbce364b06ff0928bf97357924c", vout: 1 };
const SPENDS = ["a5029d3b2232d0b122fae49c2386cf4f1903b6fdde81738c881278635fa8bb7d", "ae233d909b96a97e2da0fc0a5458404fe8472640d4cf1503a1fed611b154f4a6"];

claim(GB, "The contract signed two Bitcoin withdrawals that spend the same coin", "bearer.testnet withdrawals view", async () => {
  const ws = await view(BEARER, "withdrawals", { token_id: "11", from_index: 15, limit: 2 });
  const sameCoin = (w) => w.params.chain === "btc" && w.params.inputs.length === 1 && w.params.inputs[0].txid === COIN.txid && w.params.inputs[0].vout === COIN.vout;
  expect(ws.length === 2 && ws.every((w) => w.status === "signed" && sameCoin(w)), `withdrawals 15 and 16: ${JSON.stringify(ws.map((w) => [w.status, w.params.inputs?.[0]?.txid?.slice(0, 8)]))}`);
  expect(ws[0].params.fee_sat !== ws[1].params.fee_sat, "the two are the same transaction");
  return `withdrawals 15 and 16 both spend ${short(COIN.txid)}:${COIN.vout}, with ${ws.map((w) => `${w.params.fee_sat} sats of fee`).join(" and ")}`;
});

claim(GB, "Testnet4 confirmed one, in block 163,878, and never the other", "Esplora (testnet4)", async () => {
  const [outspend, won, lost, raw] = await Promise.all([
    esplora(`/tx/${COIN.txid}/outspend/${COIN.vout}`),
    esplora(`/tx/${SPENDS[1]}/status`),
    esplora(`/tx/${SPENDS[0]}/status`),
    esplora(`/tx/${SPENDS[1]}/hex`),
  ]);
  expect(outspend?.spent && outspend.txid === SPENDS[1] && outspend.status?.confirmed && outspend.status.block_height === 163878, `the coin's spend: ${JSON.stringify(outspend)}`);
  expect(won?.confirmed && won.block_height === 163878, `the winner: ${JSON.stringify(won)}`);
  expect(!lost?.confirmed, `the other confirmed too, in ${lost?.block_height}`);
  // And the winner is byte for byte what the contract signed.
  const [w] = await view(BEARER, "withdrawals", { token_id: "11", from_index: 16, limit: 1 });
  expect(w.signed_raw_tx === raw, "the confirmed transaction isn't the one the contract signed");
  return `${short(SPENDS[1])} in block 163,878, as signed for withdrawal 16; ${short(SPENDS[0])} ${lost ? "never confirmed" : "unknown to the chain"}`;
});

// 4b. The transfer callback can't hand an opened vault back (T6), on the locked contract. A receiver
// contract (contracts/mock-receiver) broke the seal inside nft_on_transfer, then asked for the vault back.

const G6R = "A receiver can't hand back a vault it opened (T6, vaults No. 0039 and No. 0040)";
const RECEIVER = "receiver.bearer-1108-ffb3.testnet";
const T6_OPEN = "FVmwkdVv66RkuR1Npv2GKaaaWwkiYfJNf19qSUKDos7G";
const T6_RETURN = "GBHhduzCUCdnBBEJDVghbszydG8Y7KaVDUpXkmUEXYnE";
const custodyOf = (v) => v.custody.map((c) => c.account_id).join(" → ");

claim(G6R, "Vault No. 0039 was opened inside the receiver's callback, then asked back; it stayed with the receiver, opened", `NEAR archival RPC, tx ${short(T6_OPEN)}; bearer.testnet vault view`, async () => {
  const [tx, v] = await Promise.all([nearTx(T6_OPEN, ALICE), vault("39")]);
  expect(tx, "transaction not found");
  const call = calls(tx)[0];
  expect(call?.method_name === "nft_transfer_call" && argsOf(call).msg === "open-then-return" && argsOf(call).receiver_id === RECEIVER, `the call was ${call?.method_name}`);
  expect(tx.receipts_outcome.some((r) => r.outcome.executor_id === RECEIVER), "the receiver never ran");
  expect(Buffer.from(tx.status.SuccessValue ?? "", "base64").toString() === "true", `nft_transfer_call returned ${tx.status.SuccessValue}`);
  expect(v.owner_id === RECEIVER && v.state.kind === "opened" && v.state.by === RECEIVER, `vault 39: ${v.owner_id}, ${JSON.stringify(v.state)}`);
  expect(custodyOf(v) === `${ALICE} → ${RECEIVER}`, `custody ${custodyOf(v)}`);
  return `held by ${RECEIVER}, opened by it; custody ${custodyOf(v)}, never back to alice`;
});

for (const [what, hash, error] of [
  ["alice, who sent vault No. 0039, tries to break its seal", "BKtxmrkyz6w7MYrojTyBAg5EjPH1j9JPeaX8nZc4EDSU", "ERR_NOT_OWNER"],
  ["alice tries to take opened vault No. 0039 back", "BnXWMTemjhgjPCfZAJRvLZrBLALofgVssoeJx25QMoF4", "ERR_VAULT_OPENED"],
]) {
  claim(G6R, `Refused: ${what}`, `NEAR archival RPC, tx ${short(hash)}`, async () => {
    const tx = await nearTx(hash, ALICE);
    expect(tx, "transaction not found");
    const failure = JSON.stringify(tx.status.Failure ?? null);
    expect(failure.includes(error), tx.status.Failure ? `failed with ${failure.slice(0, 120)}` : "it succeeded");
    return `failed with ${error}`;
  });
}

claim(G6R, "Vault No. 0040, asked back while still sealed, came back to alice sealed", `NEAR archival RPC, tx ${short(T6_RETURN)}; bearer.testnet vault view`, async () => {
  const [tx, v] = await Promise.all([nearTx(T6_RETURN, ALICE), vault("40")]);
  expect(tx && argsOf(calls(tx)[0]).msg === "return", "transaction not found, or not the return case");
  expect(Buffer.from(tx.status.SuccessValue ?? "", "base64").toString() === "false", `nft_transfer_call returned ${tx.status.SuccessValue}`);
  expect(v.owner_id === ALICE && v.state.kind === "sealed" && v.signatures_requested === 0, `vault 40: ${v.owner_id}, ${v.state.kind}, ${v.signatures_requested} signatures`);
  expect(custodyOf(v) === `${ALICE} → ${RECEIVER} → ${ALICE}`, `custody ${custodyOf(v)}`);
  return `back with alice, sealed, 0 signatures; custody ${custodyOf(v)}`;
});

// 5. The seal rule, for every vault, and the recorded attacks.

const GS = "The seal rule on bearer.testnet";

claim(GS, "No sealed vault has ever had a withdrawal requested", "bearer.testnet nft_tokens and vault views", async () => {
  const tokens = await view(BEARER, "nft_tokens", { from_index: "0", limit: 100 });
  const vaults = await Promise.all(tokens.map((t) => vault(t.token_id)));
  const sealed = vaults.filter((v) => v.state.kind === "sealed");
  const broken = sealed.filter((v) => v.signatures_requested !== 0 || v.withdrawal_count !== 0);
  expect(!broken.length, `sealed with withdrawals: ${broken.map((v) => v.token_id).join(", ")}`);
  return `${vaults.length} vaults: ${sealed.length} sealed, each with 0 signatures; ${vaults.length - sealed.length} opened`;
});

const ATTACKS = [
  ["A former owner tries to withdraw (vault No. 0001)", "F9X8pHP1m2dKZq1JqZixnC9uao9gLL9YusifzEeo8RHz", ALICE, "ERR_NOT_OWNER"],
  ["A former owner tries to break the seal (vault No. 0004)", "2BQmo5kJmdRxMyaRUbT8zvT56jGMsh3ZZCCexqCPA6Zm", ALICE, "ERR_NOT_OWNER"],
  ["An opened vault is transferred (vault No. 0001)", "6GutSDN8MNpS4vq1FGAHeusLehLSpgz7aS4f9VUpA7Ed", BOB, "ERR_VAULT_OPENED"],
  ["A sealed vault is withdrawn from (vault No. 0004)", "44XdgiB2NDJYBrh5mx2PJZd5Z3hRfJR5gVPhXWFMKPP8", BOB, "ERR_VAULT_SEALED"],
  ["Arbitrary bytes are sent to be signed", "4FA4AK5psEtSx1h8fW2P5DRM43HV5AnWYwMmhi88QLHv", BOB, "MethodNotFound"],
];
for (const [what, hash, signer, error] of ATTACKS) {
  claim(GS, `Refused: ${what}`, `NEAR archival RPC, tx ${short(hash)}`, async () => {
    const tx = await nearTx(hash, signer);
    expect(tx, "transaction not found");
    const failure = JSON.stringify(tx.status.Failure ?? null);
    expect(failure.includes(error), tx.status.Failure ? `failed with ${failure.slice(0, 120)}` : "it succeeded");
    return `failed with ${error}`;
  });
}

// 6. The market and the schedule.

const GM = "Market and schedule";
const SALE = "GCuy9zAFHGeN8ZsjgvUyaF8Uzz4xvW4UvNessKMMYv6F";
const RELEASE = "76eGYPzRDspJi3YXLXVGU1zDnj8wcNF14kSz8Vu2HUpt";

const inOrder = (custody, names) => {
  const ids = custody.map((c) => c.account_id);
  return ids.some((_, i) => names.every((n, j) => ids[i + j] === n));
};

claim(GM, "Vault No. 0004 sold on the market for 0.1 NEAR, from alice to bob, still sealed", `NEAR archival RPC, tx ${short(SALE)}`, async () => {
  const [tx, v] = await Promise.all([nearTx(SALE, BOB), vault("4")]);
  expect(tx, "transaction not found");
  const [call] = calls(tx);
  expect(tx.status.SuccessValue !== undefined && tx.transaction.receiver_id === "bearer-market.testnet" && call?.method_name === "buy", "it isn't a successful buy on bearer-market.testnet");
  expect(argsOf(call).token_id === "4" && BigInt(call.deposit) === NEAR / 10n, `it bought ${argsOf(call).token_id} for ${fmtNear(call.deposit)}`);
  expect(inOrder(v.custody, [ALICE, "bearer-market.testnet", BOB]), "its custody doesn't show alice → market → bob");
  expect(v.signatures_requested === 0, `${v.signatures_requested} signatures`);
  return "buy(4) with 0.1 NEAR; custody alice → market → bob; 0 signatures";
});

claim(GM, "Vault No. 0007 was handed to bob on its date by a third account, still sealed", `NEAR archival RPC, tx ${short(RELEASE)}`, async () => {
  const [tx, v] = await Promise.all([nearTx(RELEASE, "bearer-1108-ffb3.testnet"), vault("7")]);
  expect(tx, "transaction not found");
  const [call] = calls(tx);
  expect(tx.status.SuccessValue !== undefined && tx.transaction.receiver_id === "bearer-schedule.testnet" && call?.method_name === "release", "it isn't a successful release on bearer-schedule.testnet");
  expect(![ALICE, BOB].includes(tx.transaction.signer_id), `released by ${tx.transaction.signer_id}`);
  expect(inOrder(v.custody, [ALICE, "bearer-schedule.testnet", BOB]), "its custody doesn't show alice → schedule → bob");
  expect(v.state.kind === "sealed" && v.signatures_requested === 0, `state ${v.state.kind}, ${v.signatures_requested} signatures`);
  return `release(7) by ${tx.transaction.signer_id}; custody alice → schedule → bob; sealed, 0 signatures`;
});

// 6b. Lending: one loan repaid, one foreclosed, on bearer-lend.testnet's locked build (docs/features/lend.md).

const REPAY = "Gp9hNSiPPakGMsgdZNetdjp4v2kECLsKsEa66Jfhj9v5";
const FORECLOSE = "5bG4HKRSUbgb24oEbdR4ee1HUPKZyq5T25wpJRw5FffK";
const LEND = "bearer-lend.testnet";

claim("Lending", "Vault No. 0024 came back to alice, still sealed, when she repaid her loan", `NEAR archival RPC, tx ${short(REPAY)}`, async () => {
  const [tx, v] = await Promise.all([nearTx(REPAY, ALICE), vault("24")]);
  expect(tx, "transaction not found");
  const [call] = calls(tx);
  expect(tx.status.SuccessValue !== undefined && tx.transaction.receiver_id === LEND && call?.method_name === "repay", `it isn't a successful repay on ${LEND}`);
  expect(argsOf(call).token_id === "24" && BigInt(call.deposit) === (105n * NEAR) / 1000n, `it repaid ${argsOf(call).token_id} with ${fmtNear(call.deposit)}`);
  expect(inOrder(v.custody, [ALICE, LEND, ALICE]), "its custody doesn't show alice → lend → alice");
  expect(v.state.kind === "sealed" && v.signatures_requested === 0, `state ${v.state.kind}, ${v.signatures_requested} signatures`);
  return "repay(24) with 0.105 NEAR; custody alice → lend → alice; sealed, 0 signatures";
});

claim("Lending", "Vault No. 0025 went to the lender, still sealed, after its loan wasn't repaid in time", `NEAR archival RPC, tx ${short(FORECLOSE)}`, async () => {
  const [tx, v] = await Promise.all([nearTx(FORECLOSE, BOB), vault("25")]);
  expect(tx, "transaction not found");
  const [call] = calls(tx);
  expect(tx.status.SuccessValue !== undefined && tx.transaction.receiver_id === LEND && call?.method_name === "foreclose", `it isn't a successful foreclose on ${LEND}`);
  expect(inOrder(v.custody, [ALICE, LEND, BOB]), "its custody doesn't show alice → lend → bob");
  expect(v.state.kind === "sealed" && v.signatures_requested === 0, `state ${v.state.kind}, ${v.signatures_requested} signatures`);
  return "foreclose(25) by bob; custody alice → lend → bob; sealed, 0 signatures";
});

// 6c. The switch: a vault handed on after its owner went quiet, and one kept while its beneficiary
// didn't exist (docs/features/switch.md).

const SWITCH = "bearer-switch.testnet";
const SW_RELEASE = "5pL3cBmmJuPaPo6cr3qk1szzkxFrq8JV6SjteN25b4cW";
const SW_MISSING = "9nM1Au5mwka3kTLw1uxkde6nUpD8zdyefxkS8DubirGt";
const STRANGER = "bearer-1108-ffb3.testnet";
const eventsOf = (tx) =>
  tx.receipts_outcome.flatMap((r) => r.outcome.logs).filter((l) => l.startsWith("EVENT_JSON:")).map((l) => JSON.parse(l.slice(11)));

claim("Dead man's switch", "Vault No. 0029 went to bob, still sealed, after alice stopped checking in; a stranger triggered it", `NEAR archival RPC, tx ${short(SW_RELEASE)}`, async () => {
  const [tx, v] = await Promise.all([nearTx(SW_RELEASE, STRANGER), vault("29")]);
  expect(tx, "transaction not found");
  const [call] = calls(tx);
  expect(tx.status.SuccessValue !== undefined && tx.transaction.receiver_id === SWITCH && call?.method_name === "release", `it isn't a successful release on ${SWITCH}`);
  expect(argsOf(call).token_id === "29" && ![ALICE, BOB].includes(tx.transaction.signer_id), `release(${argsOf(call).token_id}) by ${tx.transaction.signer_id}`);
  expect(eventsOf(tx).some((e) => e.standard === "bearer_switch" && e.event === "released"), "no released event");
  expect(inOrder(v.custody, [ALICE, SWITCH, BOB]), "its custody doesn't show alice → switch → bob");
  expect(v.state.kind === "sealed" && v.signatures_requested === 0, `state ${v.state.kind}, ${v.signatures_requested} signatures`);
  return `release(29) by ${tx.transaction.signer_id}; custody alice → switch → bob; sealed, 0 signatures`;
});

claim("Dead man's switch", "Vault No. 0030 stayed in the switch when its beneficiary didn't exist, then went back to alice", `NEAR archival RPC, tx ${short(SW_MISSING)}`, async () => {
  const [tx, v] = await Promise.all([nearTx(SW_MISSING, STRANGER), vault("30")]);
  expect(tx, "transaction not found");
  const [call] = calls(tx);
  expect(tx.transaction.receiver_id === SWITCH && call?.method_name === "release" && argsOf(call).token_id === "30", "it isn't release(30) on the switch");
  const missing = eventsOf(tx).find((e) => e.standard === "bearer_switch" && e.event === "beneficiary_missing");
  expect(missing, "no beneficiary_missing event");
  expect(!eventsOf(tx).some((e) => e.event === "nft_transfer"), "the vault moved in that transaction");
  expect(inOrder(v.custody, [ALICE, SWITCH, ALICE]), "its custody doesn't show alice → switch → alice");
  return `release(30): beneficiary_missing (${missing.data[0].beneficiary}); custody alice → switch → alice; ${v.state.kind}`;
});

// 6d. Standing payments: vault No. 0037 paid twice on Base Sepolia, one period apart
// (docs/features/standing.md).

const STANDING = "bearer-standing.testnet";
const PAY_TO = "0x02f7ad77c02397a941ba832a866a24bec64b81e8";
const PAY_WEI = 50_000_000_000_000n;
const PAYMENTS = [
  { n: 1, near: "4WpbZyGjXaxxwTs2HSb1RyMEDSAxA2ZyrfoRKz8uLgaq", base: "0x39297f516c04f6f73e6aed05aa7e708125aca17b5ba3753ad177e88bef813037" },
  { n: 2, near: "FtmfgmqHdJn8hpYptZCA8fnadPfyneABuF3n63rbVT1U", base: "0x481ea868bb1080300326e20544b1d02f067ea9c9e7c0c19401d0193f89abb2bb" },
];

for (const p of PAYMENTS) {
  claim("Standing payments", `Vault No. 0037, payment ${p.n}: bob collected it, and Bearer signed exactly 0.00005 ETH to the plan's address`, `NEAR archival RPC, tx ${short(p.near)}`, async () => {
    const tx = await nearTx(p.near, BOB);
    expect(tx, "transaction not found");
    const [call] = calls(tx);
    expect(tx.transaction.receiver_id === STANDING && call?.method_name === "collect" && argsOf(call).token_id === "37", `it isn't collect(37) on ${STANDING}`);
    const events = eventsOf(tx);
    const paid = events.find((e) => e.standard === "bearer_standing" && e.event === "paid")?.data[0];
    expect(paid, "no paid event");
    expect(paid.to === PAY_TO && BigInt(paid.amount) === PAY_WEI && paid.payment === p.n, `paid ${paid.amount} to ${paid.to} as payment ${paid.payment}`);
    expect(events.some((e) => e.standard === "bearer" && e.event === "withdrawal_signed"), "Bearer didn't sign in that transaction");
    const opened = events.some((e) => e.standard === "bearer" && e.event === "vault_opened");
    expect(opened === (p.n === 1), opened ? "the seal broke on a later payment" : "the first payment didn't break the seal");
    return `collect(37) by bob: payment ${p.n}, ${paid.amount} wei to ${short(paid.to)}, signed${opened ? "; the seal broke in the same transaction" : ""}`;
  });

  claim("Standing payments", `Vault No. 0037, payment ${p.n}: confirmed on Base Sepolia, from the vault to the plan's address`, "Base Sepolia RPC", async () => {
    const [tx, r, v] = await Promise.all([base("eth_getTransactionByHash", [p.base]), base("eth_getTransactionReceipt", [p.base]), vault("37")]);
    expect(tx && r, "transaction not found");
    expect(r.status === "0x1", `receipt ${r.status}`);
    expect(tx.from.toLowerCase() === v.evm_address && tx.to.toLowerCase() === PAY_TO && BigInt(tx.value) === PAY_WEI, `${tx.from} → ${tx.to}, ${BigInt(tx.value)} wei`);
    return `${short(p.base)}: vault No. 0037 → ${short(PAY_TO)}, ${PAY_WEI.toLocaleString("en-US")} wei, block ${Number(r.blockNumber).toLocaleString("en-US")}`;
  });
}

// 6e. Vault names: vault No. 0038's NEAR account under bearer-tla.testnet, which its former holder
// couldn't empty after handing the vault on (docs/features/names.md).

const NAMES = "bearer-names.testnet";
const TLA = "bearer-tla.testnet";
const NAME_38 = `vault-0038.${TLA}`;

claim("Vault names", "Vault No. 0038's name belongs to the vault: it has no access keys, and its lease is the names contract's", `${NAMES} and registry.${TLA} views, NEAR RPC`, async () => {
  const [named, lease, token, { keys }, acct] = await Promise.all([
    view(NAMES, "name_of", { token_id: "38" }),
    view(`registry.${TLA}`, "get_sub_account", { tla_id: TLA, name: "vault-0038" }),
    view(`registry.${TLA}`, "nft_token", { token_id: NAME_38 }),
    near("query", { request_type: "view_access_key_list", finality: "final", account_id: NAME_38 }),
    near("query", { request_type: "view_account", finality: "final", account_id: NAME_38 }),
  ]);
  expect(named === NAME_38, `name_of(38) is ${named}`);
  expect(lease?.owner === NAMES && token?.owner_id === NAMES, `the lease is ${lease?.owner}'s, its token ${token?.owner_id}'s`);
  expect(keys.length === 0, `${keys.length} access key(s)`);
  return `${NAME_38}: 0 keys, runs ${acct.global_contract_account_id ?? acct.code_hash}, lease and token held by ${NAMES}, ${lease.lifecycle} until ${new Date(Number(BigInt(lease.expires_at) / 1_000_000n)).toISOString().slice(0, 10)}`;
});

claim("Vault names", "After handing vault No. 0038 on sealed, alice couldn't take NEAR out of its name; bob could, once he broke the seal", "NEAR archival RPC", async () => {
  const [refused, taken] = await Promise.all([
    nearTx("EaKXzkjhb5vjhCqs98a8DmDpZAi3MDsP6kSD1Ffn9zUr", ALICE),
    nearTx("6dMNchZE1tbvuPfdRLpTUW3qGJyfrDG3RMZUDCFzKu3L", BOB),
  ]);
  expect(refused && taken, "transaction not found");
  const ofNames = (tx, event) => eventsOf(tx).find((e) => e.standard === "bearer_names" && e.event === event)?.data[0];
  const no = ofNames(refused, "withdrawal_refused");
  expect(no?.token_id === "38" && no.by === ALICE && no.reason === "not the vault's holder", `alice's attempt logged ${JSON.stringify(no)}`);
  const yes = ofNames(taken, "withdrawn");
  expect(yes?.token_id === "38" && yes.by === BOB && yes.account_id === NAME_38 && BigInt(yes.amount) === 20n * 10n ** 21n, `bob's logged ${JSON.stringify(yes)}`);
  return `alice: withdrawal_refused, "${no.reason}"; bob: withdrawn 0.02 NEAR from ${NAME_38}`;
});

claim("Vault names", "Bearer's TLA fleet has no keys, and the TLA lasts a year past the last renewal its frozen price allows", `registry.${TLA} views, NEAR RPC`, async () => {
  const fleet = [TLA, `registry.${TLA}`, `ext.${TLA}`, `rec.${TLA}`, `council.${TLA}`];
  const keyed = [];
  for (const id of fleet) {
    const { keys } = await near("query", { request_type: "view_access_key_list", finality: "final", account_id: id });
    if (keys.length) keyed.push(`${id} (${keys.length})`);
  }
  expect(!keyed.length, `still keyed: ${keyed.join(", ")}`);
  const [admins, oracle, tla, meta, fees] = await Promise.all([
    view(`registry.${TLA}`, "get_admins"),
    view(`registry.${TLA}`, "get_price_oracle"),
    view(`registry.${TLA}`, "get_tla", { tla_id: TLA }),
    view(`registry.${TLA}`, "get_rate_meta"),
    view(`registry.${TLA}`, "get_fee_config"),
  ]);
  expect(admins.length === 1 && admins[0] === `council.${TLA}` && oracle === `council.${TLA}`, `admins ${JSON.stringify(admins)}, price oracle ${oracle}`);
  // Every renewal prices rent at the stored rate, which only the (keyless) council could refresh.
  const staleAt = BigInt(meta.updated_at) + BigInt(fees.max_rate_age_ns);
  const year = 365n * 86_400n * 10n ** 9n;
  expect(tla.lifecycle === "Active" && BigInt(tla.expires_at) >= staleAt + year, `the TLA is ${tla.lifecycle} until ${tla.expires_at}`);
  const day = (ns) => new Date(Number(BigInt(ns) / 1_000_000n)).toISOString().slice(0, 10);
  return `0 keys on ${fleet.length} accounts; every admin role is council.${TLA}; ${TLA} ${tla.lifecycle} until ${day(tla.expires_at)}, the rate stale from ${day(staleAt)}`;
});

// 6f. Vault earnings: NEAR streamed to vault No. 0041, claimed by whoever held it (docs/features/earn.md).

const EARN = "bearer-earn.testnet";
const CAROL = "carol.bearer-1108-ffb3.testnet";
const EARNED = {
  aliceClaims: "AATTaL2jbM5ttu2efRNnQYWtk5Tcc9tMEE1ub18LQuSX",
  handover: "BUtsVYpoGYDPWXDDGF7URQVeK7fvDv1L1M6WEUcoNUMB",
  aliceRefused: "9TFSGKhPGTKKeCnxgwTHW17tKVApgQicJE7t5wddN8ZV",
  bobClaims: "5ot7L6Zz6ZMHnWjH6d3yVUTKwKg8yQgvi4zBmDCz6RAz",
  stop: "FL321ZdeU2WP5EDji3D1GMw4EhwX9fZ9Q1EUrVaC8BLY",
  bobLast: "69R8dqmjptPHfwK2iyUFFhgFRPa53eZB3vDgZuT73T6b",
};
const earnEvent = (tx, event) => eventsOf(tx).find((e) => e.standard === "bearer_earn" && e.event === event)?.data[0];

claim("Vault earnings", "Vault No. 0041 earned while sealed: alice claimed, handed it on sealed and was refused; bob, holding it, was paid", "NEAR archival RPC; bearer.testnet vault view", async () => {
  const [a, moved, refused, b, v] = await Promise.all([
    nearTx(EARNED.aliceClaims, ALICE),
    nearTx(EARNED.handover, ALICE),
    nearTx(EARNED.aliceRefused, ALICE),
    nearTx(EARNED.bobClaims, BOB),
    vault("41"),
  ]);
  expect(a && moved && refused && b, "transaction not found");
  const first = earnEvent(a, "claimed");
  expect(first?.by === ALICE && BigInt(first.amount) > 0n, `alice's claim logged ${JSON.stringify(first)}`);
  expect(calls(moved)[0]?.method_name === "nft_transfer" && argsOf(calls(moved)[0]).receiver_id === BOB, "the hand-over isn't alice → bob");
  const no = earnEvent(refused, "claim_refused");
  expect(no?.by === ALICE && no.reason === "not the vault's holder", `alice's later claim logged ${JSON.stringify(no)}`);
  const second = earnEvent(b, "claimed");
  expect(second?.by === BOB && BigInt(second.amount) > 0n, `bob's claim logged ${JSON.stringify(second)}`);
  expect(v.owner_id === BOB && v.state.kind === "sealed" && v.signatures_requested === 0, `vault 41: ${v.owner_id}, ${v.state.kind}, ${v.signatures_requested} signatures`);
  const near = (y) => (Number(BigInt(y) / 10n ** 18n) / 1e6).toFixed(6);
  return `alice ${near(first.amount)} NEAR, then refused ("${no.reason}"); bob ${near(second.amount)} NEAR; the vault still sealed, 0 signatures`;
});

claim("Vault earnings", "Its 0.3 NEAR stream paid holders exactly 0.3 NEAR; a stopped stream kept what had accrued for the vault", "NEAR archival RPC", async () => {
  const [a, b, stop, last] = await Promise.all([nearTx(EARNED.aliceClaims, ALICE), nearTx(EARNED.bobClaims, BOB), nearTx(EARNED.stop, CAROL), nearTx(EARNED.bobLast, BOB)]);
  expect(a && b && stop && last, "transaction not found");
  const of = (tx, id) => (earnEvent(tx, "claimed")?.streams ?? []).filter((s) => s.stream_id === id).reduce((n, s) => n + BigInt(s.amount), 0n);
  const paid = of(a, "1") + of(b, "1") + of(last, "1");
  expect(paid === 300n * 10n ** 21n, `stream 1 paid ${paid}`);
  const stopped = earnEvent(stop, "stopped");
  expect(stopped?.by === CAROL && BigInt(stopped.accrued) + BigInt(stopped.returned) === 200n * 10n ** 21n, `the stop logged ${JSON.stringify(stopped)}`);
  expect(of(last, "2") === BigInt(stopped.accrued), `the holder got ${of(last, "2")} of stream 2, not what had accrued (${stopped.accrued})`);
  const closed = eventsOf(last).filter((e) => e.standard === "bearer_earn" && e.event === "closed").length;
  expect(closed === 2, `${closed} streams closed`);
  return `stream 1: 0.3 NEAR over three claims; stream 2 stopped with ${stopped.accrued} yocto accrued, all of it paid to bob; both closed`;
});

// 7. Bearer links: a vault sent as a link, then passed on (docs/features/bearer-links.md).

claim("Bearer links", "Vault No. 0010 passed through three links and on to an account, still sealed", "bearer.testnet vault view", async () => {
  const v = await vault("10");
  const ids = v.custody.map((c) => c.account_id);
  const isLink = (id) => /^[0-9a-f]{64}$/.test(id);
  const last = ids[ids.length - 1];
  expect(ids.filter(isLink).length >= 3, `its custody has ${ids.filter(isLink).length} link accounts`);
  expect(!isLink(last) && ids.findIndex(isLink) < ids.length - 1, `it ends with ${last}`);
  expect(v.state.kind === "sealed" && v.signatures_requested === 0, `state ${v.state.kind}, ${v.signatures_requested} signatures`);
  return `custody ${ids.map((id) => (isLink(id) ? `${id.slice(0, 4)}…` : id)).join(" → ")}; sealed, 0 signatures`;
});

const LINK_TX = "HDeV3xPnpxn24NbcA3ja45hZyqty8wVbrPBmo3DZrZA";
const LINK_BTC = "4c3191e9c2c9177654dab2a7b43459ed5800040e41fa0279eae0e81f6a3d3519";

claim("Bearer links", "With no wallet, a link's own key broke vault No. 0012's seal and withdrew its Bitcoin, confirmed in testnet4 block 160,397", `NEAR archival RPC, tx ${short(LINK_TX)}; Esplora`, async () => {
  const v = await vault("12");
  expect(/^[0-9a-f]{64}$/.test(v.owner_id) && v.state.kind === "opened" && v.state.by === v.owner_id, `held by ${v.owner_id}, ${JSON.stringify(v.state)}`);
  const tx = await nearTx(LINK_TX, v.owner_id);
  expect(tx && tx.status.SuccessValue !== undefined, "the NEAR transaction isn't a success");
  const methods = calls(tx).map((c) => c.method_name).join(" + ");
  expect(tx.transaction.signer_id === v.owner_id && methods === "break_seal + withdraw_btc", `${tx.transaction.signer_id} called ${methods}`);
  const [[w], raw, btc] = await Promise.all([
    view(BEARER, "withdrawals", { token_id: "12", from_index: 0, limit: 1 }),
    esplora(`/tx/${LINK_BTC}/hex`),
    esplora(`/tx/${LINK_BTC}`),
  ]);
  expect(raw?.toLowerCase() === w?.signed_raw_tx?.toLowerCase(), "the Bitcoin transaction's bytes differ from the contract's signed record");
  expect(btc.status.confirmed && btc.status.block_height === 160397, `status ${JSON.stringify(btc.status)}`);
  return `${methods} signed by ${v.owner_id.slice(0, 4)}…, ${(gasBurnt(tx) / 1e12).toFixed(1)} Tgas; ${sats(btc.vout[0].value)} in ${short(LINK_BTC)}, block 160,397`;
});

// 8. Signed through the earlier test contract and accepted by each chain.

const GE = "Signed through an earlier test contract and accepted on each chain";

claim(GE, "Bitcoin: confirmed in testnet4 block 159,948", "Esplora (testnet4)", async () => {
  const tx = await esplora("/tx/ce01f9fffdf0f362641a4f6882257295ae63de6146c5a3478704ef809bf958b6");
  expect(tx?.status.confirmed && tx.status.block_height === 159948, `status ${JSON.stringify(tx?.status)}`);
  return `ce01f9ff… in block 159,948, ${tx.vin.length} input(s)`;
});

claim(GE, "Base Sepolia: confirmed", "Base Sepolia RPC", async () => {
  const r = await base("eth_getTransactionReceipt", ["0xb347d755df6105ef2deb58158533f31fa5687586992308ee2fed0e4622ee20e3"]);
  expect(r?.status === "0x1", `receipt ${JSON.stringify(r?.status)}`);
  return `0xb347d755… in block ${Number(r.blockNumber).toLocaleString("en-US")}`;
});

claim(GE, "Solana devnet: finalized in slot 520,280,234", "Solana devnet RPC", async () => {
  const sig = "jQCk6nNLGvbAfkrxGizGhvqiUpnUZeA4b58tU3SEFdNA3La2g5PqTY6uod3zWMJk7yB9wfvZebVzFa73oEdgrmt";
  const tx = await solana("getTransaction", [sig, { encoding: "json", commitment: "finalized", maxSupportedTransactionVersion: 0 }]);
  if (!tx) throw new Unreachable("the devnet RPC no longer returns this transaction (devnet keeps limited history)");
  expect(tx.meta.err === null && tx.slot === 520280234, `slot ${tx.slot}, error ${JSON.stringify(tx.meta.err)}`);
  return "jQCk6nNL… in slot 520,280,234";
});

/* ---------- run ---------- */

const tty = process.stdout.isTTY;
const paint = (code, s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const MARK = { pass: paint(32, "✓"), fail: paint(31, "✗"), unknown: paint(33, "?") };

console.log("Bearer: checking the README's claims against NEAR testnet, Bitcoin testnet4, Base Sepolia and Solana devnet.");
console.log("Read-only: no keys, no transactions.\n");

const started = Date.now();
const results = [];

// --recheck report.json: keep that report's ✓ and ✗, and check again only what it couldn't check.
const recheckAt = process.argv.indexOf("--recheck");
const earlier = recheckAt > 0 ? JSON.parse(readFileSync(process.argv[recheckAt + 1], "utf8")) : null;
const before = new Map((earlier?.results ?? []).map((r) => [`${r.group}\n${r.claim}`, r]));

// A few at a time: the free public endpoints rate-limit bursts.
const queue = checks
  .map((c, i) => ({ ...c, i }))
  .filter((c) => {
    const r = before.get(`${c.group}\n${c.text}`);
    if (!r || r.status === "unknown") return true;
    results[c.i] = { ...c, status: r.status, detail: r.detail };
    return false;
  });
const toCheck = queue.length;
if (earlier) {
  console.log(`Checking again the ${toCheck} claim(s) ${process.argv[recheckAt + 1]} couldn't check; the rest are as it reported them at ${earlier.checked_at}.\n`);
}
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try {
        results[c.i] = { ...c, status: "pass", detail: await c.run() };
      } catch (e) {
        results[c.i] = { ...c, status: e instanceof Contradicted ? "fail" : "unknown", detail: e.message };
      }
    }
  }),
);

let group = null;
for (const r of results) {
  if (r.group !== group) {
    console.log(`${group ? "\n" : ""}${paint(1, r.group)}`);
    group = r.group;
  }
  console.log(`  ${MARK[r.status]} ${r.text}`);
  console.log(paint(2, `      ${r.detail}  [${r.source}]`));
}

const count = (s) => results.filter((r) => r.status === s).length;
console.log(
  `\n${results.length} claims in ${((Date.now() - started) / 1000).toFixed(0)} s: ${count("pass")} ✓, ${count("fail")} ✗, ${count("unknown")} couldn't be checked${count("unknown") ? " (run again)" : ""}.`,
);

const jsonAt = process.argv.indexOf("--json");
if (jsonAt > 0 && process.argv[jsonAt + 1]) {
  const report = {
    checked_at: new Date().toISOString(),
    ...(earlier ? { rechecked: { from: earlier.checked_at, claims: toCheck } } : {}),
    endpoints: EP,
    results: results.map(({ group: g, text, source, status, detail }) => ({ group: g, claim: text, status, detail, source })),
  };
  writeFileSync(process.argv[jsonAt + 1], `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Report: ${process.argv[jsonAt + 1]}`);
}

process.exit(count("fail") ? 1 : process.argv.includes("--strict") && count("unknown") ? 2 : 0);
