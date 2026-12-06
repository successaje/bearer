/**
 * A sealed Bearer vault sold for USDC through NEAR Intents, on NEAR mainnet: the Verifier
 * (`intents.near`) holds the vault while it's listed and swaps it for USDC in one atomic
 * settlement. The SDK builds every intent and call (packages/sdk/src/intents.ts); this script
 * runs them. NEAR Intents has no testnet, so this is mainnet only, with small amounts.
 *
 *   node spike/intents-mainnet.ts check     # read-only, no keys, no funds: intents.near simulates a signed sale
 *   … plan                                  # read-only: the vault, both accounts, keys and balances
 *   CONFIRM_MAINNET=register … register     # seller and buyer add their keys to intents.near, 1 yoctoNEAR each
 *   CONFIRM_MAINNET=list     … list         # seller deposits the sealed vault into intents.near
 *   CONFIRM_MAINNET=fund     … fund         # buyer deposits the price plus the Verifier's fee, in USDC
 *   CONFIRM_MAINNET=swap     … swap         # both intents signed, simulated, then settled in one execute_intents
 *   CONFIRM_MAINNET=take     … take         # buyer withdraws the vault to their own NEAR account, still sealed
 *   CONFIRM_MAINNET=cashout  … cashout      # seller withdraws the USDC to their own NEAR account
 *   CONFIRM_MAINNET=unlist   … unlist       # no sale: seller takes the vault back out
 *
 * Then the buyer can open it like any vault: `spike:mainnet withdraw` and `broadcast`, with
 * MAINNET_RECIPIENT set to the buyer.
 *
 * Accounts: MAINNET_PARENT (the contract is bearer.<parent>, as in mainnet.ts), MAINNET_SELLER
 * (default the parent, who minted vault 1), MAINNET_BUYER (default MAINNET_RECIPIENT).
 * PRICE_USDC is what the seller receives (default 1). In real use the seller and buyer sign on
 * their own devices; here both accounts are the operator's, so the script signs both. Keys come
 * from ~/.near-credentials/mainnet and are never printed.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import {
  addPublicKeyCall,
  decodeEd25519,
  depositFtCall,
  depositVaultCall,
  executeIntentsCall,
  ftTokenId,
  intentMessage,
  INTENTS_CONTRACT,
  nep413Hash,
  newIntentNonce,
  nftTokenId,
  signedNep413,
  USDC_DECIMALS,
  USDC_MAINNET,
  vaultSaleIntents,
  withdrawVaultCall,
  type SignedNep413Intent,
} from "@bearervault/sdk/intents";
import { Account, actions } from "near-api-js";

const RPC = process.env.NEAR_MAINNET_RPC ?? "https://rpc.mainnet.fastnear.com";
const CREDS = join(homedir(), ".near-credentials", "mainnet");
const PARENT = process.env.MAINNET_PARENT;
const CONTRACT = process.env.MAINNET_CONTRACT ?? (PARENT ? `bearer.${PARENT}` : undefined);
const SELLER = process.env.MAINNET_SELLER ?? process.env.MAINNET_HOLDER ?? PARENT;
const BUYER = process.env.MAINNET_BUYER ?? process.env.MAINNET_RECIPIENT;
const TOKEN_ID = process.env.MAINNET_TOKEN_ID ?? "1";
const PRICE = BigInt(Math.round(Number(process.env.PRICE_USDC ?? "1") * 10 ** USDC_DECIMALS));
/** A signed intent is good for this long: long enough to settle, too short to be replayed later. */
const DEADLINE_MS = 10 * 60 * 1000;
/** USDC's storage registration for an account that has never held it. */
const USDC_STORAGE = 1_250_000_000_000_000_000_000n; // 0.00125 NEAR

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const explorer = (hash: string) => `https://nearblocks.io/txns/${hash}`;
const usdc = (units: bigint) => `${(Number(units) / 10 ** USDC_DECIMALS).toFixed(USDC_DECIMALS)} USDC`;

