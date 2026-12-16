import { ed25519 } from "@noble/curves/ed25519.js";
import { base58, base64, hex } from "@scure/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nep413Hash, vaultSaleIntents } from "./intents";
import {
  SOCIAL_DB_MIN_STORAGE,
  buyerHalfToSign,
  cancelToSign,
  cancelTransactions,
  cashOutTransactions,
  checkOffer,
  completeBuyerHalf,
  completeCancel,
  completeOffer,
  ftStorageNeeded,
  listingTransactions,
  offerStorageDeposit,
  offerKey,
  offerProblems,
  offerToSign,
  parseOffer,
  publishOfferCall,
  purchaseFunding,
  purchaseTransactions,
  readOffers,
  removeOfferCall,
  simulateSale,
  takeBackTransactions,
  type ToSign,
  type VaultOffer,
} from "./offers";
import { MAINNET_ENDPOINTS } from "./testnet/config";

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-12-09T12:00:00Z");
const PRICE = 2_500_000n; // 2.5 USDC
const key = () => {
  const seed = ed25519.utils.randomSecretKey();
  return { seed, publicKey: ed25519.getPublicKey(seed) };
};
/** What a wallet's signMessage does: sign the NEP-413 hash with the account's key. */
const signWith = (k: { seed: Uint8Array; publicKey: Uint8Array }, t: ToSign) => ({
  publicKey: `ed25519:${base58.encode(k.publicKey)}`,
  signature: base64.encode(ed25519.sign(nep413Hash(t.message, t.nonce, t.recipient), k.seed)),
});
const seller = key();
const makeOffer = (over: Partial<Parameters<typeof offerToSign>[0]> = {}, k = seller) => {
  const t = offerToSign({ seller: "seller.near", tokenId: "2", price: PRICE, deadline: new Date(NOW.getTime() + 2 * 86_400_000), now: NOW, ...over });
  return completeOffer(t, signWith(k, t));
};

describe("making an offer", () => {
  it("signs exactly the sale it shows, and survives a round trip through JSON", () => {
    const offer = makeOffer();
    expect(offer).toMatchObject({ version: 1, seller: "seller.near", vaultContract: "bearervault.near", tokenId: "2", price: "2500000", deadline: "2026-12-11T12:00:00Z" });
    expect(JSON.parse(offer.signed.payload.message)).toEqual({
      signer_id: "seller.near",
      deadline: "2026-12-11T12:00:00Z",
      intents: [{ intent: "token_diff", diff: { "nep171:bearervault.near:2": "-1", "nep141:17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1": "2500000" } }],
    });
    expect(offer.signed.payload.recipient).toBe("intents.near");
    expect(offerProblems(offer, { now: NOW })).toEqual([]);
    expect(parseOffer(JSON.stringify(offer))).toEqual(offer);
  });

  it("refuses a deadline that has passed, or one more than 7 days away", () => {
    expect(() => makeOffer({ deadline: new Date(NOW.getTime() - 1000) })).toThrow(/passed/);
    expect(() => makeOffer({ deadline: new Date(NOW.getTime() + 8 * 86_400_000) })).toThrow(/7 days/);
  });
});

