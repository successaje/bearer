"use client";

/**
 * Selling and buying a vault on mainnet through NEAR Intents (docs/INTENTS_SALE.md, step 4). Every
 * step is planned by `@bearervault/sdk/offers` from the chain as it is now, shown in plain words, and
 * then signed in the user's own wallet: this site holds no key and runs no server in the path. It
 * lists and buys offers of at most 10 USDC while Bearer's contracts are unaudited (lib/mainnet/sale.ts).
 */
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { SealCheck } from "@bearervault/sdk/seal";
import { INTENTS_CONTRACT, USDC_MAINNET, ftTokenId, type SignedNep413Intent } from "@bearervault/sdk/intents";
import {
  buyerHalfToSign,
  cancelToSign,
  cancelTransactions,
  cashOutTransactions,
  checkOffer,
  completeBuyerHalf,
  completeCancel,
  completeOffer,
  intentsBalance,
  intentsKeyRegistered,
  listingTransactions,
  offerProblems,
  offerToSign,
  purchaseFunding,
  purchaseTransactions,
  simulateSale,
  takeBackTransactions,
  type PurchaseFunding,
  type SaleTx,
  type VaultOffer,
} from "@bearervault/sdk/offers";
import { connectMainnetWithToast } from "@/components/mainnet/mainnet-wallet-button";
import { Button } from "@/components/ui/button";
import { Callout, FieldMessage, Input, Label, Panel, Skeleton } from "@/components/ui/primitives";
import { formatAmount, useIntentsHolding, useMainnetOffers, vaultOwner } from "@/lib/mainnet/hooks";
import { DURATIONS, PRICE_CAP_TEXT, parseUsdc, priceProblem, siteOfferProblems, walletError } from "@/lib/mainnet/sale";
import { sendWithMainnetWallet, signWithMainnetWallet, useMainnetWallet } from "@/lib/mainnet/wallet";
import { vaultNumber } from "@/lib/vault/format";

const DAY_MS = 86_400_000;
const usdc = (base: bigint | string) => `${formatAmount(base, 6)} USDC`;

