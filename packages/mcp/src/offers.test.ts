import { USDC_MAINNET } from "@bearervault/sdk/intents";
import type { OfferCheck, VaultOffer } from "@bearervault/sdk/offers";
import type { SealCheck } from "@bearervault/sdk/seal";
import { describe, expect, it } from "vitest";
import { OFFER_TOOLS, amountText, createHandler, siteOfferProblems, type Offers } from "./protocol";

const offer = (tokenId: string, price: string, over: Partial<VaultOffer> = {}): VaultOffer => ({
  version: 1,
  seller: "ada.near",
  vaultContract: "bearervault.near",
  tokenId,
  payToken: USDC_MAINNET,
  price,
  deadline: "2026-12-20T00:00:00Z",
  signed: { standard: "nep413", payload: { message: "{}", nonce: "AA==", recipient: "intents.near" }, public_key: "ed25519:x", signature: "ed25519:y" },
  ...over,
});

const seal = { verdict: "pass", summary: "Sealed, 0 signatures.", contents: [{ confirmed: "0.0001", asset: "ETH", network: "Base" }] } as unknown as SealCheck;
const good: OfferCheck = { buyable: true, problems: [], feePips: 1n, buyerPays: 2_000_002n, seal };
const spent: OfferCheck = { buyable: false, problems: ["It's been used or cancelled: its nonce is spent."], feePips: 1n, buyerPays: 9n, seal };

function server(list: VaultOffer[], withOffers = true) {
  const checked: { tokenId: string; contents?: boolean }[] = [];
  const offers: Offers = {
    readOffers: async () => list,
    parseOffer: (v) => (typeof v === "object" && v !== null && (v as VaultOffer).version === 1 ? (v as VaultOffer) : null),
    checkOffer: async (o, opts) => {
      checked.push({ tokenId: o.tokenId, contents: opts?.contents });
      return o.tokenId === "3" ? spent : good;
    },
  };
  const h = createHandler({ network: "mainnet", checkSeal: async () => seal, vaultsHeldBy: async () => [], offers: withOffers ? offers : null });
  const call = async (name: string, args: object = {}) => (await h.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })) as any;
  return { h, call, checked };
}

describe("offer tools", () => {
  it("are listed, read-only, only when the server reads mainnet offers", async () => {
    const names = async (s: ReturnType<typeof server>) => ((await s.h.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })) as any).result.tools.map((t: any) => t.name);
    expect(await names(server([]))).toEqual(["check_vault", "vaults_held_by", "list_offers", "check_offer"]);
    expect(await names(server([], false))).toEqual(["check_vault", "vaults_held_by"]);
    for (const t of OFFER_TOOLS) expect(t.annotations.readOnlyHint).toBe(true);
    const init = (await server([]).h.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })) as any;
    expect(init.result.instructions).toMatch(/can't buy or sell/);
  });

  it("lists offers cheapest first, each checked with its contents", async () => {
    const s = server([offer("7", "5000000"), offer("3", "1000000"), offer("9", "2000000")]);
    const r = (await s.call("list_offers")).result;
    expect(r.isError).toBe(false);
    expect(r.structuredContent.offers.map((o: any) => o.vault)).toEqual(["3", "9", "7"]);
    expect(r.structuredContent.buyable).toBe(2);
    expect(s.checked.every((c) => c.contents === true)).toBe(true);
    expect(r.content[0].text).toMatch(/^3 offers .* 2 buyable now/);
    expect(r.content[0].text).toContain("NOT BUYABLE: the offer for vault No. 0003");
    expect(r.content[0].text).toContain("https://bearervault.xyz/mainnet/v/9");
    // JSON-safe: no bigints survive
    expect(() => JSON.parse(r.content[1].text)).not.toThrow();
    expect(r.structuredContent.offers[1].buyerPays).toBe("2000002");
  });

  it("says so when nothing is for sale", async () => {
    const r = (await server([]).call("list_offers")).result;
    expect(r.content[0].text).toBe("No vaults are offered for sale on NEAR mainnet right now.");
  });

  it("checks the offer published for a vault number", async () => {
    const s = server([offer("12", "2000000")]);
    const r = (await s.call("check_offer", { vault: "No. 0012" })).result;
    expect(r.structuredContent).toMatchObject({ offered: true, vault: "12", buyable: true, priceText: "2 USDC", buyerPaysText: "2.000002 USDC", onSite: true });
    expect(r.content[0].text).toMatch(/^BUYABLE: vault No\. 0012 from ada\.near for 2 USDC/);
    const none = (await s.call("check_offer", { vault: "40" })).result;
    expect(none.isError).toBe(false);
    expect(none.structuredContent).toEqual({ vault: "40", offered: false });
  });

  it("checks an offer given as JSON, and refuses what isn't one", async () => {
    const s = server([]);
    const r = (await s.call("check_offer", { offer: offer("5", "20000000") })).result;
    expect(r.structuredContent.onSite).toBe(false);
    expect(r.content[0].text).toContain("bearervault.xyz won't trade it: It asks more than the site's 10 USDC cap");
    expect((await s.call("check_offer", { offer: { price: "1" } })).result.isError).toBe(true);
  });

  it("wants exactly one of vault and offer", async () => {
    const s = server([]);
    expect((await s.call("check_offer", {})).error.code).toBe(-32602);
    expect((await s.call("check_offer", { vault: "1", offer: offer("1", "1") })).error.code).toBe(-32602);
  });

  it("applies the site's own limits", () => {
    expect(siteOfferProblems(offer("1", "10000000"))).toEqual([]);
    expect(siteOfferProblems(offer("1", "10000001"))).toHaveLength(1);
    expect(siteOfferProblems(offer("1", "1", { payToken: "usdt.tether-token.near", vaultContract: "x.near" }))).toHaveLength(2);
    expect(amountText("2500000", USDC_MAINNET)).toBe("2.5 USDC");
    expect(amountText(10_000_000n, USDC_MAINNET)).toBe("10 USDC");
    expect(amountText("7", "wrap.near")).toBe("7 (smallest units) of wrap.near");
  });
});
