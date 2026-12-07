// Bearer vaults in a wallet: the four flows from docs/guides/wallets.md, on NEAR testnet.
//
// Read-only, no key:
//   pnpm --filter @bearervault/sdk example:wallet -- show <account>
//   pnpm --filter @bearervault/sdk example:wallet -- accept <vault>
//
// Signing as BEARER_ACCOUNT_ID, with the key near-cli saved in ~/.near-credentials/testnet/:
//   ... -- mint [name]                          a sealed vault (0.05 NEAR) and its three addresses
//   ... -- send <vault> <account>               hand a sealed vault to a NEAR account
//   ... -- link <vault>                         put it in a new Bearer link, with 0.2 NEAR for fees
//   ... -- claim <link account> <vault>         as the link's holder: take the vault and the NEAR
//   ... -- withdraw <vault> <btc|evm|sol> <to> <amount in sats, wei or lamports>
//   ... -- finish <vault> <index>               broadcast a signed withdrawal, no key needed
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TESTNET_ENDPOINTS, TestnetBearerClient, type WalletAdapter, type WithdrawRequest } from "@bearervault/sdk";
import { accountBalance, holderOf, keyWallet, linkUrl, moveVaultIntoLink, nearPublicKey, nearSecretKey, newLinkKey, parseLinkKey, type KeyWallet } from "@bearervault/sdk/link";
import { checkSeal, vaultsHeldBy } from "@bearervault/sdk/seal";

const CONTRACT = "bearer.testnet";
const RPC = TESTNET_ENDPOINTS.near;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The client, signing through your wallet. `WalletAdapter` is two functions: the signed-in account,
 * and "sign and send these function calls, resolve once they've executed". Naming Bearer's own
 * contracts lets `transfer` refuse to hand a vault to one of them outside its flow.
 */
export function bearerClient(wallet: WalletAdapter) {
  return new TestnetBearerClient({
    contractId: CONTRACT,
    marketId: "bearer-market.testnet",
    lendId: "bearer-lend.testnet",
    scheduleId: "bearer-schedule.testnet",
    switchId: "bearer-switch.testnet",
    standingId: "bearer-standing.testnet",
    wallet,
  });
}

/* ---------- 1. Show the vaults an account holds ---------- */

/** Each vault with its seal, holder and the coins at its three addresses, from public reads. */
export async function show(account: string) {
  const ids = await vaultsHeldBy(account, { limit: 20 }); // newest first
  const checks = [];
  for (const id of ids) checks.push(await checkSeal(id)); // one at a time: public endpoints rate-limit
  return checks;
}

/* ---------- 2. Check a vault before accepting it ---------- */

/** Before giving anything for a vault: "fail" means someone who held it could still take its coins. */
export async function accept(vault: string) {
  const check = await checkSeal(vault);
  if (check.verdict === "fail") throw new Error(`Don't accept No. ${check.vault}. ${check.reasons.join(" ")}`);
  return check; // "pass", or "caution" with reasons to show the person
}

/* ---------- 3. Send as a vault ---------- */

/** A new sealed vault. Fund its addresses from the wallet's own coins, with the wallet's own chain code. */
export async function mint(client: TestnetBearerClient, me: string, name: string) {
  const v = await client.createVault({ name, finish: "champagne" }, me); // waits for the three addresses
  return { vault: v.token_id, btc: v.btc_address, evm: v.evm_address, sol: v.sol_address };
}

/** Hands a sealed vault to a NEAR account: one NEAR transaction, whatever is inside. */
export async function send(client: TestnetBearerClient, me: string, vault: string, to: string) {
  await client.transfer(vault, to, me); // refuses an account that doesn't exist, and Bearer's own contracts
  // Public reads come from final blocks, a second or two behind the hand-over: wait for one that has it.
  for (let i = 0; i < 15 && (await holderOf(RPC, CONTRACT, vault, "final")) !== to; i++) await sleep(1000);
  return checkSeal(vault); // what the receiver will see
}

/**
 * Puts a sealed vault in a new Bearer link, for someone with no NEAR account. The link is the vault:
 * `save` must keep its key somewhere durable before anything moves, and the link goes to one person.
 */
export async function sendAsLink(wallet: KeyWallet, me: string, vault: string, save: (secretKey: string, account: string) => void) {
  const key = newLinkKey();
  save(nearSecretKey(key), key.accountId);
  // Two transactions: 0.2 NEAR to the link's account for its holder's fees, then the vault.
  await moveVaultIntoLink({ rpcUrl: RPC, contract: CONTRACT, tokenId: vault, from: me, link: key.accountId }, async (txs) => {
    for (const tx of txs) await wallet.sendActions(tx.receiverId, tx.actions);
  });
  return linkUrl(key); // https://bearervault.xyz/claim#<key>
}

/* ---------- 4. Open and withdraw ---------- */

/**
 * Breaks the seal (for good) and requests a withdrawal in one NEAR transaction, then sends the signed
 * transaction to its chain. Returns once it's there; a wallet then shows `explorerUrl`.
 */
export async function cashOut(client: TestnetBearerClient, me: string, vault: string, request: WithdrawRequest) {
  const v = await client.getVault(vault);
  if (!v) throw new Error(`There's no vault ${vault}.`);
  const w = v.state.kind === "sealed" ? await client.breakSealAndWithdraw(vault, request, me) : await client.withdraw(vault, request, me);
  return finish(client, vault, w.index);
}