function need<T>(value: T | null | undefined, what: string): T {
  if (!value) throw new Error(`Set ${what}.`);
  return value;
}

function confirm(step: string) {
  if (process.env.CONFIRM_MAINNET !== step) throw new Error(`This step spends real funds on mainnet. Run it again with CONFIRM_MAINNET=${step}.`);
}

/* ---------- keys and accounts ---------- */

function keyFile(id: string) {
  const flat = join(CREDS, `${id}.json`);
  if (existsSync(flat)) return flat;
  const dir = join(CREDS, id);
  const file = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(".json")) : undefined;
  return file ? join(dir, file) : null;
}

function privateKey(id: string): string {
  const file = keyFile(id);
  if (!file) throw new Error(`No key for ${id} in ${CREDS}. Import it first (near-cli-rs: near account import-account, then save to the legacy keychain).`);
  return JSON.parse(readFileSync(file, "utf8")).private_key;
}

const account = (id: string) => new Account(id, RPC, privateKey(id) as `ed25519:${string}`);

/** The account's ed25519 key, as a signer of NEP-413 messages. */
function signer(id: string) {
  const secret = decodeEd25519(privateKey(id), 64);
  const seed = secret.slice(0, 32);
  return { id, publicKey: ed25519.getPublicKey(seed), sign: (hash: Uint8Array) => ed25519.sign(hash, seed) };
}

type Signer = ReturnType<typeof signer>;

/** Signs intents as `who`, the way a wallet's NEP-413 signMessage does, for intents.near. */
function signIntents(who: Pick<Signer, "id" | "publicKey" | "sign">, intents: object[]): SignedNep413Intent {
  const message = intentMessage(who.id, new Date(Date.now() + DEADLINE_MS), intents);
  const nonce = newIntentNonce();
  return signedNep413({ message, nonce, publicKey: who.publicKey, signature: who.sign(nep413Hash(message, nonce, INTENTS_CONTRACT)) });
}

/* ---------- NEAR RPC ---------- */

async function rpc<T>(method: string, params: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = await res.json();
    const err = body.error ?? body.result?.error;
    if (err && attempt < 20 && /TIMEOUT|UNKNOWN_TRANSACTION|timeout|429/i.test(JSON.stringify(err))) {
      await sleep(1500);
      continue;
    }
    if (err) throw new Error(`${method}: ${JSON.stringify(err).slice(0, 600)}`);
    return body.result as T;
  }
}

async function view<T>(contractId: string, method: string, args: object = {}): Promise<T> {
  const r = await rpc<{ result: number[] }>("query", { request_type: "call_function", finality: "final", account_id: contractId, method_name: method, args_base64: Buffer.from(JSON.stringify(args)).toString("base64") });
  return JSON.parse(Buffer.from(r.result).toString());
}

