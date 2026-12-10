/**
 * NEAR Intents, in a sandbox: a sealed vault sold for a fungible token through the Verifier's own
 * code. `fixtures/intents_verifier.wasm` is the exact wasm deployed at `intents.near` (near/intents
 * 0.4.5, read from mainnet; its hash is checked below), running here beside the locked Bearer
 * contract (`contracts/res/bearer.wasm`). Deterministic: no mainnet, no money.
 *
 * The sale uses `@bearervault/sdk/intents` exactly as the mainnet script does, pointed at this copy:
 * deposit the vault with `nft_transfer_call`, deposit the payment with `ft_transfer_call`, sign two
 * `token_diff` intents (NEP-413), settle both with one `execute_intents`, withdraw.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import {
  addPublicKeyCall,
  depositFtCall,
  depositVaultCall,
  executeIntentsCall,
  ftTokenId,
  intentMessage,
  nep413Hash,
  newIntentNonce,
  nftTokenId,
  signedNep413,
  vaultSaleIntents,
  withdrawVaultCall,
  type SignedNep413Intent,
} from "@bearervault/sdk/intents";
import type { FunctionCall } from "@bearervault/sdk";
import {
  buyerHalfToSign,
  cancelCall,
  cancelToSign,
  cancelTransactions,
  cashOutTransactions,
  checkOffer,
  completeBuyerHalf,
  completeCancel,
  completeOffer,
  listedVaults,
  listingTransactions,
  offerKey,
  offerToSign,
  purchaseFunding,
  purchaseTransactions,
  readOffers,
  saleCall,
  simulateSale,
  takeBackTransactions,
  type SaleTx,
  type ToSign,
} from "@bearervault/sdk/offers";
import { ftWithdrawCall } from "@bearervault/sdk/intents";
import { Account, actions } from "near-api-js";
import { DEFAULT_PRIVATE_KEY, DEFAULT_PUBLIC_KEY, Sandbox } from "near-sandbox";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CONTRACTS = join(import.meta.dirname, "..");
const VERIFIER_WASM = join(import.meta.dirname, "fixtures", "intents_verifier.wasm");
/** `intents.near`'s code hash on mainnet when the fixture was read (block 227,692,567). */
const INTENTS_NEAR_CODE_HASH = "BtA1BEFNS619KkvXFsgcpQ21Tb5yMm32aaUkn7xNothk";
/** SocialDB as deployed at `social.near` (social-db 0.12.0), where offers are published. */
const SOCIAL_WASM = join(import.meta.dirname, "fixtures", "social_db.wasm");
/** `social.near`'s code hash on mainnet when the fixture was read (block 228,446,900). */
const SOCIAL_NEAR_CODE_HASH = "B5Yf5EquM36fGu3JNAD2K83fT6L4dpzcx8mYLnkjJJbS";

const NEAR = 10n ** 24n;
const MILLI = 10n ** 21n;
const CREATE_DEPOSIT = 50n * MILLI;
const ONE_YOCTO = 1n;
const TGAS = 10n ** 12n;
/** The sandbox Verifier's fee: 100 pips (0.01%), larger than mainnet's 1 so its rounding shows. */
const FEE_PIPS = 100n;
/** The token has 6 decimals, like USDC: 900 of it. */
const PRICE = 900_000_000n;

let sandbox: Sandbox;
let root: Account;
let bearer: Account;
let usdc: Account;
let intents: Account;
let alice: Account;
let bob: Account;
let carol: Account;

type VaultView = { owner_id: string; state: { kind: string }; signatures_requested: number; custody: { account_id: string }[] };

/** An Intents signing key, held here: what a wallet's `signMessage` would do. */
type Signer = { account: Account; seed: Uint8Array; publicKey: Uint8Array };

async function subAccount(prefix: string, near: bigint) {
  await root.createSubAccount({ accountOrPrefix: prefix, publicKey: DEFAULT_PUBLIC_KEY, nearToTransfer: near * NEAR });
  return new Account(`${prefix}.${root.accountId}`, sandbox.rpcUrl, DEFAULT_PRIVATE_KEY);
}

const view = async <T>(contractId: string, method: string, args: Record<string, unknown> = {}) =>
  (await root.provider.callFunction({ contractId, method, args })) as T;
const vault = (id: string) => view<VaultView>(bearer.accountId, "vault", { token_id: id });
const intentsBalance = async (who: Account, token: string) =>
  BigInt(await view<string>(intents.accountId, "mt_balance_of", { account_id: who.accountId, token_id: token }));
const tokenBalance = async (who: Account | string) =>
  BigInt(await view<string>(usdc.accountId, "ft_balance_of", { account_id: typeof who === "string" ? who : who.accountId }));