/**
 * Takes a requested withdrawal to its chain: waits for the signature, then broadcasts it. After a
 * crash, call this again with the last index from `client.getWithdrawals(vault)`; never request anew.
 */
export async function finish(client: TestnetBearerClient, vault: string, index: number) {
  for (let sent = false, i = 0; i < 60; i++) {
    const p = await client.trackWithdrawal(vault, index); // NEAR's signers usually answer within a minute
    if (p.stage === "failed") throw new Error(p.error ?? "The withdrawal failed.");
    if (p.stage === "confirming" || p.stage === "confirmed") return p;
    if (p.stage === "broadcasting" && !sent) {
      await client.broadcast(vault, index); // anyone may send it; the coins go only where the holder chose
      sent = true;
    }
    await sleep(5000);
  }
  throw new Error("Still waiting for the signature. Check the vault's page.");
}

/* ---------- the command line ---------- */

const CREDS = join(homedir(), ".near-credentials", "testnet");

function walletFor(account: string) {
  const file = join(CREDS, `${account}.json`);
  const key = parseLinkKey((JSON.parse(readFileSync(file, "utf8")) as { private_key: string }).private_key);
  if (!key) throw new Error(`No ed25519 key in ${file}.`);
  return keyWallet({ ...key, accountId: account }, RPC);
}

function signer() {
  const me = process.env.BEARER_ACCOUNT_ID;
  if (!me) throw new Error("Set BEARER_ACCOUNT_ID to a testnet account whose key near-cli saved.");
  const wallet = walletFor(me);
  return { me, wallet, client: bearerClient(wallet) };
}

/** Saves a link's key the way near-cli keeps keys, readable only by you. */
function saveLinkKey(secretKey: string, account: string) {
  mkdirSync(CREDS, { recursive: true });
  const key = parseLinkKey(secretKey)!;
  writeFileSync(join(CREDS, `${account}.json`), JSON.stringify({ account_id: account, public_key: nearPublicKey(key), private_key: secretKey }), { mode: 0o600, flag: "wx" });
}

const [cmd, ...args] = process.argv.slice(2).filter((a) => a !== "--");

if (cmd === "show") {
  for (const c of await show(args[0] ?? "bob.bearer-1108-ffb3.testnet")) {
    const coins = (c.contents ?? []).filter((x) => x.confirmed !== "0").map((x) => `${x.confirmed} ${x.asset}`);
    console.log(`No. ${c.vault.padStart(4, "0")}  ${c.sealed ? "sealed" : "opened"}  ${c.verdict.padEnd(7)} ${coins.join(", ") || "empty"}`);
  }
} else if (cmd === "accept") {
  const c = await accept(args[0] ?? "46");
  console.log(`${c.verdict}: ${c.summary}`);
} else if (cmd === "mint") {
  const { me, client } = signer();
  console.log(await mint(client, me, args[0] ?? "A 0.001 BTC note"));
} else if (cmd === "send") {
  const { me, client } = signer();
  const c = await send(client, me, args[0], args[1]);
  console.log(`No. ${c.vault} is with ${c.holder?.account}: ${c.verdict}, ${c.signaturesRequested} signatures`);
} else if (cmd === "link") {
  const { me, wallet } = signer();
  let account = "";
  await sendAsLink(wallet, me, args[0], (secret, a) => {
    saveLinkKey(secret, a);
    account = a;
  });
  // The link is the vault, so it isn't printed: its key is in the file, and the site's claim page takes it.
  console.log(`No. ${args[0]} is in a new link. Its key is in ${join(CREDS, `${account}.json`)}.`);
} else if (cmd === "claim") {
  // The receiver's side, as the link: hand the vault to BEARER_ACCOUNT_ID, then send it the link's NEAR.
  const { me } = signer();
  const [link, vault] = args;
  const wallet = walletFor(link);
  await send(bearerClient(wallet), link, vault, me);
  const left = await accountBalance(RPC, link, "optimistic");
  if (left && left.spendable > 10n ** 22n) await wallet.transfer(me, left.spendable - 10n ** 22n); // keeps 0.01 NEAR for the fee
  console.log(`No. ${vault} is with ${me}, and so is the link's NEAR.`);
} else if (cmd === "withdraw") {
  const { me, client } = signer();
  const [vault, chain, to, amount] = args;
  const request: WithdrawRequest =
    chain === "btc" ? { chain, to, amountSats: amount } : chain === "evm" ? { chain, to, amountWei: amount } : { chain: "sol", to, lamports: amount };
  const p = await cashOut(client, me, vault, request);
  console.log(`${p.stage}: ${p.explorerUrl}`);
} else if (cmd === "finish") {
  // Read-only on NEAR: anyone may broadcast a signed withdrawal, so no key is needed.
  const [vault, index] = args;
  const p = await finish(bearerClient({ accountId: () => null, send: async () => Promise.reject(new Error("read-only")) }), vault, Number(index));
  console.log(`${p.stage}: ${p.explorerUrl}`);
} else {
  console.log("show <account> · accept <vault> · mint [name] · send <vault> <account> · link <vault> · claim <link account> <vault> · withdraw <vault> <chain> <to> <amount> · finish <vault> <index>");
}