/** A view that's expected to panic: returns the contract's message instead of throwing. */
async function viewOrPanic(contractId: string, method: string, args: object): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await view(contractId, method, args) };
  } catch (e) {
    const text = String(e);
    const panic = /panic_msg: \\+"(.+?)\\+"/.exec(text)?.[1] ?? /Smart contract panicked: ([^"\\]+)/.exec(text)?.[1] ?? text.slice(0, 300);
    return { ok: false, error: panic };
  }
}

type Outcome = {
  transaction: { hash: string };
  status: { SuccessValue?: string; Failure?: unknown };
  receipts_outcome: { outcome: { executor_id: string; gas_burnt: number; status: Record<string, unknown>; logs: string[] } }[];
};

type Call = { methodName: string; args: object; gas: bigint; deposit: bigint };

async function send(who: Account, receiverId: string, calls: Call[], label: string) {
  const signed = await who.createSignedTransaction({ receiverId, actions: calls.map((c) => actions.functionCall(c.methodName, c.args, c.gas, c.deposit)) });
  const r = await rpc<Outcome>("send_tx", { signed_tx_base64: Buffer.from(signed.encode()).toString("base64"), wait_until: "FINAL" });
  const failures = [r.status.Failure, ...r.receipts_outcome.map((x) => x.outcome.status.Failure)].filter(Boolean);
  const gas = r.receipts_outcome.reduce((s, x) => s + BigInt(x.outcome.gas_burnt), 0n);
  console.log(`${label}: ${failures.length ? `FAILED ${JSON.stringify(failures).slice(0, 400)}` : "ok"} · ${(Number(gas / 10n ** 9n) / 1000).toFixed(1)} Tgas · ${explorer(r.transaction.hash)}`);
  if (failures.length) throw new Error(`${label} failed`);
  return r;
}

function saveReport(name: string, data: unknown) {
  const dir = join(import.meta.dirname, "reports");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}-${new Date().toISOString().replace(/[:]/g, "-")}.json`);
  writeFileSync(file, `${JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`);
  console.log(`report: ${file}`);
}

/* ---------- reads ---------- */

type VaultView = { token_id: string; owner_id: string; state: { kind: string }; signatures_requested: number; evm_address: string | null };
const isSealed = (v: VaultView) => v.state.kind === "sealed" && v.signatures_requested === 0;

const feePips = async () => BigInt(await view<number>(INTENTS_CONTRACT, "fee"));
const insideBalance = async (who: string, tokenId: string) => BigInt((await view<string[]>(INTENTS_CONTRACT, "mt_batch_balance_of", { account_id: who, token_ids: [tokenId] }))[0] ?? "0");
const hasKey = (who: string, pk: Uint8Array) => view<boolean>(INTENTS_CONTRACT, "has_public_key", { account_id: who, public_key: `ed25519:${toBase58(pk)}` });

function toBase58(bytes: Uint8Array) {
  const a = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex") || "0"}`);
  let s = "";
  while (n > 0n) {
    s = a[Number(n % 58n)] + s;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    s = `1${s}`;
  }
  return s;
}

function parties() {
  const contract = need(CONTRACT, "MAINNET_PARENT (or MAINNET_CONTRACT)");
  const seller = need(SELLER, "MAINNET_PARENT or MAINNET_SELLER");
  const buyer = need(BUYER, "MAINNET_BUYER (or MAINNET_RECIPIENT)");
  if (seller === buyer) throw new Error("The seller and the buyer must be different accounts.");
  return { contract, seller, buyer, vaultToken: nftTokenId(contract, TOKEN_ID), payToken: ftTokenId(USDC_MAINNET) };
}

/* ---------- commands ---------- */

/**
 * Read-only, with no keys and no funds: two throwaway keys (implicit accounts, which the Verifier
 * accepts without registration) sign both halves of a sale of a vault neither holds, and
 * `intents.near` simulates it. The signatures, nonces, deadlines and message format all pass, and
 * the simulation stops at the balances, which proves the payloads are what the Verifier reads.
 * Two controls: a tampered signature, and a named account that never registered a key.
 */