/** Cross-contract steps land a few blocks after the transaction: read until it says yes, for up to a minute. */
async function waitFor(read: () => Promise<boolean>, tries = 30) {
  for (let i = 0; i < tries; i++) {
    try {
      if (await read()) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

/**
 * The running step, or the error that stopped it: one place for every flow's progress. A batch can
 * fail partway (the vault deposited, the publish rejected), so a failure re-reads the chain at once
 * and the panel offers what fits what landed.
 */
function useRun() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  const run = async (first: string, work: (step: (s: string) => void) => Promise<void>) => {
    setError(null);
    setBusy(first);
    try {
      await work(setBusy);
    } catch (e) {
      setError(walletError(e));
      void qc.invalidateQueries({ queryKey: ["mainnet"] });
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run };
}

function Status({ busy, error }: { busy: string | null; error: string | null }) {
  if (busy) {
    return (
      <p className="mt-3 flex items-center gap-2 text-[13.5px] text-fg-2" role="status">
        <Loader2 className="size-4 animate-spin" />
        {busy}
      </p>
    );
  }
  return error ? <FieldMessage tone="error">{error}</FieldMessage> : null;
}

const receiverName = (id: string) => (id === USDC_MAINNET ? "USDC's contract" : id);

/** A planned batch, in plain words, before the wallet asks for it. */
function Plan({ txs, intro, children }: { txs: SaleTx[]; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-control border border-line-strong bg-surface-2 p-4">
      <p className="text-[14px] leading-relaxed">{intro}</p>
      <ol className="mt-3 space-y-2.5">
        {txs.map((t, i) => (
          <li key={`${t.receiverId}-${i}`} className="flex gap-3 text-[14px] leading-snug">
            <span className="mt-0.5 font-mono text-[12px] text-fg-3">{i + 1}</span>
            <span className="min-w-0">
              {t.purpose}
              <span className="mt-0.5 block font-mono text-[11.5px] break-all text-fg-3">
                {receiverName(t.receiverId)}: {t.calls.map((c) => c.methodName).join(", ")}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

const transactionsWord = (n: number) => (n === 1 ? "1 transaction" : `${n} transactions`);

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["mainnet"] });
}

/* ---------- connecting ---------- */

function ConnectPrompt({ why }: { why: string }) {
  const { problem } = useMainnetWallet();
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <p className="text-[14.5px] leading-relaxed text-fg-2">{why}</p>
      <Button
        className="mt-3"
        variant="primary"
        size="sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void connectMainnetWithToast().finally(() => setBusy(false));
        }}
      >
        Connect a mainnet wallet
      </Button>
      {problem ? <FieldMessage tone="error">{problem}</FieldMessage> : null}
    </div>
  );
}

/* ---------- selling ---------- */

function SellForm({ tokenId, accountId, inIntents }: { tokenId: string; accountId: string; inIntents: boolean }) {
  const [price, setPrice] = useState("");
  const [days, setDays] = useState<number>(3);
  const [plan, setPlan] = useState<{ offer: VaultOffer; txs: SaleTx[] } | null>(null);
  const { busy, error, run } = useRun();
  const refresh = useRefresh();
  const amount = parseUsdc(price);
  const problem = price.trim() ? priceProblem(amount) : null;

  const sign = () =>
    run("Waiting for your wallet to sign the offer…", async (step) => {
      const t = offerToSign({
        seller: accountId,
        tokenId,
        price: amount!,
        deadline: new Date(Date.now() + days * DAY_MS),
      });
      const offer = completeOffer(t, await signWithMainnetWallet(t, accountId));
      const problems = offerProblems(offer);
      if (problems.length)
        throw new Error(`Your wallet's signature doesn't check out, so nothing was sent: ${problems.join(" ")}`);
      step("Reading what's left to do on mainnet…");
      setPlan({ offer, txs: await listingTransactions(offer) });
    });

  const approve = () =>
    run("Waiting for your wallet to approve…", async (step) => {
      const { offer, txs } = plan!;
      await sendWithMainnetWallet(txs, accountId);
      step("Waiting for mainnet to show the listing…");
      await waitFor(async () => (await vaultOwner(tokenId)) === INTENTS_CONTRACT);
      setPlan(null);
      setPrice("");
      await refresh();
      toast.success(`${vaultNumber(tokenId)} is listed for ${usdc(offer.price)}`);
    });

  if (plan) {
    return (
      <>
        <Plan
          txs={plan.txs}
          intro={
            <>
              Your wallet signed an offer: {vaultNumber(tokenId)} for <strong>{usdc(plan.offer.price)}</strong>, until{" "}
              {new Date(plan.offer.deadline).toUTCString().replace(" GMT", " UTC")}. To list it, your wallet now asks
              you to approve {transactionsWord(plan.txs.length)}:
            </>
          }
        >
          <Button variant="primary" size="sm" disabled={!!busy} onClick={approve}>
            Approve in your wallet
          </Button>
          <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => setPlan(null)}>
            Back
          </Button>
        </Plan>
        <Status busy={busy} error={error} />
      </>
    );
  }

  return (
    <div>
      <p className="text-[14.5px] leading-relaxed text-fg-2">
        {inIntents
          ? "It's in your NEAR Intents account, not listed. Set a price to list it, or take it back below."
          : "You hold this vault. List it for USDC: it moves into your NEAR Intents account, still sealed, and a buyer's payment and the vault swap in one settlement."}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <Label htmlFor="sell-price">Price, in USDC</Label>
          <Input
            id="sell-price"
            className="mt-1.5"
            inputMode="decimal"
            placeholder="2.5"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          {problem ? (
            <FieldMessage tone="error">{problem}</FieldMessage>
          ) : (
            <FieldMessage>
              At most {PRICE_CAP_TEXT} on this site while Bearer is unaudited. You receive exactly this; the buyer pays
              NEAR Intents&apos; fee on top.
            </FieldMessage>
          )}
        </div>
        <div>
          <Label htmlFor="sell-days">Open for</Label>
          <select
            id="sell-days"
            className="mt-1.5 h-11 w-full rounded-control border border-line-strong bg-surface-2 px-3 text-[15px] sm:w-32"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d === 1 ? "1 day" : `${d} days`}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Button
        className="mt-4"
        variant="primary"
        size="sm"
        disabled={!!busy || amount === null || !!priceProblem(amount)}
        onClick={sign}
      >
        Sign the offer
      </Button>
      <Status busy={busy} error={error} />
    </div>
  );
}

function TakeBack({ tokenId, accountId }: { tokenId: string; accountId: string }) {
  const { busy, error, run } = useRun();
  const refresh = useRefresh();
  const takeBack = () =>
    run("Waiting for your wallet to approve…", async (step) => {
      await sendWithMainnetWallet(takeBackTransactions({ accountId, tokenId }), accountId);
      step("Waiting for the vault to arrive…");
      await waitFor(async () => (await vaultOwner(tokenId)) === accountId);
      await refresh();
      toast.success(`${vaultNumber(tokenId)} is back in your account, sealed`);
    });
  return (
    <div className="mt-5 border-t border-line pt-4">
      <Button variant="secondary" size="sm" disabled={!!busy} onClick={takeBack}>
        Take it back to my account
      </Button>
      <Status busy={busy} error={error} />
    </div>
  );
}

