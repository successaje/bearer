/**
 * The vault page's trade panel offers only what fits the vault and the connected mainnet account.
 * Rendered with React's server renderer, with the wallet and the chain reads stubbed: no network.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { base58, base64 } from "@scure/base";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { nep413Hash } from "@bearervault/sdk/intents";
import { completeOffer, offerToSign, type VaultOffer } from "@bearervault/sdk/offers";
import type { SealCheck } from "@bearervault/sdk/seal";
import { beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  accountId: null as string | null,
  offers: [] as { offer: unknown; check: { buyable: boolean; problems: string[]; buyerPays: bigint | null } }[],
  vaultInIntents: 0n,
}));

vi.mock("@/lib/mainnet/wallet", () => ({
  useMainnetWallet: () => ({ ready: true, accountId: world.accountId, problem: null }),
  connectMainnet: vi.fn(),
  disconnectMainnet: vi.fn(),
  signWithMainnetWallet: vi.fn(),
  sendWithMainnetWallet: vi.fn(),
}));
vi.mock("@/lib/mainnet/hooks", async (actual) => ({
  ...(await actual<typeof import("@/lib/mainnet/hooks")>()),
  useMainnetOffers: () => ({ data: world.offers, isError: false }),
  useIntentsHolding: () => ({ data: { usdc: 0n, vault: world.vaultInIntents }, isError: false }),
}));

const { TradePanel } = await import("@/components/mainnet/mainnet-trade");

const seed = ed25519.utils.randomSecretKey();
function offer(price: bigint, seller = "seller.near"): VaultOffer {
  const t = offerToSign({ seller, tokenId: "2", price, deadline: new Date(Date.now() + 86_400_000) });
  return completeOffer(t, {
    publicKey: `ed25519:${base58.encode(ed25519.getPublicKey(seed))}`,
    signature: base64.encode(ed25519.sign(nep413Hash(t.message, t.nonce, t.recipient), seed)),
  });
}
const check = (over: Partial<SealCheck> = {}) =>
  ({ vault: "2", sealed: true, signaturesRequested: 0, contractLocked: true, holder: { account: "intents.near", kind: "intents" }, ...over }) as SealCheck;
const render = (c: SealCheck) =>
  renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(TradePanel, { check: c })))
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/\s+/g, " ");

beforeEach(() => {
  world.accountId = null;
  world.offers = [];
  world.vaultInIntents = 0n;
});

describe("the mainnet trade panel", () => {
  it("asks a visitor to connect a mainnet wallet, and always states the cap", () => {
    const html = render(check({ holder: { account: "holder.near", kind: "account" } as SealCheck["holder"] }));
    expect(html).toContain("Connect a mainnet wallet");
    expect(html).toContain("at most 10 USDC");
  });

  it("offers the holder a price form capped at 10 USDC", () => {
    world.accountId = "holder.near";
    const html = render(check({ holder: { account: "holder.near", kind: "account" } as SealCheck["holder"] }));
    expect(html).toContain("Price, in USDC");
    expect(html).toContain("Sign the offer");
    expect(html).not.toContain("Take it back");
  });

  it("tells anyone else only the holder can list it", () => {
    world.accountId = "someone.near";
    expect(render(check({ holder: { account: "holder.near", kind: "account" } as SealCheck["holder"] }))).toContain("Only its holder can list it");
  });

  it("lets the seller cancel their own listed offer", () => {
    world.accountId = "seller.near";
    world.vaultInIntents = 1n;
    world.offers = [{ offer: offer(2_500_000n), check: { buyable: true, problems: [], buyerPays: 2_500_003n } }];
    const html = render(check());
    expect(html).toContain("You're selling it for");
    expect(html).toContain("Cancel the offer");
  });

  it("lets an owner list or take back a vault left in Intents with no offer", () => {
    world.accountId = "seller.near";
    world.vaultInIntents = 1n;
    const html = render(check());
    expect(html).toContain("not listed");
    expect(html).toContain("Sign the offer");
    expect(html).toContain("Take it back to my account");
  });

  it("offers a buyer the purchase, with the price and what they pay", () => {
    world.accountId = "buyer.near";
    world.offers = [{ offer: offer(2_500_000n), check: { buyable: true, problems: [], buyerPays: 2_500_003n } }];
    const html = render(check());
    expect(html).toContain("2.5 USDC");
    expect(html).toContain("you pay 2.500003 USDC");
    expect(html).toContain("Buy No. 0002");
  });

  it("won't let anyone buy an offer above the cap, saying why", () => {
    world.accountId = "buyer.near";
    world.offers = [{ offer: offer(25_000_000n), check: { buyable: true, problems: [], buyerPays: 25_000_025n } }];
    const html = render(check());
    expect(html).toContain("not buyable here");
    expect(html).toContain("more than this site's 10 USDC cap");
    expect(html).not.toContain("Buy No. 0002");
  });

  it("shows a seller whose offer settled that it's no longer theirs to cancel", () => {
    world.accountId = "seller.near";
    world.offers = [{ offer: offer(2_500_000n), check: { buyable: false, problems: ["It's been used or cancelled: its nonce is spent."], buyerPays: 2_500_003n } }];
    const html = render(check());
    expect(html).toContain("It's your own offer, and you no longer hold the vault in NEAR Intents.");
    expect(html).not.toContain("Cancel the offer");
  });

  it("offers nothing for an opened vault", () => {
    world.accountId = "holder.near";
    const html = render(check({ sealed: false, signaturesRequested: 1, holder: { account: "holder.near", kind: "account" } as SealCheck["holder"] }));
    expect(html).toContain("Only a sealed vault with 0 signatures");
    expect(html).not.toContain("Sign the offer");
  });
});