async function check() {
  const fee = await feePips();
  const meta = await view<{ symbol: string; decimals: number }>(USDC_MAINNET, "ft_metadata");
  const throwaway = () => {
    const seed = ed25519.utils.randomSecretKey();
    const publicKey = ed25519.getPublicKey(seed);
    return { id: Buffer.from(publicKey).toString("hex"), publicKey, sign: (h: Uint8Array) => ed25519.sign(h, seed) };
  };
  const a = throwaway();
  const b = throwaway();
  const sale = vaultSaleIntents({ vaultContract: "bearer-intents-check.near", tokenId: "1", payToken: USDC_MAINNET, price: PRICE, feePips: fee });
  const sellerSigned = signIntents(a, [sale.seller]);
  const buyerSigned = signIntents(b, [sale.buyer]);

  const real = await viewOrPanic(INTENTS_CONTRACT, "simulate_intents", { signed: [sellerSigned, buyerSigned] });
  const flipped = decodeEd25519(sellerSigned.signature, 64);
  flipped[0] ^= 1;
  const tampered = await viewOrPanic(INTENTS_CONTRACT, "simulate_intents", { signed: [{ ...sellerSigned, signature: `ed25519:${toBase58(flipped)}` }, buyerSigned] });
  const named = await viewOrPanic(INTENTS_CONTRACT, "simulate_intents", { signed: [signIntents({ ...a, id: "near" }, [sale.seller])] });

  const balanceError = (r: typeof real) => !r.ok && /balance|overflow/i.test(r.error);
  const reachedBalances = balanceError(real);
  const report = {
    verifier: INTENTS_CONTRACT,
    fee_pips: fee,
    pay_token: { id: USDC_MAINNET, symbol: meta.symbol, decimals: meta.decimals },
    sale: { price: usdc(PRICE), buyer_pays: usdc(sale.buyerPays), seller_diff: sale.seller.diff, buyer_diff: sale.buyer.diff },
    results: {
      signed_sale: real.ok ? "simulated with no error (unexpected: neither throwaway account holds anything)" : real.error,
      tampered_signature: tampered.ok ? "accepted (unexpected)" : tampered.error,
      unregistered_named_account: named.ok ? "accepted (unexpected)" : named.error,
    },
    // Each control must be refused before the balances are reached, i.e. for its signature or key.
    passed: reachedBalances && !tampered.ok && !balanceError(tampered) && !named.ok && !balanceError(named),
  };
  console.log(`fee: ${fee} pip(s) · ${meta.symbol}, ${meta.decimals} decimals`);
  console.log(`a sale at ${usdc(PRICE)}: the buyer pays ${usdc(sale.buyerPays)}`);
  console.log(`${reachedBalances ? "✓" : "✗"} signed sale → stops at the balances: ${report.results.signed_sale}`);
  console.log(`${!tampered.ok ? "✓" : "✗"} tampered signature → refused: ${report.results.tampered_signature}`);
  console.log(`${!named.ok ? "✓" : "✗"} named account with no registered key → refused: ${report.results.unregistered_named_account}`);
  saveReport("intents-check", report);
  if (!report.passed) process.exitCode = 1;
}

async function plan() {
  const { contract, seller, buyer, vaultToken, payToken } = parties();
  const fee = await feePips();
  const vault = await view<VaultView | null>(contract, "vault", { token_id: TOKEN_ID });
  const sale = vaultSaleIntents({ vaultContract: contract, tokenId: TOKEN_ID, payToken: USDC_MAINNET, price: PRICE, feePips: fee });
  const s = signer(seller);
  const b = signer(buyer);
  console.log(`vault ${contract} #${TOKEN_ID}: ${vault ? `held by ${vault.owner_id}, ${vault.state.kind}, ${vault.signatures_requested} signatures` : "not found"}`);
  console.log(`Verifier fee: ${fee} pip(s). Price ${usdc(PRICE)}; the buyer pays ${usdc(sale.buyerPays)}`);
  for (const [role, who, sig] of [["seller", seller, s], ["buyer", buyer, b]] as const) {
    const registered = await hasKey(who, sig.publicKey).catch(() => false);
    const vaultInside = await insideBalance(who, vaultToken);
    const usdcInside = await insideBalance(who, payToken);
    const usdcOutside = BigInt(await view<string>(USDC_MAINNET, "ft_balance_of", { account_id: who }).catch(() => "0"));
    console.log(`${role} ${who}: key on intents.near ${registered ? "yes" : "no (run register)"} · inside Intents: vault ${vaultInside}, ${usdc(usdcInside)} · USDC on NEAR ${usdc(usdcOutside)}`);
  }
  if (vault && !isSealed(vault)) console.log("The vault is opened: it can't be listed.");
}