describe("an offer that doesn't say what it signs", () => {
  it("is caught when the shown price differs from the signed one", () => {
    const offer = { ...makeOffer(), price: "1" };
    expect(offerProblems(offer, { now: NOW })).toContain("What it signs isn't the sale it shows: this vault for this price, and nothing else.");
  });

  it("is caught when the signature, the recipient or the signer is wrong", () => {
    const offer = makeOffer();
    const forged = { ...offer, signed: { ...offer.signed, signature: `ed25519:${base58.encode(new Uint8Array(64).fill(7))}` } };
    expect(offerProblems(forged, { now: NOW })).toContain("Its signature doesn't verify.");
    const elsewhere = makeOffer({ verifier: "other.near" });
    expect(offerProblems(elsewhere, { now: NOW })).toContain("It's signed for other.near, not intents.near.");
    expect(offerProblems({ ...offer, seller: "someone.near" }, { now: NOW })).toContain("It's signed for another account than the seller it names.");
  });

  it("is caught when it's signed with a weak all-zero key, which verifies anything by default", () => {
    const offer = makeOffer();
    const zero = { ...offer, signed: { ...offer.signed, public_key: `ed25519:${base58.encode(new Uint8Array(32))}`, signature: `ed25519:${base58.encode(new Uint8Array(64))}` } };
    const problems = offerProblems(zero, { now: NOW });
    expect(problems).toContain("Its key is a weak (small-order) ed25519 key, which no wallet makes.");
    expect(problems).not.toContain("Its signature doesn't verify.");
  });

  it("is caught when it has expired", () => {
    expect(offerProblems(makeOffer(), { now: new Date(NOW.getTime() + 3 * 86_400_000) })).toContain("It has expired.");
  });

  it("isn't parsed at all when its shape is wrong", () => {
    expect(parseOffer("{")).toBeNull();
    expect(parseOffer({ ...makeOffer(), price: "-5" })).toBeNull();
    expect(parseOffer({ ...makeOffer(), version: 2 })).toBeNull();
  });
});

/** A fake of mainnet's NEAR RPC: the Verifier's views, the vault, and access keys. */
function serve(w: { keys?: string[]; nonceUsed?: boolean; held?: string; fee?: number; vault?: Record<string, unknown>; contractKeys?: number; simulate?: string; listed?: string[]; social?: Record<string, unknown> }) {
  const vault = {
    token_id: "2",
    owner_id: "intents.near",
    state: { kind: "sealed" },
    signatures_requested: 0,
    withdrawal_count: 0,
    keys: null,
    btc_address: "tb1q",
    evm_address: "0xbb",
    sol_address: "So1",
    paths: { btc: "", evm: "", sol: "" },
    custody: [{ account_id: "intents.near", since_ns: "1796600000000000000" }],
    created_at_ns: "1796600000000000000",
    name: null,
    finish: "obsidian",
    ...w.vault,
  };
  const answer = (v: unknown) => new Response(JSON.stringify({ result: { result: Array.from(new TextEncoder().encode(JSON.stringify(v))) } }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(MAINNET_ENDPOINTS.near);
      const p = JSON.parse(String(init?.body)).params;
      if (p.request_type === "view_access_key_list") {
        const n = p.account_id === "bearervault.near" ? (w.contractKeys ?? 0) : 2;
        return new Response(JSON.stringify({ result: { keys: Array(n).fill({}) } }));
      }
      const args = JSON.parse(new TextDecoder().decode(base64.decode(p.args_base64)));
      switch (`${p.account_id}.${p.method_name}`) {
        case "intents.near.public_keys_of":
          return answer(w.keys ?? [`ed25519:${base58.encode(seller.publicKey)}`]);
        case "intents.near.is_nonce_used":
          return answer(w.nonceUsed ?? false);
        case "intents.near.mt_balance_of":
          expect(args.token_id).toBe("nep171:bearervault.near:2");
          return answer(w.held ?? "1");
        case "intents.near.fee":
          return answer(w.fee ?? 1);
        case "intents.near.simulate_intents":
          expect(p.finality).toBe("optimistic");
          if (w.simulate === "unbalanced") return answer({ intents_executed: [], invariant_violated: { unmatched_deltas: { "nep141:x": "-1" } } });
          if (w.simulate) return new Response(JSON.stringify({ result: { error: w.simulate } }));
          return answer({ intents_executed: [] });
        case "bearervault.near.vault":
          return answer(vault);
        case "bearervault.near.nft_tokens_for_owner":
          expect(args.account_id).toBe("intents.near");
          return answer((w.listed ?? []).map((token_id) => ({ token_id })));
        case "social.near.get":
          expect(args.keys.every((k: string) => !k.includes("*"))).toBe(true);
          return answer(w.social ?? {});
      }
      throw new Error(`unexpected ${p.account_id}.${p.method_name}`);
    }),
  );
}