function CancelOffer({ offer, accountId }: { offer: VaultOffer; accountId: string }) {
  const [plan, setPlan] = useState<SaleTx[] | null>(null);
  const { busy, error, run } = useRun();
  const refresh = useRefresh();

  const sign = () =>
    run("Waiting for your wallet to sign the cancel…", async () => {
      const t = cancelToSign(offer);
      setPlan(cancelTransactions(offer, completeCancel(t, await signWithMainnetWallet(t, accountId))));
    });
  const approve = () =>
    run("Waiting for your wallet to approve…", async (step) => {
      await sendWithMainnetWallet(plan!, accountId);
      step("Waiting for the vault to come back…");
      await waitFor(async () => (await vaultOwner(offer.tokenId)) === accountId);
      setPlan(null);
      await refresh();
      toast.success(`The offer is cancelled and ${vaultNumber(offer.tokenId)} is back in your account`);
    });

  return (
    <div>
      <p className="text-[14.5px] leading-relaxed">
        You&apos;re selling it for <strong>{usdc(offer.price)}</strong>, until{" "}
        {new Date(offer.deadline).toUTCString().replace(" GMT", " UTC")}.
      </p>
      {plan ? (
        <Plan
          txs={plan}
          intro={<>Your wallet signed the cancel. To finish, it asks you to approve {transactionsWord(plan.length)}:</>}
        >
          <Button variant="danger" size="sm" disabled={!!busy} onClick={approve}>
            Approve in your wallet
          </Button>
          <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => setPlan(null)}>
            Back
          </Button>
        </Plan>
      ) : (
        <>
          <p className="mt-1 text-[13.5px] text-fg-2">
            Cancelling spends the offer&apos;s nonce, so it can never settle, and brings the vault back to your account,
            still sealed.
          </p>
          <Button className="mt-3" variant="danger" size="sm" disabled={!!busy} onClick={sign}>
            Cancel the offer
          </Button>
        </>
      )}
      <Status busy={busy} error={error} />
    </div>
  );
}

/* ---------- buying ---------- */

type Ready = { half: SignedNep413Intent; deadline: string; buyerPays: bigint };