const send = (who: Account, contractId: string, c: FunctionCall) =>
  who.callFunction({ contractId, methodName: c.methodName, args: c.args as Record<string, unknown>, gas: c.gas, deposit: c.deposit });

async function expectPanic(p: Promise<unknown>, code: string) {
  let err: unknown;
  try {
    await p;
  } catch (e) {
    err = e;
  }
  expect(err, `expected ${code}`).toBeDefined();
  expect(`${String(err)} ${JSON.stringify(err, Object.getOwnPropertyNames(err as object))}`).toContain(code);
}

/** Cross-contract steps finish a few receipts after the transaction returns. */
async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean) {
  for (let i = 0; i < 40; i++) {
    const v = await read();
    if (ok(v)) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  return read();
}

async function createVault(owner: Account) {
  return owner.callFunction<string>({
    contractId: bearer.accountId,
    methodName: "create_vault",
    args: { name: null, finish: "obsidian" },
    deposit: CREATE_DEPOSIT,
    gas: 100n * TGAS,
  });
}

async function newSigner(account: Account): Promise<Signer> {
  const seed = ed25519.utils.randomSecretKey();
  const publicKey = ed25519.getPublicKey(seed);
  await send(account, intents.accountId, addPublicKeyCall(publicKey));
  return { account, seed, publicKey };
}

/** One signed intent, as the Verifier reads it: who, until when, what, signed for this Verifier. */
function sign(who: Signer, intentsList: object[], o: { recipient?: string; nonce?: Uint8Array } = {}): SignedNep413Intent {
  const message = intentMessage(who.account.accountId, new Date(Date.now() + 10 * 60_000), intentsList);
  const nonce = o.nonce ?? newIntentNonce();
  const recipient = o.recipient ?? intents.accountId;
  return signedNep413({ message, nonce, recipient, publicKey: who.publicKey, signature: ed25519.sign(nep413Hash(message, nonce, recipient), who.seed) });
}

const register = (who: Account, accountId: string) =>
  who.callFunction({ contractId: usdc.accountId, methodName: "storage_deposit", args: { account_id: accountId }, deposit: 10n * MILLI, gas: 30n * TGAS });

function base58(bytes: Uint8Array) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
  let out = "";
  while (n > 0n) {
    out = alphabet[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}

beforeAll(async () => {
  sandbox = await Sandbox.start({});
  root = new Account("sandbox", sandbox.rpcUrl, DEFAULT_PRIVATE_KEY);
  const signer = await subAccount("signer", 20n);
  bearer = await subAccount("bearer", 50n);
  usdc = await subAccount("usdc", 20n);
  intents = await subAccount("intents", 60n);
  alice = await subAccount("alice", 50n);
  bob = await subAccount("bob", 50n);
  carol = await subAccount("carol", 20n);

  await signer.deployContract(readFileSync(join(CONTRACTS, "out", "mock_signer.wasm")));
  await signer.callFunction({ contractId: signer.accountId, methodName: "new", args: { seed: "intents" } });
  await bearer.deployContract(readFileSync(join(CONTRACTS, "res", "bearer.wasm")));
  await bearer.callFunction({
    contractId: bearer.accountId,
    methodName: "new",
    args: {
      signer_id: signer.accountId,
      config: {
        evm_chain_ids: [84532],
        max_btc_inputs: 4,
        create_deposit: CREATE_DEPOSIT.toString(),
        withdraw_deposit: (10n * MILLI).toString(),
        mpc_sign_deposit: "1",
      },
      base_uri: null,
    },
  });

  await usdc.deployContract(readFileSync(join(CONTRACTS, "out", "mock_ft.wasm")));
  await usdc.callFunction({ contractId: usdc.accountId, methodName: "new", args: { owner_id: bob.accountId, total_supply: (10_000n * 1_000_000n).toString() } });

  await intents.deployContract(readFileSync(VERIFIER_WASM));
  await intents.callFunction({
    contractId: intents.accountId,
    methodName: "new",
    args: { config: { wnear_id: `wrap.${root.accountId}`, fees: { fee: Number(FEE_PIPS), fee_collector: `fees.${root.accountId}` } } },
    gas: 300n * TGAS,
  });

  // The Verifier and the seller hold the token, so each needs storage on its contract.
  await register(bob, intents.accountId);
  await register(alice, alice.accountId);
}, 600_000);

afterAll(async () => {
  await sandbox?.tearDown();
});

describe("selling a sealed vault through NEAR Intents, in a sandbox", () => {
  it("runs intents.near's own code: the fixture hashes to its mainnet code hash, and so does the sandbox account", async () => {
    expect(base58(createHash("sha256").update(readFileSync(VERIFIER_WASM)).digest())).toBe(INTENTS_NEAR_CODE_HASH);
    const res = await fetch(sandbox.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { request_type: "view_account", finality: "final", account_id: intents.accountId } }),
    });
    expect(((await res.json()) as { result: { code_hash: string } }).result.code_hash).toBe(INTENTS_NEAR_CODE_HASH);
    expect(BigInt(await view<number>(intents.accountId, "fee"))).toBe(FEE_PIPS);
  });

  let sold: { id: string; seller: SignedNep413Intent; buyer: SignedNep413Intent };

  it("sells a sealed vault for the token in one settlement; it arrives sealed with 0 signatures", async () => {
    const id = await createVault(alice);
    const vaultToken = nftTokenId(bearer.accountId, id);
    const payToken = ftTokenId(usdc.accountId);
    const sellerKey = await newSigner(alice);
    const buyerKey = await newSigner(bob);
    const sale = vaultSaleIntents({ vaultContract: bearer.accountId, tokenId: id, payToken: usdc.accountId, price: PRICE, feePips: FEE_PIPS });

    // The buyer puts in exactly what the sale debits, fee included.
    await send(bob, usdc.accountId, depositFtCall(sale.buyerPays, undefined, intents.accountId));
    expect(await until(() => intentsBalance(bob, payToken), (b) => b === sale.buyerPays)).toBe(sale.buyerPays);

    // The seller puts in the vault. Inside, the Verifier holds it, and it stays sealed.
    await send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId));
    expect(await until(() => intentsBalance(alice, vaultToken), (b) => b === 1n)).toBe(1n);
    expect(await vault(id)).toMatchObject({ owner_id: intents.accountId, state: { kind: "sealed" }, signatures_requested: 0 });

    // Two signed intents; a third account submits both.
    const seller = sign(sellerKey, [sale.seller]);
    const buyer = sign(buyerKey, [sale.buyer]);
    await send(carol, intents.accountId, executeIntentsCall([seller, buyer]));
    sold = { id, seller, buyer };

    expect(await intentsBalance(bob, vaultToken)).toBe(1n);
    expect(await intentsBalance(alice, vaultToken)).toBe(0n);
    expect(await intentsBalance(alice, payToken)).toBe(PRICE);
    expect(await intentsBalance(bob, payToken)).toBe(0n);

    // The buyer takes the vault out: Bearer's own transfer gate, so only because it's sealed.
    await send(bob, intents.accountId, withdrawVaultCall(bearer.accountId, id, bob.accountId));
    const arrived = await until(() => vault(id), (v) => v.owner_id === bob.accountId);
    expect(arrived).toMatchObject({ owner_id: bob.accountId, state: { kind: "sealed" }, signatures_requested: 0 });
    expect(arrived.custody.map((c) => c.account_id).slice(-3)).toEqual([alice.accountId, intents.accountId, bob.accountId]);
    expect(await intentsBalance(bob, vaultToken)).toBe(0n);

    // The seller takes the payment out to their own account.
    await alice.callFunction({
      contractId: intents.accountId,
      methodName: "ft_withdraw",
      args: { token: usdc.accountId, receiver_id: alice.accountId, amount: PRICE.toString() },
      deposit: ONE_YOCTO,
      gas: 100n * TGAS,
    });
    expect(await until(() => tokenBalance(alice), (b) => b === PRICE)).toBe(PRICE);
  });

  it("takes the Verifier's fee only from the payment, as the SDK computes it", async () => {
    const fee = await intentsBalance({ accountId: `fees.${root.accountId}` } as Account, ftTokenId(usdc.accountId));
    expect(fee).toBe(vaultSaleIntents({ vaultContract: bearer.accountId, tokenId: "1", payToken: usdc.accountId, price: PRICE, feePips: FEE_PIPS }).buyerPays - PRICE);
  });

  it("runs a signed intent once: replaying the same sale is refused", async () => {
    await expectPanic(send(carol, intents.accountId, executeIntentsCall([sold.seller, sold.buyer])), "nonce");
    expect(await vault(sold.id)).toMatchObject({ owner_id: bob.accountId, state: { kind: "sealed" } });
  });

  it("refuses an opened vault at the door: Bearer won't move it into Intents", async () => {
    const id = await createVault(alice);
    await alice.callFunction({ contractId: bearer.accountId, methodName: "break_seal", args: { token_id: id }, deposit: ONE_YOCTO, gas: 30n * TGAS });
    await expectPanic(send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId)), "ERR_VAULT_OPENED");
    expect(await vault(id)).toMatchObject({ owner_id: alice.accountId, state: { kind: "opened" } });
    expect(await intentsBalance(alice, nftTokenId(bearer.accountId, id))).toBe(0n);
  });

  describe("a vault waiting inside Intents", () => {
    let id: string;
    let sellerKey: Signer;
    let buyerKey: Signer;
    const vaultToken = () => nftTokenId(bearer.accountId, id);

    beforeAll(async () => {
      id = await createVault(alice);
      sellerKey = await newSigner(alice);
      buyerKey = await newSigner(bob);
      await send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId));
      await until(() => intentsBalance(alice, vaultToken()), (b) => b === 1n);
      const pays = vaultSaleIntents({ vaultContract: bearer.accountId, tokenId: id, payToken: usdc.accountId, price: PRICE, feePips: FEE_PIPS }).buyerPays;
      await send(bob, usdc.accountId, depositFtCall(pays, undefined, intents.accountId));
      await until(() => intentsBalance(bob, ftTokenId(usdc.accountId)), (b) => b === pays);
    });

    it("can't be moved, opened or signed for by the seller who put it there", async () => {
      await expectPanic(
        alice.callFunction({ contractId: bearer.accountId, methodName: "nft_transfer", args: { receiver_id: carol.accountId, token_id: id }, deposit: ONE_YOCTO, gas: 30n * TGAS }),
        // Not the owner, and Bearer has no approvals (T6), so near-contract-standards refuses here.
        "Approval extension is disabled",
      );
      await expectPanic(alice.callFunction({ contractId: bearer.accountId, methodName: "break_seal", args: { token_id: id }, deposit: ONE_YOCTO, gas: 30n * TGAS }), "ERR_NOT_OWNER");
      expect(await vault(id)).toMatchObject({ owner_id: intents.accountId, state: { kind: "sealed" }, signatures_requested: 0 });
    });

    it("doesn't settle half a sale: the seller's intent alone leaves every balance as it was", async () => {
      const sale = vaultSaleIntents({ vaultContract: bearer.accountId, tokenId: id, payToken: usdc.accountId, price: PRICE, feePips: FEE_PIPS });
      await expectPanic(send(carol, intents.accountId, executeIntentsCall([sign(sellerKey, [sale.seller])])), "invariant");
      expect(await intentsBalance(alice, vaultToken())).toBe(1n);
      expect(await intentsBalance(bob, vaultToken())).toBe(0n);
    });

    it("refuses a tampered intent and a key the account never added", async () => {
      const sale = vaultSaleIntents({ vaultContract: bearer.accountId, tokenId: id, payToken: usdc.accountId, price: PRICE, feePips: FEE_PIPS });
      // The buyer's intent, edited after signing to pay 1 less: the signature no longer matches.
      const honest = sign(buyerKey, [sale.buyer]);
      const tampered = { ...honest, payload: { ...honest.payload, message: honest.payload.message.replace(`-${sale.buyerPays}`, `-${sale.buyerPays - 1n}`) } };
      await expectPanic(send(carol, intents.accountId, executeIntentsCall([sign(sellerKey, [sale.seller]), tampered])), "signature");
      // A key nobody added for the seller, signing as the seller.
      const stranger = { account: alice, seed: ed25519.utils.randomSecretKey(), publicKey: new Uint8Array() } as Signer;
      stranger.publicKey = ed25519.getPublicKey(stranger.seed);
      await expectPanic(send(carol, intents.accountId, executeIntentsCall([sign(stranger, [sale.seller]), sign(buyerKey, [sale.buyer])])), "public key");
      // A signature made for another Verifier.
      await expectPanic(
        send(carol, intents.accountId, executeIntentsCall([sign(sellerKey, [sale.seller], { recipient: "intents.near" }), sign(buyerKey, [sale.buyer])])),
        "wrong verifying_contract",
      );
      expect(await intentsBalance(alice, vaultToken())).toBe(1n);
      expect(await vault(id)).toMatchObject({ owner_id: intents.accountId, state: { kind: "sealed" }, signatures_requested: 0 });
    });

    it("goes back to the seller, still sealed, if they withdraw it unsold", async () => {
      await send(alice, intents.accountId, withdrawVaultCall(bearer.accountId, id, alice.accountId));
      const back = await until(() => vault(id), (v) => v.owner_id === alice.accountId);
      expect(back).toMatchObject({ owner_id: alice.accountId, state: { kind: "sealed" }, signatures_requested: 0 });
      expect(await intentsBalance(alice, vaultToken())).toBe(0n);
    });
  });

  /**
   * docs/INTENTS_SALE.md, D4. A seller's signed offer stays valid until its deadline, and the
   * Verifier has no call to retire a nonce. Withdrawing the vault only pauses an offer: deposit the
   * vault again and anyone holding a copy could settle it. The proposed cancel: the seller signs a
   * message with the offer's own nonce and no intents, and executes it, so the nonce is used.
   */
  describe("cancelling an open offer", () => {
    let id: string;
    let sellerKey: Signer;
    let buyerKey: Signer;
    let offerNonce: Uint8Array;
    let offer: SignedNep413Intent;
    const vaultToken = () => nftTokenId(bearer.accountId, id);
    const sale = () => vaultSaleIntents({ vaultContract: bearer.accountId, tokenId: id, payToken: usdc.accountId, price: PRICE, feePips: FEE_PIPS });
    const nonceUsed = (n: Uint8Array) =>
      view<boolean>(intents.accountId, "is_nonce_used", { account_id: alice.accountId, nonce: Buffer.from(n).toString("base64") });

    beforeAll(async () => {
      id = await createVault(alice);
      sellerKey = await newSigner(alice);
      buyerKey = await newSigner(bob);
      await send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId));
      await until(() => intentsBalance(alice, vaultToken()), (b) => b === 1n);
      await send(bob, usdc.accountId, depositFtCall(sale().buyerPays, undefined, intents.accountId));
      await until(() => intentsBalance(bob, ftTokenId(usdc.accountId)), (b) => b >= sale().buyerPays);
      offerNonce = newIntentNonce();
      offer = sign(sellerKey, [sale().seller], { nonce: offerNonce });
    });

    it("burns the offer's nonce with an empty signed message", async () => {
      expect(await nonceUsed(offerNonce)).toBe(false);
      await send(alice, intents.accountId, executeIntentsCall([sign(sellerKey, [], { nonce: offerNonce })]));
      expect(await nonceUsed(offerNonce)).toBe(true);
      // Nothing moved: the vault is still in the seller's Intents balance, sealed.
      expect(await intentsBalance(alice, vaultToken())).toBe(1n);
      expect(await vault(id)).toMatchObject({ owner_id: intents.accountId, state: { kind: "sealed" }, signatures_requested: 0 });
    });

    it("then refuses the cancelled offer, even with a buyer's half that would settle it", async () => {
      const before = await intentsBalance(bob, ftTokenId(usdc.accountId));
      await expectPanic(send(carol, intents.accountId, executeIntentsCall([offer, sign(buyerKey, [sale().buyer])])), "nonce");
      expect(await intentsBalance(alice, vaultToken())).toBe(1n);
      expect(await intentsBalance(bob, vaultToken())).toBe(0n);
      expect(await intentsBalance(bob, ftTokenId(usdc.accountId))).toBe(before);
    });

    it("keeps refusing it after the vault is withdrawn and deposited again", async () => {
      await send(alice, intents.accountId, withdrawVaultCall(bearer.accountId, id, alice.accountId));
      await until(() => vault(id), (v) => v.owner_id === alice.accountId);
      await send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId));
      await until(() => intentsBalance(alice, vaultToken()), (b) => b === 1n);
      await expectPanic(send(carol, intents.accountId, executeIntentsCall([offer, sign(buyerKey, [sale().buyer])])), "nonce");
      expect(await intentsBalance(alice, vaultToken())).toBe(1n);
    });

    it("shows why the cancel is needed: an offer not cancelled settles after the same round trip", async () => {
      const live = sign(sellerKey, [sale().seller]);
      await send(alice, intents.accountId, withdrawVaultCall(bearer.accountId, id, alice.accountId));
      await until(() => vault(id), (v) => v.owner_id === alice.accountId);
      await send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId));
      await until(() => intentsBalance(alice, vaultToken()), (b) => b === 1n);
      await send(carol, intents.accountId, executeIntentsCall([live, sign(buyerKey, [sale().buyer])]));
      expect(await intentsBalance(bob, vaultToken())).toBe(1n);
      expect(await intentsBalance(alice, vaultToken())).toBe(0n);
    });
  });

  /**
   * SDK 0.5.0's offers (`@bearervault/sdk/offers`), end to end against the Verifier's own code: what
   * a site does for Sell, Buy and Cancel (docs/INTENTS_SALE.md). Last in the file: it deletes the
   * sandbox Bearer account's key, so the contract is locked as it is on testnet and mainnet.
   */
  describe("an offer, as the site would make, check, settle and cancel it", () => {
    const walletSign = (k: Signer, t: ToSign) => ({ publicKey: k.publicKey, signature: ed25519.sign(nep413Hash(t.message, t.nonce, t.recipient), k.seed) });
    const opts = () => ({ rpcUrl: sandbox.rpcUrl, verifier: intents.accountId, contents: false });
    let sellerKey: Signer;
    let buyerKey: Signer;

    const list = async () => {
      const id = await createVault(alice);
      await send(alice, bearer.accountId, depositVaultCall(id, undefined, intents.accountId));
      await until(() => intentsBalance(alice, nftTokenId(bearer.accountId, id)), (b) => b === 1n);
      const t = offerToSign({
        seller: alice.accountId,
        tokenId: id,
        price: PRICE,
        deadline: new Date(Date.now() + 86_400_000),
        vaultContract: bearer.accountId,
        payToken: usdc.accountId,
        verifier: intents.accountId,
      });
      return { id, offer: completeOffer(t, walletSign(sellerKey, t)) };
    };

    beforeAll(async () => {
      await bearer.deleteKey(DEFAULT_PUBLIC_KEY);
      sellerKey = await newSigner(alice);
      buyerKey = await newSigner(bob);
    });

    it("checks a listed offer as buyable, simulates it, and settles it from the buyer's wallet", async () => {
      const { id, offer } = await list();
      const check = await checkOffer(offer, opts());
      expect(check.problems).toEqual([]);
      expect(check.feePips).toBe(FEE_PIPS);
      expect(check.seal).toMatchObject({ sealed: true, signaturesRequested: 0, contractLocked: true, holder: { account: intents.accountId } });

      await send(bob, usdc.accountId, depositFtCall(check.buyerPays!, undefined, intents.accountId));
      await until(() => intentsBalance(bob, ftTokenId(usdc.accountId)), (b) => b >= check.buyerPays!);
      const t = buyerHalfToSign(offer, { buyer: bob.accountId, feePips: check.feePips!, verifier: intents.accountId });
      const half = completeBuyerHalf(t, walletSign(buyerKey, t));
      expect(await simulateSale(offer, half, opts())).toEqual({ ok: true });
      await send(bob, intents.accountId, saleCall(offer, half));
      expect(await intentsBalance(bob, nftTokenId(bearer.accountId, id))).toBe(1n);

      const after = await checkOffer(offer, opts());
      expect(after.buyable).toBe(false);
      expect(after.problems).toContain("It's been used or cancelled: its nonce is spent.");
      expect(after.problems).toContain(`${alice.accountId} doesn't hold vault No. ${id} in NEAR Intents.`);

      // The seller takes the price out to their own account.
      const before = await tokenBalance(alice);
      await send(alice, intents.accountId, ftWithdrawCall(usdc.accountId, alice.accountId, PRICE));
      expect(await until(() => tokenBalance(alice), (b) => b === before + PRICE)).toBe(before + PRICE);
    });

    it("cancels: the offer's nonce is spent, the check says so, and the Verifier refuses it", async () => {
      const { offer } = await list();
      expect((await checkOffer(offer, opts())).buyable).toBe(true);
      const t = cancelToSign(offer);
      await send(alice, intents.accountId, cancelCall(completeCancel(t, walletSign(sellerKey, t))));
      const check = await checkOffer(offer, opts());
      expect(check.problems).toEqual(["It's been used or cancelled: its nonce is spent."]);
      const b = buyerHalfToSign(offer, { buyer: bob.accountId, feePips: FEE_PIPS, verifier: intents.accountId });
      const sim = await simulateSale(offer, completeBuyerHalf(b, walletSign(buyerKey, b)), opts());
      expect(sim.ok).toBe(false);
    });

    it("finds a listed vault and who deposited it, from the Bearer contract and the vault's custody log", async () => {
      const { id } = await list();
      const listed = await listedVaults({ rpcUrl: sandbox.rpcUrl, vaultContract: bearer.accountId, verifier: intents.accountId });
      expect(listed).toContainEqual({ tokenId: id, depositor: alice.accountId });
    });

    it("finds a tampered price before the buyer signs", async () => {
      const { offer } = await list();
      const check = await checkOffer({ ...offer, price: (PRICE / 2n).toString() }, opts());
      expect(check.buyable).toBe(false);
      expect(check.problems).toContain("What it signs isn't the sale it shows: this vault for this price, and nothing else.");
    });

  });

  describe("the site's buttons: each batch sent as a wallet sends it, against SocialDB's own code too", () => {
    const walletSign = (k: Signer, t: ToSign) => ({ publicKey: k.publicKey, signature: ed25519.sign(nep413Hash(t.message, t.nonce, t.recipient), k.seed) });
    let social: Account;
    let erin: Account;
    let frank: Account;
    /** A wallet key for each, not yet registered with the Verifier: the batches must add it. */
    let erinKey: Signer;
    let frankKey: Signer;
    const reads = () => ({ rpcUrl: sandbox.rpcUrl, verifier: intents.accountId, socialDb: social.accountId });
    const offerReads = () => ({ rpcUrl: sandbox.rpcUrl, verifier: intents.accountId, socialDb: social.accountId, vaultContract: bearer.accountId });
    const freshKey = (account: Account): Signer => {
      const seed = ed25519.utils.randomSecretKey();
      return { account, seed, publicKey: ed25519.getPublicKey(seed) };
    };
    const owner = async (id: string) => (await vault(id)).owner_id;

    /** What a wallet's signAndSendTransactions does: each transaction in order, stopping at the first that fails. */
    async function sendBatch(who: Account, txs: SaleTx[]) {
      for (const t of txs) {
        const o = (await who.signAndSendTransaction({
          receiverId: t.receiverId,
          actions: t.calls.map((c) => actions.functionCall(c.methodName, c.args as Record<string, unknown>, c.gas, c.deposit)),
          waitUntil: "FINAL",
        })) as unknown as { status: { Failure?: unknown } };
        if (o.status.Failure) throw new Error(`${t.receiverId}: ${JSON.stringify(o.status.Failure)}`);
      }
    }
    const shape = (txs: SaleTx[]) => txs.map((t) => `${t.receiverId.split(".")[0]}: ${t.calls.map((c) => c.methodName).join(", ")}`);

    const sign = async (who: Signer, id: string, price = PRICE) => {
      const t = offerToSign({
        seller: who.account.accountId,
        tokenId: id,
        price,
        deadline: new Date(Date.now() + 86_400_000),
        vaultContract: bearer.accountId,
        payToken: usdc.accountId,
        verifier: intents.accountId,
      });
      return completeOffer(t, walletSign(who, t));
    };

    beforeAll(async () => {
      social = await subAccount("social", 20n);
      await social.deployContract(readFileSync(SOCIAL_WASM));
      await social.callFunction({ contractId: social.accountId, methodName: "new", args: {} });
      await social.callFunction({ contractId: social.accountId, methodName: "set_status", args: { status: "Live" } });
      erin = await subAccount("erin", 20n);
      frank = await subAccount("frank", 20n);
      erinKey = freshKey(erin);
      frankKey = freshKey(frank);
      // The buyer holds the token in their wallet, nothing in Intents yet.
      await register(frank, frank.accountId);
      await bob.callFunction({ contractId: usdc.accountId, methodName: "ft_transfer", args: { receiver_id: frank.accountId, amount: (4n * PRICE).toString() }, deposit: ONE_YOCTO, gas: 30n * TGAS });
    }, 120_000);

    it("runs social.near's own code: the fixture hashes to its mainnet code hash", () => {
      expect(base58(createHash("sha256").update(readFileSync(SOCIAL_WASM)).digest())).toBe(SOCIAL_NEAR_CODE_HASH);
    });

    it("lists, buys and cashes out: a first-time seller and buyer, every step from the batches", async () => {
      const id = await createVault(erin);
      const offer = await sign(erinKey, id);

      // Sell: key, deposit and publish, with SocialDB's first-write minimum.
      const listing = await listingTransactions(offer, reads());
      expect(shape(listing)).toEqual(["intents: add_public_key", "bearer: nft_transfer_call", "social: set"]);
      await sendBatch(erin, listing);
      await until(() => intentsBalance(erin, nftTokenId(bearer.accountId, id)), (b) => b === 1n);
      expect(await readOffers(offerReads())).toContainEqual(offer);
      // Listed again, only the publish is left to do.
      expect(shape(await listingTransactions(offer, reads()))).toEqual(["social: set"]);

      // Buy: the check, the buyer's half, the funding, the simulation, the sale.
      const check = await checkOffer(offer, { ...reads(), contents: false });
      expect(check.problems).toEqual([]);
      const t = buyerHalfToSign(offer, { buyer: frank.accountId, feePips: check.feePips!, verifier: intents.accountId });
      const half = completeBuyerHalf(t, walletSign(frankKey, t));
      const funding = await purchaseFunding(offer, { ...reads(), buyer: frank.accountId, publicKey: frankKey.publicKey, buyerPays: check.buyerPays! });
      expect(funding).toMatchObject({ topUp: check.buyerPays, inIntents: 0n, inWallet: 4n * PRICE, enough: true });
      expect(shape(funding.transactions)).toEqual(["intents: add_public_key", "usdc: ft_transfer_call"]);
      await sendBatch(frank, funding.transactions);
      await until(() => intentsBalance(frank, ftTokenId(usdc.accountId)), (b) => b >= check.buyerPays!);
      expect((await purchaseFunding(offer, { ...reads(), buyer: frank.accountId, publicKey: frankKey.publicKey, buyerPays: check.buyerPays! })).transactions).toEqual([]);
      expect(await simulateSale(offer, half, reads())).toEqual({ ok: true });
      const purchase = purchaseTransactions(offer, half, { buyer: frank.accountId, verifier: intents.accountId });
      expect(shape(purchase)).toEqual(["intents: execute_intents, nft_withdraw"]);
      await sendBatch(frank, purchase);
      expect(await until(() => owner(id), (o) => o === frank.accountId)).toBe(frank.accountId);
      const v = await vault(id);
      expect(v.state.kind).toBe("sealed");
      expect(v.signatures_requested).toBe(0);
      expect(await intentsBalance(frank, nftTokenId(bearer.accountId, id))).toBe(0n);

      // Cash out: the seller, never registered with the token, takes the price to their wallet.
      const out = await cashOutTransactions({ ...reads(), accountId: erin.accountId, token: usdc.accountId });
      expect(out.amount).toBe(PRICE);
      expect(shape(out.transactions)).toEqual(["usdc: storage_deposit", "intents: ft_withdraw"]);
      await sendBatch(erin, out.transactions);
      expect(await until(() => tokenBalance(erin), (b) => b === PRICE)).toBe(PRICE);
      expect(await intentsBalance(erin, ftTokenId(usdc.accountId))).toBe(0n);
    });

    it("cancels: the nonce is spent, the vault comes back sealed, and the offer leaves SocialDB", async () => {
      const id = await createVault(erin);
      const offer = await sign(erinKey, id);
      const listing = await listingTransactions(offer, reads());
      expect(shape(listing)).toEqual(["bearer: nft_transfer_call", "social: set"]);
      await sendBatch(erin, listing);
      await until(() => intentsBalance(erin, nftTokenId(bearer.accountId, id)), (b) => b === 1n);
      expect((await checkOffer(offer, { ...reads(), contents: false })).buyable).toBe(true);

      const t = cancelToSign(offer);
      await sendBatch(erin, cancelTransactions(offer, completeCancel(t, walletSign(erinKey, t)), reads()));
      expect(await until(() => owner(id), (o) => o === erin.accountId)).toBe(erin.accountId);
      expect((await vault(id)).state.kind).toBe("sealed");
      expect(await view<boolean>(intents.accountId, "is_nonce_used", { account_id: erin.accountId, nonce: offer.signed.payload.nonce })).toBe(true);
      const stored = await view<Record<string, unknown>>(social.accountId, "get", { keys: [offerKey(erin.accountId, id)] });
      expect(JSON.stringify(stored)).not.toContain(offer.signed.signature);
      expect(await readOffers(offerReads())).not.toContainEqual(offer);
    });

    it("refuses to cancel an offer that already sold: the whole transaction reverts", async () => {
      const id = await createVault(erin);
      const offer = await sign(erinKey, id);
      await sendBatch(erin, await listingTransactions(offer, reads()));
      await until(() => intentsBalance(erin, nftTokenId(bearer.accountId, id)), (b) => b === 1n);
      const check = await checkOffer(offer, { ...reads(), contents: false });
      const b = buyerHalfToSign(offer, { buyer: frank.accountId, feePips: check.feePips!, verifier: intents.accountId });
      const half = completeBuyerHalf(b, walletSign(frankKey, b));
      const funding = await purchaseFunding(offer, { ...reads(), buyer: frank.accountId, publicKey: frankKey.publicKey, buyerPays: check.buyerPays! });
      expect(funding.enough).toBe(true);
      expect(shape(funding.transactions)).toEqual(["usdc: ft_transfer_call"]);
      await sendBatch(frank, funding.transactions);
      await until(() => intentsBalance(frank, ftTokenId(usdc.accountId)), (x) => x >= check.buyerPays!);
      // The buyer keeps the vault inside Intents this time.
      await sendBatch(frank, purchaseTransactions(offer, half, { buyer: frank.accountId, verifier: intents.accountId, takeOut: false }));
      expect(await intentsBalance(frank, nftTokenId(bearer.accountId, id))).toBe(1n);

      const t = cancelToSign(offer);
      await expect(sendBatch(erin, cancelTransactions(offer, completeCancel(t, walletSign(erinKey, t)), reads()))).rejects.toThrow();
      expect(await intentsBalance(frank, nftTokenId(bearer.accountId, id))).toBe(1n);

      // The buyer takes it out later, on their own.
      await sendBatch(frank, takeBackTransactions({ accountId: frank.accountId, tokenId: id, vaultContract: bearer.accountId, verifier: intents.accountId }));
      expect(await until(() => owner(id), (o) => o === frank.accountId)).toBe(frank.accountId);
    });

    it("brings back a vault left in Intents when the publish never happened", async () => {
      const id = await createVault(erin);
      const offer = await sign(erinKey, id);
      const listing = await listingTransactions(offer, reads());
      // The wallet sent the deposit, then the seller rejected the publish.
      await sendBatch(erin, listing.slice(0, -1));
      await until(() => intentsBalance(erin, nftTokenId(bearer.accountId, id)), (b) => b === 1n);
      expect(await readOffers(offerReads())).not.toContainEqual(offer);
      await sendBatch(erin, takeBackTransactions({ accountId: erin.accountId, tokenId: id, vaultContract: bearer.accountId, verifier: intents.accountId }));
      expect(await until(() => owner(id), (o) => o === erin.accountId)).toBe(erin.accountId);
      expect((await vault(id)).state.kind).toBe("sealed");
    });

    it("won't list a vault the seller doesn't hold", async () => {
      const id = await createVault(frank);
      await expect(listingTransactions(await sign(erinKey, id), reads())).rejects.toThrow(/ERR_NOT_HOLDER/);
    });
  });
});