async function register() {
  confirm("register");
  const { seller, buyer } = parties();
  for (const who of [seller, buyer]) {
    const s = signer(who);
    if (await hasKey(who, s.publicKey).catch(() => false)) {
      console.log(`${who}: key already on intents.near`);
      continue;
    }
    await send(account(who), INTENTS_CONTRACT, [addPublicKeyCall(s.publicKey)], `${who}: add_public_key`);
  }
}

async function list() {
  confirm("list");
  const { contract, seller, vaultToken } = parties();
  const vault = await view<VaultView | null>(contract, "vault", { token_id: TOKEN_ID });
  if (!vault) throw new Error(`No vault ${TOKEN_ID} on ${contract}.`);
  if (vault.owner_id === INTENTS_CONTRACT && (await insideBalance(seller, vaultToken)) === 1n) return console.log("Already listed: the vault is in the seller's Intents account.");
  if (vault.owner_id !== seller) throw new Error(`The vault is held by ${vault.owner_id}, not ${seller}.`);
  if (!isSealed(vault)) throw new Error("Only a sealed vault with 0 signatures can be listed.");
  const r = await send(account(seller), contract, [depositVaultCall(TOKEN_ID)], "seller deposits the vault into intents.near");
  const after = await view<VaultView>(contract, "vault", { token_id: TOKEN_ID });
  const inside = await insideBalance(seller, vaultToken);
  console.log(`Bearer now names ${after.owner_id} as the holder, ${after.state.kind}; seller's Intents balance of ${vaultToken}: ${inside}`);
  saveReport("intents-list", { tx: r.transaction.hash, holder: after.owner_id, sealed: isSealed(after), inside });
}

async function fund() {
  confirm("fund");
  const { buyer, payToken } = parties();
  const sale = vaultSaleIntents({ vaultContract: need(CONTRACT, "MAINNET_PARENT"), tokenId: TOKEN_ID, payToken: USDC_MAINNET, price: PRICE, feePips: await feePips() });
  const have = await insideBalance(buyer, payToken);
  if (have >= sale.buyerPays) return console.log(`The buyer already has ${usdc(have)} inside Intents.`);
  const r = await send(account(buyer), USDC_MAINNET, [depositFtCall(sale.buyerPays - have)], `buyer deposits ${usdc(sale.buyerPays - have)} into intents.near`);
  saveReport("intents-fund", { tx: r.transaction.hash, inside: await insideBalance(buyer, payToken) });
}

async function swap() {
  confirm("swap");
  const { contract, seller, buyer, vaultToken, payToken } = parties();
  const fee = await feePips();
  const sale = vaultSaleIntents({ vaultContract: contract, tokenId: TOKEN_ID, payToken: USDC_MAINNET, price: PRICE, feePips: fee });
  const vault = await view<VaultView>(contract, "vault", { token_id: TOKEN_ID });
  // The buyer's check, from live state: Bearer names intents.near as the holder, the vault is
  // sealed with no signature ever requested, and the seller's Intents account holds it.
  if (vault.owner_id !== INTENTS_CONTRACT || !isSealed(vault)) throw new Error(`Not listed and sealed: held by ${vault.owner_id}, ${vault.state.kind}, ${vault.signatures_requested} signatures.`);
  if ((await insideBalance(seller, vaultToken)) !== 1n) throw new Error("The seller's Intents account doesn't hold the vault.");
  if ((await insideBalance(buyer, payToken)) < sale.buyerPays) throw new Error("The buyer hasn't deposited enough USDC: run fund.");

  const signed = [signIntents(signer(seller), [sale.seller]), signIntents(signer(buyer), [sale.buyer])];
  const sim = await viewOrPanic(INTENTS_CONTRACT, "simulate_intents", { signed });
  const unmatched = sim.ok ? (sim.value as { invariant_violated?: unknown }).invariant_violated : undefined;
  if (!sim.ok || unmatched) throw new Error(`The Verifier's simulation refused it: ${sim.ok ? JSON.stringify(unmatched) : sim.error}`);
  console.log("simulated: both intents verify and every token balances");

  const before = { seller: await insideBalance(seller, payToken), buyer: await insideBalance(buyer, payToken) };
  const r = await send(account(buyer), INTENTS_CONTRACT, [executeIntentsCall(signed)], "execute_intents: the vault for USDC, in one settlement");
  const after = {
    sellerVault: await insideBalance(seller, vaultToken),
    buyerVault: await insideBalance(buyer, vaultToken),
    sellerUsdc: await insideBalance(seller, payToken),
    buyerUsdc: await insideBalance(buyer, payToken),
  };
  const ok = after.sellerVault === 0n && after.buyerVault === 1n && after.sellerUsdc - before.seller === PRICE && before.buyer - after.buyerUsdc === sale.buyerPays;
  console.log(`${ok ? "✓" : "✗"} buyer holds the vault inside Intents; seller received ${usdc(after.sellerUsdc - before.seller)}; buyer paid ${usdc(before.buyer - after.buyerUsdc)}`);
  saveReport("intents-swap", { tx: r.transaction.hash, fee_pips: fee, price: PRICE, buyer_paid: before.buyer - after.buyerUsdc, after, signed_intents: signed.map((s) => s.payload.message), passed: ok });
  if (!ok) process.exitCode = 1;
}

