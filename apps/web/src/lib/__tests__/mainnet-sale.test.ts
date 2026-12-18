import { ed25519 } from "@noble/curves/ed25519.js";
import { base58, base64 } from "@scure/base";
import { completeOffer, offerToSign, type VaultOffer } from "@bearervault/sdk/offers";
import { nep413Hash } from "@bearervault/sdk/intents";
import { describe, expect, it } from "vitest";
import type { SealCheck } from "@bearervault/sdk/seal";
import { PRICE_CAP, parseUsdc, priceProblem, sellableBy, siteOfferProblems, walletError } from "@/lib/mainnet/sale";
import { mainnetAccountProblem } from "@/lib/mainnet/wallet";

const seed = ed25519.utils.randomSecretKey();
function offer(price: bigint, over: Partial<Parameters<typeof offerToSign>[0]> = {}): VaultOffer {
  const t = offerToSign({ seller: "seller.near", tokenId: "2", price, deadline: new Date(Date.now() + 86_400_000), ...over });
  return completeOffer(t, {
    publicKey: `ed25519:${base58.encode(ed25519.getPublicKey(seed))}`,
    signature: base64.encode(ed25519.sign(nep413Hash(t.message, t.nonce, t.recipient), seed)),
  });
}

describe("selling and buying on mainnet: this site's rules", () => {
  it("caps every offer at 10 USDC while the contracts are unaudited", () => {
    expect(PRICE_CAP).toBe(10_000_000n);
    expect(priceProblem(10_000_000n)).toBeNull();
    expect(priceProblem(10_000_001n)).toMatch(/At most 10 USDC/);
    expect(priceProblem(null)).toMatch(/Enter a price/);
  });

  it("reads a price as USDC with at most 6 decimals, and nothing else", () => {
    expect(parseUsdc("2.5")).toBe(2_500_000n);
    expect(parseUsdc(" 10 ")).toBe(10_000_000n);
    expect(parseUsdc(".25")).toBe(250_000n);
    expect(parseUsdc("0.000001")).toBe(1n);
    expect(parseUsdc("1,000")).toBe(1_000_000_000n);
    for (const bad of ["", ".", "0", "0.0", "-1", "1e3", "1.0000001", "abc", "1.2.3"]) expect(parseUsdc(bad), bad).toBeNull();
  });

  it("won't trade an offer above the cap, or one that isn't USDC for bearervault.near through intents.near", () => {
    expect(siteOfferProblems(offer(10_000_000n))).toEqual([]);
    expect(siteOfferProblems(offer(10_000_001n))).toEqual([expect.stringMatching(/more than this site's 10 USDC cap/)]);
    expect(siteOfferProblems(offer(1n, { payToken: "usdt.tether-token.near" }))).toEqual(["It isn't paid in USDC."]);
    expect(siteOfferProblems(offer(1n, { vaultContract: "bearer.other.near" }))).toEqual(["It's for a vault on bearer.other.near, not bearervault.near."]);
    expect(siteOfferProblems(offer(1n, { verifier: "other.near" }))).toEqual(["It's signed for other.near, not intents.near."]);
  });

  it("says plainly when the wallet was closed, and that nothing was sent", () => {
    expect(walletError(new Error("User rejected"))).toBe("You closed the wallet without approving. Nothing was sent.");
    expect(walletError(new Error("TIMEOUT: rpc"))).toMatch(/didn't answer/);
    expect(walletError(new Error("ERR_NOT_HOLDER: x"))).toMatch(/doesn't hold this vault/);
  });

  it("refuses a testnet account before asking mainnet anything", async () => {
    expect(await mainnetAccountProblem("alice.testnet")).toMatch(/testnet account/);
  });
});

describe("the vaults an account could list", () => {
  const v = (vault: string, account: string, sealed: boolean, signaturesRequested: number) =>
    ({ vault, sealed, signaturesRequested, holder: { account } }) as unknown as SealCheck;
  const vaults = [v("5", "ada.near", true, 0), v("4", "ada.near", false, 1), v("3", "intents.near", true, 0), v("2", "ada.near", true, 0), v("1", "bo.near", true, 0)];

  it("are the sealed ones it holds itself, with 0 signatures, newest first", () => {
    expect(sellableBy(vaults, "ada.near").map((x) => x.vault)).toEqual(["5", "2"]);
  });

  it("are none without a wallet, or for an account that holds none", () => {
    expect(sellableBy(vaults, null)).toEqual([]);
    expect(sellableBy(vaults, "zed.near")).toEqual([]);
  });
});
