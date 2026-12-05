import { ed25519 } from "@noble/curves/ed25519.js";
import { base58, base64, hex } from "@scure/base";
import { describe, expect, it } from "vitest";
import {
  buyerDebit,
  depositFtCall,
  depositVaultCall,
  executeIntentsCall,
  ftTokenId,
  intentMessage,
  INTENTS_CONTRACT,
  nep413Hash,
  newIntentNonce,
  nftTokenId,
  PIPS_MAX,
  sellerCredit,
  signedNep413,
  USDC_MAINNET,
  vaultSaleIntents,
  withdrawVaultCall,
} from "./intents";

/* The Verifier's own fee formulas (token_diff.rs), with i128 rounding, to check ours against. */
const ceilDiv = (a: bigint, b: bigint) => (a % b === 0n ? a / b : a > 0n === b > 0n ? a / b + 1n : a / b);
const euclidDiv = (a: bigint, b: bigint) => {
  const q = a / b;
  return a % b !== 0n && a < 0n ? q - 1n : q;
};
/** `supply_delta` for a fungible token: the fee comes off negative deltas. */
const supplyDelta = (delta: bigint, fee: bigint) => (delta < 0n ? ceilDiv(delta * (PIPS_MAX - fee), PIPS_MAX) : delta);
/** `closure_supply_delta`: what the counterparty's single diff must be. */
const closureSupplyDelta = (delta: bigint, fee: bigint) => {
  const closure = -delta;
  return closure < 0n ? euclidDiv(closure * PIPS_MAX, PIPS_MAX - fee) : closure;
};
const closureDelta = (delta: bigint, fee: bigint) => closureSupplyDelta(supplyDelta(delta, fee), fee);

describe("NEP-413, as the Verifier hashes it", () => {
  it("matches the Verifier's own test vector (crates/signatures/nep413, verify_ok)", () => {
    const publicKey = hex.decode("e2e9cb7ac57cb46d4da1ce1d1cc2c33bdfe17407c517916b522724a8ea2c6c50");
    const signature = hex.decode(
      "e2ff6254871a3fec1853c167b42f0f14248c4cf7fef5452dc24d8dbdc5c4bf183ab707322b4d782d5f5a05571bae476c5f7ee41c473f3002e600865e46b75d0f",
    );
    expect(ed25519.verify(signature, nep413Hash("Hello, world!", new Uint8Array(32), "intents.near"), publicKey)).toBe(true);
    expect(ed25519.verify(signature, nep413Hash("Hello, world?", new Uint8Array(32), "intents.near"), publicKey)).toBe(false);
  });

  it("builds a signed intent the Verifier can read, from a wallet's base64 signature", () => {
    const secret = ed25519.utils.randomSecretKey();
    const publicKey = ed25519.getPublicKey(secret);
    const nonce = newIntentNonce();
    const message = intentMessage("seller.near", new Date("2026-12-12T10:00:00.123Z"), [{ intent: "token_diff", diff: { "nep141:a.near": "1" } }]);
    const signature = ed25519.sign(nep413Hash(message, nonce, INTENTS_CONTRACT), secret);
    const signed = signedNep413({ message, nonce, publicKey: `ed25519:${base58.encode(publicKey)}`, signature: base64.encode(signature) });

    expect(signed.standard).toBe("nep413");
    expect(signed.payload.recipient).toBe("intents.near");
    expect(base64.decode(signed.payload.nonce)).toEqual(nonce);
    expect(signed.public_key).toBe(`ed25519:${base58.encode(publicKey)}`);
    expect(base58.decode(signed.signature.slice(8))).toEqual(signature);
    expect(JSON.parse(signed.payload.message)).toEqual({
      signer_id: "seller.near",
      deadline: "2026-12-12T10:00:00Z",
      intents: [{ intent: "token_diff", diff: { "nep141:a.near": "1" } }],
    });
    // What the Verifier does: recompute the hash from the payload and check the key signed it.
    const p = signed.payload;
    expect(ed25519.verify(base58.decode(signed.signature.slice(8)), nep413Hash(p.message, base64.decode(p.nonce), p.recipient), publicKey)).toBe(true);
  });

  it("never makes a nonce that would trigger the Verifier's versioned-nonce checks", () => {
    let calls = 0;
    const nonce = newIntentNonce((b) => {
      calls++;
      if (calls === 1) b.set([0x56, 0x28, 0xf6, 0xc6]);
      else b.fill(7);
      return b;
    });
    expect(calls).toBe(2);
    expect(nonce[0]).toBe(7);
  });

  it("refuses keys and signatures of the wrong length", () => {
    expect(() => signedNep413({ message: "m", nonce: new Uint8Array(32), publicKey: new Uint8Array(31), signature: new Uint8Array(64) })).toThrow();
    expect(() => nep413Hash("m", new Uint8Array(31), "intents.near")).toThrow("ERR_NONCE_LENGTH");
  });
});