describe("checkOffer", () => {
  it("passes a genuine offer for a sealed vault the seller holds in Intents, with what the buyer pays", async () => {
    serve({});
    const c = await checkOffer(makeOffer(), { contents: false, now: NOW });
    expect(c.problems).toEqual([]);
    expect(c.buyable).toBe(true);
    expect(c.feePips).toBe(1n);
    expect(c.buyerPays).toBe(vaultSaleIntents({ vaultContract: "bearervault.near", tokenId: "2", payToken: "x", price: PRICE, feePips: 1n }).buyerPays);
    expect(c.seal).toMatchObject({ network: "mainnet", sealed: true, signaturesRequested: 0, holder: { account: "intents.near", kind: "intents" } });
  });

  it("refuses a cancelled or used offer, and a vault the seller no longer holds in Intents", async () => {
    serve({ nonceUsed: true, held: "0" });
    const c = await checkOffer(makeOffer(), { contents: false, now: NOW });
    expect(c.buyable).toBe(false);
    expect(c.problems).toContain("It's been used or cancelled: its nonce is spent.");
    expect(c.problems).toContain("seller.near doesn't hold vault No. 2 in NEAR Intents.");
  });

  it("refuses an opened or signed vault, an unlocked contract, and a vault outside Intents", async () => {
    serve({ vault: { state: { kind: "opened", at_ns: "1", by: "x.near" }, signatures_requested: 1, owner_id: "seller.near" }, contractKeys: 1 });
    const c = await checkOffer(makeOffer(), { contents: false, now: NOW });
    expect(c.problems).toEqual(
      expect.arrayContaining([
        "The vault isn't sealed.",
        "1 signatures were requested for the vault.",
        "bearervault.near isn't locked, or that couldn't be read.",
        "The vault isn't in NEAR Intents: seller.near holds it.",
      ]),
    );
  });

  it("refuses a key the seller hasn't registered, but accepts an implicit account's own key", async () => {
    serve({ keys: [] });
    expect((await checkOffer(makeOffer(), { contents: false, now: NOW })).problems).toContain(
      "The key it's signed with isn't one seller.near has registered with intents.near.",
    );
    const link = key();
    const implicitSeller = hex.encode(link.publicKey);
    serve({ keys: [] });
    const c = await checkOffer(makeOffer({ seller: implicitSeller }, link), { contents: false, now: NOW });
    expect(c.problems).toEqual([]);
  });
});

describe("the buyer's half, the simulation and the cancel", () => {
  it("builds the buyer's half with the fee, valid for minutes, and never for the seller", () => {
    const offer = makeOffer();
    const t = buyerHalfToSign(offer, { buyer: "buyer.near", feePips: 1n, now: NOW });
    const m = JSON.parse(t.message);
    expect(m.signer_id).toBe("buyer.near");
    expect(m.deadline).toBe("2026-12-09T12:10:00Z");
    expect(m.intents[0].diff["nep171:bearervault.near:2"]).toBe("1");
    expect(m.intents[0].diff["nep141:17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1"]).toBe(`-${t.buyerPays}`);
    expect(() => buyerHalfToSign(offer, { buyer: "seller.near", feePips: 1n })).toThrow(/own offer/);
  });

  it("reports the Verifier's refusal from the simulation instead of throwing", async () => {
    const offer = makeOffer();
    const buyer = key();
    const t = buyerHalfToSign(offer, { buyer: "buyer.near", feePips: 1n, now: NOW });
    const half = completeBuyerHalf(t, signWith(buyer, t));
    serve({});
    expect(await simulateSale(offer, half)).toEqual({ ok: true });
    serve({ simulate: "insufficient balance or overflow" });
    const r = await simulateSale(offer, half);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/insufficient balance/);
    // An answer without a panic still fails if the halves don't balance.
    serve({ simulate: "unbalanced" });
    const u = await simulateSale(offer, half);
    expect(u.ok).toBe(false);
    expect(!u.ok && u.error).toMatch(/don't balance/);
  });

  it("cancels with the offer's own nonce and no intents", () => {
    const offer = makeOffer();
    const c = cancelToSign(offer, { now: NOW });
    expect(base64.encode(c.nonce)).toBe(offer.signed.payload.nonce);
    expect(c.recipient).toBe("intents.near");
    expect(JSON.parse(c.message)).toEqual({ signer_id: "seller.near", deadline: "2026-12-09T12:10:00Z", intents: [] });
  });
});