function BuyFlow({ offer, buyerPays, accountId }: { offer: VaultOffer; buyerPays: bigint | null; accountId: string }) {
  const [funding, setFunding] = useState<(Ready & { publicKey: string; plan: PurchaseFunding }) | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useRun();
  const refresh = useRefresh();

  const start = () =>
    run("Checking the offer again…", async (step) => {
      const check = await checkOffer(offer, { contents: false });
      if (!check.buyable) throw new Error(`It can't be bought now, and nothing was sent: ${check.problems.join(" ")}`);
      const site = siteOfferProblems(offer);
      if (site.length) throw new Error(site.join(" "));
      step("Waiting for your wallet to sign your half…");
      const t = buyerHalfToSign(offer, { buyer: accountId, feePips: check.feePips! });
      const signed = await signWithMainnetWallet(t, accountId);
      const half = completeBuyerHalf(t, signed);
      const deadline = JSON.parse(t.message).deadline as string;
      step("Reading your balances…");
      const plan = await purchaseFunding(offer, {
        buyer: accountId,
        publicKey: signed.publicKey,
        buyerPays: t.buyerPays,
      });
      if (!plan.enough) {
        throw new Error(
          `This buy takes ${usdc(t.buyerPays)}. You have ${usdc(plan.inIntents)} in NEAR Intents and ${usdc(plan.inWallet)} in your wallet: add ${usdc(plan.topUp - plan.inWallet)} on NEAR to your wallet, then try again. Nothing was sent.`,
        );
      }
      const r = { half, deadline, buyerPays: t.buyerPays };
      if (plan.transactions.length) setFunding({ ...r, publicKey: signed.publicKey, plan });
      else setReady(r);
    });

  const fund = () =>
    run("Waiting for your wallet to approve…", async (step) => {
      const f = funding!;
      await sendWithMainnetWallet(f.plan.transactions, accountId);
      step("Waiting for your payment to reach NEAR Intents…");
      const ok = await waitFor(
        async () =>
          (await intentsBalance({ accountId, tokenId: ftTokenId(offer.payToken) })) >= f.buyerPays &&
          (await intentsKeyRegistered({ accountId, publicKey: f.publicKey })),
      );
      if (!ok)
        throw new Error(
          "Your payment hasn't shown up in NEAR Intents yet. Reload in a minute: it stays in your Intents account until you buy or cash out.",
        );
      setFunding(null);
      setReady({ half: f.half, deadline: f.deadline, buyerPays: f.buyerPays });
    });

  const buy = () =>
    run("Asking NEAR Intents to run the sale first, without committing it…", async (step) => {
      const r = ready!;
      if (Date.now() > Date.parse(r.deadline) - 60_000) {
        setReady(null);
        throw new Error(
          "Your signed half has expired. Start again: nothing was sent, and your payment stays in NEAR Intents.",
        );
      }
      const sim = await simulateSale(offer, r.half);
      if (!sim.ok) throw new Error(`NEAR Intents wouldn't settle it, so nothing was sent: ${sim.error}`);
      step("Waiting for your wallet to approve…");
      await sendWithMainnetWallet(purchaseTransactions(offer, r.half, { buyer: accountId }), accountId);
      step("Waiting for the vault to arrive…");
      await waitFor(async () => (await vaultOwner(offer.tokenId)) === accountId);
      setReady(null);
      setDone(true);
      await refresh();
      toast.success(`${vaultNumber(offer.tokenId)} is yours, sealed`);
    });

  if (done) {
    return (
      <Callout tone="ok" icon={<CheckCircle2 />}>
        Bought. {vaultNumber(offer.tokenId)} is in your account, still sealed: you hold it, and opening it is up to you.
      </Callout>
    );
  }

  return (
    <div>
      <p className="text-[14.5px] leading-relaxed">
        <strong className="text-[18px]">{usdc(offer.price)}</strong> to {offer.seller}
        {buyerPays !== null ? (
          <span className="text-fg-2">; you pay {usdc(buyerPays)} with NEAR Intents&apos; fee.</span>
        ) : null}
      </p>
      {funding ? (
        <Plan
          txs={funding.plan.transactions}
          intro={
            <>
              Your wallet signed your half. Before the sale, your wallet asks you to approve{" "}
              {transactionsWord(funding.plan.transactions.length)}:
            </>
          }
        >
          <Button variant="primary" size="sm" disabled={!!busy} onClick={fund}>
            Approve in your wallet
          </Button>
        </Plan>
      ) : ready ? (
        <div className="mt-4 rounded-control border border-line-strong bg-surface-2 p-4 text-[14px] leading-relaxed">
          <p>
            Everything&apos;s in place. One transaction settles both halves together and brings{" "}
            {vaultNumber(offer.tokenId)} to your account: the seller gets {usdc(offer.price)}, you pay{" "}
            {usdc(ready.buyerPays)}. If either part fails, neither happens. Your signed half is valid until{" "}
            {new Date(ready.deadline).toUTCString().replace(" GMT", " UTC")}.
          </p>
          <Button className="mt-3" variant="primary" size="sm" disabled={!!busy} onClick={buy}>
            Buy: approve in your wallet
          </Button>
        </div>
      ) : (
        <Button className="mt-3" variant="primary" size="sm" disabled={!!busy} onClick={start}>
          Buy {vaultNumber(offer.tokenId)}
        </Button>
      )}
      <Status busy={busy} error={error} />
    </div>
  );
}

/* ---------- the vault page's panel ---------- */

/**
 * Sell, cancel, take back or buy, whichever fits this vault and the connected mainnet account. It
 * only offers what the chain says is possible; the batches re-read the chain before anything is sent.
 */