describe("the Verifier's fee", () => {
  it("leaves the seller exactly the price: 10 USDC for 10.000011 at 1 pip", () => {
    expect(buyerDebit(10_000_000n, 1n)).toBe(10_000_011n);
    expect(sellerCredit(10_000_011n, 1n)).toBe(10_000_000n);
    expect(sellerCredit(10_000_010n, 1n)).toBe(9_999_999n);
    expect(buyerDebit(9_999_990n, 1n)).toBe(10_000_000n);
  });

  it("agrees with TokenDiff::closure_delta, and is the least the buyer can give", () => {
    let seed = 42n;
    const next = (mod: bigint) => {
      seed = (seed * 6364136223846793005n + 1442695040888963407n) % 2n ** 64n;
      return seed % mod;
    };
    for (let i = 0; i < 2000; i++) {
      const fee = [0n, 1n, 10n, 100n, 1_000n, 10_000n, 500_000n][i % 7];
      const price = 1n + next(10n ** 15n);
      const debit = buyerDebit(price, fee);
      expect(sellerCredit(debit, fee)).toBe(price);
      expect(sellerCredit(debit - 1n, fee)).toBeLessThan(price);
      // The Verifier's closure for a seller receiving +price is the buyer giving −debit.
      expect(closureDelta(price, fee)).toBe(-debit);
      // And for a buyer giving −debit, the seller's closure is +price.
      expect(closureDelta(-debit, fee)).toBe(price);
    }
  });

  it("is zero at a zero fee", () => {
    expect(buyerDebit(123n, 0n)).toBe(123n);
    expect(sellerCredit(123n, 0n)).toBe(123n);
  });

  it("refuses fees outside the Verifier's range", () => {
    expect(() => buyerDebit(1n, -1n)).toThrow("ERR_FEE");
    expect(() => buyerDebit(1n, PIPS_MAX)).toThrow("ERR_FEE");
  });
});

describe("a vault sold for USDC", () => {
  const sale = { vaultContract: "bearer.owner.near", tokenId: "1", payToken: USDC_MAINNET, price: 5_000_000n, feePips: 1n };

  it("is two token_diff intents that balance, with the fee only on the payment", () => {
    const { seller, buyer, buyerPays } = vaultSaleIntents(sale);
    const vault = nftTokenId("bearer.owner.near", "1");
    const usdc = ftTokenId(USDC_MAINNET);
    expect(vault).toBe("nep171:bearer.owner.near:1");
    expect(seller.diff).toEqual({ [vault]: "-1", [usdc]: "5000000" });
    expect(buyer.diff).toEqual({ [vault]: "1", [usdc]: `-${buyerPays}` });
    // Per token: what's credited plus the fee equals what's debited (TransferMatcher::finalize).
    const fee = buyerPays - sellerCredit(buyerPays, 1n);
    expect(BigInt(seller.diff[usdc]) + BigInt(buyer.diff[usdc]) + fee).toBe(0n);
    expect(BigInt(seller.diff[vault]) + BigInt(buyer.diff[vault])).toBe(0n);
  });

  it("refuses a sale for nothing", () => {
    expect(() => vaultSaleIntents({ ...sale, price: 0n })).toThrow("ERR_PRICE");
  });

  it("deposits, settles and withdraws with the calls the Verifier expects", () => {
    expect(depositVaultCall("1")).toMatchObject({ methodName: "nft_transfer_call", args: { receiver_id: "intents.near", token_id: "1", msg: "" }, deposit: 1n });
    expect(withdrawVaultCall("bearer.owner.near", "1", "buyer.near")).toMatchObject({
      methodName: "nft_withdraw",
      args: { token: "bearer.owner.near", receiver_id: "buyer.near", token_id: "1" },
      deposit: 1n,
    });
    expect(executeIntentsCall([])).toMatchObject({ methodName: "execute_intents", args: { signed: [] }, deposit: 0n });
  });

  it("deposits into another Verifier when asked, such as a sandbox copy", () => {
    expect(depositVaultCall("1", undefined, "intents.sandbox").args).toEqual({ receiver_id: "intents.sandbox", token_id: "1", msg: "" });
    expect(depositFtCall(5n, "bob.sandbox", "intents.sandbox").args).toEqual({ receiver_id: "intents.sandbox", amount: "5", msg: "bob.sandbox" });
  });
});