describe("offers in SocialDB", () => {
  it("publishes under the seller's own account, and removes with null", () => {
    const offer = makeOffer();
    const call = publishOfferCall(offer);
    expect(call.methodName).toBe("set");
    expect((call.args as { data: Record<string, { bearer: { offers: Record<string, string> } }> }).data["seller.near"].bearer.offers["2"]).toBe(JSON.stringify(offer));
    expect(call.deposit).toBeGreaterThan(0n);
    expect(removeOfferCall("seller.near", "2").args).toEqual({ data: { "seller.near": { bearer: { offers: { "2": null } } } } });
    expect(offerKey("seller.near", "2")).toBe("seller.near/bearer/offers/2");
  });

  it("finds offers through the vaults Intents holds and who deposited each, never by scanning SocialDB", async () => {
    const good = makeOffer();
    // Vault 2 was deposited by seller.near; SocialDB also holds a misplaced and a broken entry.
    serve({
      listed: ["2"],
      vault: { custody: [{ account_id: "seller.near", since_ns: "1" }, { account_id: "intents.near", since_ns: "2" }] },
      social: { "seller.near": { bearer: { offers: { "2": JSON.stringify(good), "4": "not json" } } } },
    });
    const offers: VaultOffer[] = await readOffers();
    expect(offers).toEqual([good]);
  });

  it("ignores an entry that names another seller than the depositor", async () => {
    const someoneElses = makeOffer({ seller: "other.near" });
    serve({
      listed: ["2"],
      vault: { custody: [{ account_id: "seller.near", since_ns: "1" }, { account_id: "intents.near", since_ns: "2" }] },
      social: { "seller.near": { bearer: { offers: { "2": JSON.stringify(someoneElses) } } } },
    });
    expect(await readOffers()).toEqual([]);
  });
});

describe("getting paid", () => {
  it("says what the seller must deposit with the token before withdrawing to it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const p = JSON.parse(String(init?.body)).params;
        const v = p.method_name === "storage_balance_of" ? null : { min: "1250000000000000000000", max: "1250000000000000000000" };
        return new Response(JSON.stringify({ result: { result: Array.from(new TextEncoder().encode(JSON.stringify(v))) } }));
      }),
    );
    expect(await ftStorageNeeded({ token: "usdc.near", accountId: "seller.near" })).toBe(1_250_000_000_000_000_000_000n);
  });
});

/** A fake of mainnet's NEAR RPC answering `<contract>.<method>` from a table; anything else fails the test. */
function chain(views: Record<string, (args: Record<string, unknown>) => unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const p = JSON.parse(String(init?.body)).params;
      const answer = views[`${p.account_id}.${p.method_name}`];
      if (!answer) throw new Error(`unexpected ${p.account_id}.${p.method_name}`);
      const v = answer(JSON.parse(new TextDecoder().decode(base64.decode(p.args_base64))));
      return new Response(JSON.stringify({ result: { result: Array.from(new TextEncoder().encode(JSON.stringify(v))) } }));
    }),
  );
}
const sellerKeyText = `ed25519:${base58.encode(seller.publicKey)}`;
const methods = (txs: { receiverId: string; calls: { methodName: string }[] }[]) => txs.map((t) => `${t.receiverId}: ${t.calls.map((c) => c.methodName).join(", ")}`);