export function TradePanel({ check }: { check: SealCheck }) {
  const { ready, accountId } = useMainnetWallet();
  const offers = useMainnetOffers();
  const tokenId = check.vault;
  const holding = useIntentsHolding(accountId, tokenId);
  const inIntents = check.holder?.kind === "intents";
  const found = offers.data?.find((o) => o.offer.tokenId === tokenId);
  const sellable = check.sealed === true && check.signaturesRequested === 0 && check.contractLocked === true;

  let body: ReactNode;
  if (accountId && (offers.isError || holding.isError)) {
    body = (
      <FieldMessage tone="error">
        Couldn&apos;t read the offers or your NEAR Intents balance: {walletError(offers.error ?? holding.error)}
      </FieldMessage>
    );
  } else if (!sellable) {
    body = (
      <p className="text-[14.5px] text-fg-2">
        Only a sealed vault with 0 signatures on a locked contract can be sold, here or anywhere.
      </p>
    );
  } else if (!ready || (accountId && (!offers.data || !holding.data))) {
    body = <Skeleton className="h-24 w-full" />;
  } else if (!accountId) {
    body = (
      <ConnectPrompt
        why={
          inIntents && found
            ? "Connect a mainnet wallet to buy it: you sign your half, NEAR Intents checks both, and the vault and the payment swap in one settlement."
            : "Connect a mainnet wallet to sell this vault if you hold it, or to buy it when it's offered."
        }
      />
    );
  } else if (!inIntents) {
    body =
      check.holder?.account === accountId ? (
        <SellForm tokenId={tokenId} accountId={accountId} inIntents={false} />
      ) : (
        <p className="text-[14.5px] text-fg-2">
          {check.holder?.account ?? "Someone else"} holds this vault on the contract. Only its holder can list it.
        </p>
      );
  } else if (holding.data!.vault === 1n) {
    // It's in this account's Intents balance: its own published offer to cancel, or none yet.
    body =
      found && found.offer.seller === accountId ? (
        <CancelOffer offer={found.offer} accountId={accountId} />
      ) : (
        <>
          <SellForm tokenId={tokenId} accountId={accountId} inIntents />
          <TakeBack tokenId={tokenId} accountId={accountId} />
        </>
      );
  } else if (found) {
    const own =
      found.offer.seller === accountId
        ? ["It's your own offer, and you no longer hold the vault in NEAR Intents."]
        : [];
    const problems = [...own, ...siteOfferProblems(found.offer), ...found.check.problems];
    body = problems.length ? (
      <div className="text-[14px] leading-relaxed">
        <p>
          <strong>{usdc(found.offer.price)}</strong> from {found.offer.seller}: not buyable here.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-fg-2">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    ) : (
      <BuyFlow offer={found.offer} buyerPays={found.check.buyerPays} accountId={accountId} />
    );
  } else {
    body = (
      <p className="text-[14.5px] text-fg-2">
        It&apos;s in NEAR Intents with no published offer, and not in your Intents account.
      </p>
    );
  }

  return (
    <Panel className="p-5">
      {body}
      <p className="mt-4 flex items-start gap-2 border-t border-line pt-3 text-[12.5px] leading-snug text-fg-3">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" />
        Real money on NEAR mainnet. This site lists and buys offers of at most {PRICE_CAP_TEXT} while Bearer&apos;s
        contracts haven&apos;t had an independent audit. Your wallet shows every message and transaction before you
        approve it.
      </p>
    </Panel>
  );
}

/* ---------- the home page's balance ---------- */

/** The connected account's USDC in NEAR Intents (a sale's proceeds, or a buyer's top-up), and cashing it out. */
export function IntentsBalancePanel() {
  const { accountId } = useMainnetWallet();
  const q = useIntentsHolding(accountId);
  const { busy, error, run } = useRun();
  const refresh = useRefresh();
  if (!accountId) return null;

  const cashOut = () =>
    run("Reading your balance…", async (step) => {
      const out = await cashOutTransactions({ accountId });
      if (!out.transactions.length) throw new Error("There's no USDC in your NEAR Intents account.");
      step("Waiting for your wallet to approve…");
      await sendWithMainnetWallet(out.transactions, accountId);
      step("Waiting for the USDC to reach your wallet…");
      await waitFor(async () => (await intentsBalance({ accountId, tokenId: ftTokenId(USDC_MAINNET) })) === 0n);
      await refresh();
      toast.success(`${usdc(out.amount)} is in your wallet`);
    });

  return (
    <Panel className="p-5">
      <p className="font-mono text-[11px] tracking-[0.14em] text-fg-3 uppercase">{accountId} in NEAR Intents</p>
      <p className="mt-2 text-[22px] font-semibold tracking-[-0.02em]">
        {q.data ? usdc(q.data.usdc) : <Skeleton className="h-7 w-32" />}
      </p>
      <p className="mt-1 text-[13.5px] text-fg-2">
        What a sale paid you, or what you moved in to buy, waits here until you take it out.
      </p>
      {q.data && q.data.usdc > 0n ? (
        <Button className="mt-3" variant="secondary" size="sm" disabled={!!busy} onClick={cashOut}>
          Cash out to my wallet
        </Button>
      ) : null}
      <Status busy={busy} error={error} />
    </Panel>
  );
}