async function take() {
  confirm("take");
  const { contract, buyer, vaultToken } = parties();
  if ((await insideBalance(buyer, vaultToken)) !== 1n) throw new Error("The buyer's Intents account doesn't hold the vault.");
  const r = await send(account(buyer), INTENTS_CONTRACT, [withdrawVaultCall(contract, TOKEN_ID, buyer)], "buyer withdraws the vault to their account");
  await sleep(2000);
  const vault = await view<VaultView>(contract, "vault", { token_id: TOKEN_ID });
  console.log(`${vault.owner_id === buyer && isSealed(vault) ? "✓" : "✗"} Bearer names ${vault.owner_id} as the holder; ${vault.state.kind}, ${vault.signatures_requested} signatures`);
  saveReport("intents-take", { tx: r.transaction.hash, holder: vault.owner_id, sealed: isSealed(vault) });
}

async function cashout() {
  confirm("cashout");
  const { seller, payToken } = parties();
  const amount = await insideBalance(seller, payToken);
  if (amount === 0n) return console.log("Nothing to withdraw.");
  const who = account(seller);
  const registered = await view<unknown>(USDC_MAINNET, "storage_balance_of", { account_id: seller });
  if (!registered) await send(who, USDC_MAINNET, [{ methodName: "storage_deposit", args: { account_id: seller, registration_only: true }, gas: 10n * 10n ** 12n, deposit: USDC_STORAGE }], "seller registers with USDC");
  const r = await send(who, INTENTS_CONTRACT, [{ methodName: "ft_withdraw", args: { token: USDC_MAINNET, receiver_id: seller, amount: amount.toString() }, gas: 50n * 10n ** 12n, deposit: 1n }], `seller withdraws ${usdc(amount)}`);
  saveReport("intents-cashout", { tx: r.transaction.hash, amount });
}

async function unlist() {
  confirm("unlist");
  const { contract, seller, vaultToken } = parties();
  if ((await insideBalance(seller, vaultToken)) !== 1n) throw new Error("The seller's Intents account doesn't hold the vault.");
  const r = await send(account(seller), INTENTS_CONTRACT, [withdrawVaultCall(contract, TOKEN_ID, seller)], "seller takes the vault back");
  saveReport("intents-unlist", { tx: r.transaction.hash });
}

const [cmd] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = { check, plan, register, list, fund, swap, take, cashout, unlist };
if (commands[cmd]) await commands[cmd]();
else console.log(`usage: node spike/intents-mainnet.ts ${Object.keys(commands).join("|")}`);