describe("the transactions behind each button", () => {
  it("lists from scratch: registers the key, deposits the vault, publishes with SocialDB's first-write minimum", async () => {
    const offer = makeOffer();
    chain({
      "intents.near.public_keys_of": () => [],
      "bearervault.near.nft_token": () => ({ token_id: "2", owner_id: "seller.near" }),
      "intents.near.mt_balance_of": (a) => (expect(a).toEqual({ account_id: "seller.near", token_id: "nep171:bearervault.near:2" }), "0"),
      "social.near.storage_balance_of": () => null,
    });
    const txs = await listingTransactions(offer);
    expect(methods(txs)).toEqual(["intents.near: add_public_key", "bearervault.near: nft_transfer_call", "social.near: set"]);
    expect(txs[0].calls[0].args).toEqual({ public_key: sellerKeyText });
    expect(txs[1].calls[0].args).toEqual({ receiver_id: "intents.near", token_id: "2", msg: "" });
    expect(txs[2].calls[0].deposit).toBe(SOCIAL_DB_MIN_STORAGE);
    expect(txs.every((t) => t.purpose.length > 0)).toBe(true);
  });

  it("lists again with only what's missing: a vault already in Intents, a key and storage already there", async () => {
    const offer = makeOffer();
    chain({
      "intents.near.public_keys_of": () => [sellerKeyText],
      "bearervault.near.nft_token": () => ({ token_id: "2", owner_id: "intents.near" }),
      "intents.near.mt_balance_of": () => "1",
      "social.near.storage_balance_of": () => ({ total: "50000000000000000000000", available: "30000000000000000000000" }),
    });
    const txs = await listingTransactions(offer);
    expect(methods(txs)).toEqual(["social.near: set"]);
    expect(txs[0].calls[0].deposit).toBe(0n);
  });

  it("tops up SocialDB storage by the difference when it covers part of the offer", async () => {
    const offer = makeOffer();
    chain({
      "intents.near.public_keys_of": () => [sellerKeyText],
      "bearervault.near.nft_token": () => ({ token_id: "2", owner_id: "intents.near" }),
      "intents.near.mt_balance_of": () => "1",
      "social.near.storage_balance_of": () => ({ total: "20000000000000000000000", available: "1000" }),
    });
    const [tx] = await listingTransactions(offer);
    expect(tx.calls[0].deposit).toBe(offerStorageDeposit(offer) - 1000n);
  });

  it("refuses to list a vault the seller holds neither on the contract nor in Intents", async () => {
    chain({
      "intents.near.public_keys_of": () => [sellerKeyText],
      "bearervault.near.nft_token": () => ({ token_id: "2", owner_id: "someone.near" }),
      "intents.near.mt_balance_of": () => "0",
      "social.near.storage_balance_of": () => null,
    });
    await expect(listingTransactions(makeOffer())).rejects.toThrow(/ERR_NOT_HOLDER/);
  });

  it("cancels and takes the vault back in one transaction on the Verifier, then removes the offer", () => {
    const offer = makeOffer();
    const t = cancelToSign(offer, { now: NOW });
    const signedCancel = completeCancel(t, signWith(seller, t));
    const txs = cancelTransactions(offer, signedCancel);
    expect(methods(txs)).toEqual(["intents.near: execute_intents, nft_withdraw", "social.near: set"]);
    expect(txs[0].calls[0].args).toEqual({ signed: [signedCancel] });
    expect(txs[0].calls[1].args).toEqual({ token: "bearervault.near", receiver_id: "seller.near", token_id: "2" });
    expect(txs[1].calls[0]).toEqual(removeOfferCall("seller.near", "2"));
    expect(methods(cancelTransactions(offer, signedCancel, { takeBack: false }))).toEqual(["intents.near: execute_intents", "social.near: set"]);
  });

  it("takes a vault back out of Intents on its own", () => {
    const [tx] = takeBackTransactions({ accountId: "seller.near", tokenId: "2" });
    expect(tx.receiverId).toBe("intents.near");
    expect(tx.calls[0].args).toEqual({ token: "bearervault.near", receiver_id: "seller.near", token_id: "2" });
  });

  it("funds a purchase with only the shortfall, and says when the wallet can't cover it", async () => {
    const offer = makeOffer();
    const buyer = key();
    const buyerPays = vaultSaleIntents({ vaultContract: "bearervault.near", tokenId: "2", payToken: offer.payToken, price: PRICE, feePips: 1n }).buyerPays;
    const views = (inIntents: string, inWallet: string, keys: string[]) =>
      chain({
        "intents.near.public_keys_of": () => keys,
        "intents.near.mt_balance_of": (a) => (expect(a.token_id).toBe(`nep141:${offer.payToken}`), inIntents),
        [`${offer.payToken}.ft_balance_of`]: (a) => (expect(a.account_id).toBe("buyer.near"), inWallet),
      });

    views("1000000", "5000000", []);
    const f = await purchaseFunding(offer, { buyer: "buyer.near", publicKey: buyer.publicKey, buyerPays });
    expect(methods(f.transactions)).toEqual(["intents.near: add_public_key", `${offer.payToken}: ft_transfer_call`]);
    expect(f.topUp).toBe(buyerPays - 1_000_000n);
    expect(f.transactions[1].calls[0].args).toEqual({ receiver_id: "intents.near", amount: (buyerPays - 1_000_000n).toString(), msg: "" });
    expect(f.enough).toBe(true);

    views("0", "2000000", [`ed25519:${base58.encode(buyer.publicKey)}`]);
    const short = await purchaseFunding(offer, { buyer: "buyer.near", publicKey: buyer.publicKey, buyerPays });
    expect(short.enough).toBe(false);
    expect(short.inWallet).toBe(2_000_000n);

    views(buyerPays.toString(), "0", [`ed25519:${base58.encode(buyer.publicKey)}`]);
    const ready = await purchaseFunding(offer, { buyer: "buyer.near", publicKey: buyer.publicKey, buyerPays });
    expect(ready.transactions).toEqual([]);
    expect(ready.enough).toBe(true);
  });

  it("settles both halves and brings the vault out to the buyer in one transaction", () => {
    const offer = makeOffer();
    const buyer = key();
    const t = buyerHalfToSign(offer, { buyer: "buyer.near", feePips: 1n, now: NOW });
    const half = completeBuyerHalf(t, signWith(buyer, t));
    const [tx, ...rest] = purchaseTransactions(offer, half, { buyer: "buyer.near" });
    expect(rest).toEqual([]);
    expect(methods([tx])).toEqual(["intents.near: execute_intents, nft_withdraw"]);
    expect(tx.calls[0].args).toEqual({ signed: [offer.signed, half] });
    expect(tx.calls[1].args).toEqual({ token: "bearervault.near", receiver_id: "buyer.near", token_id: "2" });
    expect(tx.calls.reduce((g, c) => g + c.gas, 0n)).toBeLessThanOrEqual(300n * 10n ** 12n);
  });

  it("cashes out everything held in Intents, registering with the token first if needed", async () => {
    const views = (held: string, registered: boolean) =>
      chain({
        "intents.near.mt_balance_of": () => held,
        [`17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1.storage_balance_of`]: () => (registered ? { total: "1", available: "0" } : null),
        [`17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1.storage_balance_bounds`]: () => ({ min: "1250000000000000000000", max: null }),
      });
    views("2500000", false);
    const out = await cashOutTransactions({ accountId: "seller.near" });
    expect(out.amount).toBe(2_500_000n);
    expect(methods(out.transactions)).toEqual(["17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1: storage_deposit", "intents.near: ft_withdraw"]);
    expect(out.transactions[0].calls[0].deposit).toBe(1_250_000_000_000_000_000_000n);

    views("2500000", true);
    expect(methods((await cashOutTransactions({ accountId: "seller.near" })).transactions)).toEqual(["intents.near: ft_withdraw"]);
    views("0", true);
    expect(await cashOutTransactions({ accountId: "seller.near" })).toEqual({ transactions: [], amount: 0n });
    views("10", true);
    await expect(cashOutTransactions({ accountId: "seller.near", amount: 11n })).rejects.toThrow(/ERR_AMOUNT/);
  });
});
