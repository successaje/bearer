/**
 * Read-only, with throwaway keys: what the site's Sell, Buy, Cancel and Cash out buttons on /mainnet
 * would ask a wallet to approve, planned by `@bearervault/sdk/offers` from mainnet's real state
 * (docs/INTENTS_SALE.md, step 4). Nothing is sent, and nothing could be: a throwaway key signs the
 * offer and the buyer's half, and the Verifier must refuse to simulate them.
 *
 *   pnpm spike:buttons                      # vault BUTTONS_VAULT (default 2), its current holder as the seller
 *
 * The buyer is MAINNET_BUYER, or a throwaway implicit account. The report goes to spike/reports.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import { USDC_MAINNET, nep413Hash } from "@bearervault/sdk/intents";
import {
  buyerHalfToSign,
  cancelToSign,
  cancelTransactions,
  cashOutTransactions,
  checkOffer,
  completeBuyerHalf,
  completeCancel,
  completeOffer,
  listingTransactions,
  offerProblems,
  offerToSign,
  purchaseFunding,
  purchaseTransactions,
  simulateSale,
  type SaleTx,
  type ToSign,
} from "@bearervault/sdk/offers";
import { expect, it } from "vitest";

const RPC = process.env.NEAR_MAINNET_RPC ?? "https://rpc.mainnet.fastnear.com";
const CONTRACT = process.env.MAINNET_CONTRACT ?? "bearervault.near";
const TOKEN_ID = process.env.BUTTONS_VAULT ?? "2";
const PRICE = 1_000_000n; // 1 USDC: under the site's 10 USDC cap

async function view<T>(contractId: string, method: string, args: object = {}): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { request_type: "call_function", finality: "final", account_id: contractId, method_name: method, args_base64: Buffer.from(JSON.stringify(args)).toString("base64") } }),
  });
  const body = (await res.json()) as { result: { result: number[] } };
  return JSON.parse(Buffer.from(body.result.result).toString()) as T;
}

const throwaway = () => {
  const seed = ed25519.utils.randomSecretKey();
  const publicKey = ed25519.getPublicKey(seed);
  return { publicKey, sign: (t: ToSign) => ({ publicKey, signature: ed25519.sign(nep413Hash(t.message, t.nonce, t.recipient), seed) }) };
};
const shape = (txs: SaleTx[]) =>
  txs.map((t) => `${t.receiverId === USDC_MAINNET ? "USDC" : t.receiverId}: ${t.calls.map((c) => `${c.methodName}${c.deposit > 1n ? ` + ${Number(c.deposit) / 1e24} NEAR` : ""}`).join(", ")}`);

it("plans every button's batch from mainnet's state; the real Verifier refuses the throwaway key", async () => {
  const token = await view<{ owner_id: string } | null>(CONTRACT, "nft_token", { token_id: TOKEN_ID });
  const seller = token!.owner_id;
  const sk = throwaway();
  const t = offerToSign({ seller, tokenId: TOKEN_ID, price: PRICE, deadline: new Date(Date.now() + 86_400_000), vaultContract: CONTRACT });
  const offer = completeOffer(t, sk.sign(t));
  const listing = await listingTransactions(offer, { rpcUrl: RPC });
  const check = await checkOffer(offer, { rpcUrl: RPC, contents: false });

  const bk = throwaway();
  const buyer = process.env.MAINNET_BUYER ?? Buffer.from(bk.publicKey).toString("hex");
  const bt = buyerHalfToSign(offer, { buyer, feePips: check.feePips ?? 1n });
  const half = completeBuyerHalf(bt, bk.sign(bt));
  const funding = await purchaseFunding(offer, { buyer, publicKey: bk.publicKey, buyerPays: bt.buyerPays, rpcUrl: RPC });
  const sim = await simulateSale(offer, half, { rpcUrl: RPC });
  const ct = cancelToSign(offer);
  const cancel = cancelTransactions(offer, completeCancel(ct, sk.sign(ct)));
  const cashOut = await cashOutTransactions({ accountId: seller, rpcUrl: RPC });

  const report = {
    at: new Date().toISOString(),
    vault: { contract: CONTRACT, token_id: TOKEN_ID, holder: seller },
    offer: { price_usdc: "1", local_problems: offerProblems(offer) },
    sell: shape(listing),
    check: { buyable: check.buyable, fee_pips: check.feePips, buyer_pays: check.buyerPays, problems: check.problems },
    buy: {
      buyer,
      funding: shape(funding.transactions),
      in_intents: funding.inIntents,
      in_wallet: funding.inWallet,
      top_up: funding.topUp,
      enough: funding.enough,
      purchase: shape(purchaseTransactions(offer, half, { buyer })),
    },
    simulation: sim.ok ? "simulated with no error (unexpected: a throwaway key signed)" : sim.error,
    cancel: shape(cancel),
    cash_out: { amount: cashOut.amount, transactions: shape(cashOut.transactions) },
  };
  const text = `${JSON.stringify(report, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`;
  console.log(text);
  const dir = join(import.meta.dirname, "reports");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `intents-buttons-${report.at.replace(/[:]/g, "-")}.json`), text);

  expect(offerProblems(offer)).toEqual([]);
  expect(listing.at(-1)?.receiverId).toBe("social.near");
  expect(check.problems).toContain(`The key it's signed with isn't one ${seller} has registered with intents.near.`);
  expect(funding.transactions.at(-1)?.receiverId).toBe(USDC_MAINNET);
  expect(sim.ok).toBe(false);
  expect(shape(cancel)).toEqual(["intents.near: execute_intents, nft_withdraw", "social.near: set"]);
});
