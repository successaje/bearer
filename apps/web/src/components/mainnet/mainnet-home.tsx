"use client";

import { AlertTriangle, ArrowRight, ArrowUpRight, CheckCircle2, Lock, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { ErrorState } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout, Eyebrow, Input, Panel, Skeleton } from "@/components/ui/primitives";
import { IntentsBalancePanel } from "@/components/mainnet/mainnet-trade";
import { LOCKED_CODE_HASH, MAINNET_CONTRACT, formatAmount, nearblocksAccount, useMainnetContract, useMainnetOffers, useMainnetVaults } from "@/lib/mainnet/hooks";
import { FIRST_SALE, PRICE_CAP_TEXT, sellableBy, siteOfferProblems } from "@/lib/mainnet/sale";
import { useMainnetWallet } from "@/lib/mainnet/wallet";
import { vaultNumber } from "@/lib/vault/format";

const DESIGN = "https://github.com/successaje/bearer/blob/main/docs/INTENTS_SALE.md";

/** Says, on every mainnet page, what this area is and what it isn't. */
export function MainnetNotice() {
  return (
    <Callout tone="warn" icon={<AlertTriangle />}>
      <p>
        <strong className="font-semibold">Mainnet, real money.</strong> These pages read <code className="font-mono text-[12.5px]">{MAINNET_CONTRACT}</code>{" "}
        live from your browser. Selling and buying ask your own mainnet wallet to sign each step; this site holds no key. The contract is
        locked, so nobody can change it, but it hasn&apos;t had an independent audit, so this site lists and buys offers of at most{" "}
        {PRICE_CAP_TEXT}. On mainnet a vault holds ETH on Base and SOL; Bitcoin isn&apos;t supported yet, so never send Bitcoin to a
        vault&apos;s address.
      </p>
    </Callout>
  );
}

function Section({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{title}</h2>
      {sub ? <p className="mt-1.5 max-w-[72ch] text-[14.5px] leading-relaxed text-fg-2">{sub}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ContractPanel() {
  const q = useMainnetContract();
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const same = c?.codeHash === LOCKED_CODE_HASH;
  return (
    <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-3 [&>div]:bg-surface [&>div]:p-5">
      <div>
        <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-fg-3">Access keys</dt>
        <dd className="mt-2 flex items-center gap-2 text-[17px] font-semibold">
          {c ? (
            <>
              {c.accessKeys === 0 ? <Lock className="size-4 text-ok" /> : <AlertTriangle className="size-4 text-warn" />}
              {c.accessKeys === 0 ? "None: locked" : `${c.accessKeys}: not locked`}
            </>
          ) : (
            <Skeleton className="h-6 w-28" />
          )}
        </dd>
      </div>
      <div>
        <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-fg-3">Code</dt>
        <dd className="mt-2 text-[14px] leading-snug">
          {c ? (
            <>
              <span className="font-mono text-[13px]">{c.codeHash.slice(0, 8)}…{c.codeHash.slice(-4)}</span>
              <span className={same ? "mt-1 block text-[13px] text-ok" : "mt-1 block text-[13px] text-warn"}>
                {same ? "The same locked build as bearer.testnet" : "Not the build Bearer published"}
              </span>
            </>
          ) : (
            <Skeleton className="h-6 w-40" />
          )}
        </dd>
      </div>
      <div>
        <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-fg-3">Vaults</dt>
        <dd className="mt-2 text-[17px] font-semibold">{c ? c.vaults : <Skeleton className="h-6 w-10" />}</dd>
      </div>
    </dl>
  );
}

function VaultList() {
  const q = useMainnetVaults();
  const { accountId } = useMainnetWallet();
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-28 w-full rounded-panel" />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {q.data.map((c) => (
        <li key={c.vault}>
          <Link href={`/mainnet/v/${c.vault}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 hover:bg-raised">
            <span className="font-mono text-[14px] font-semibold">{vaultNumber(c.vault)}</span>
            {c.sealed ? (
              <Badge tone="ok" icon={<Lock />}>
                Sealed · {c.signaturesRequested} {c.signaturesRequested === 1 ? "signature" : "signatures"}
              </Badge>
            ) : (
              <Badge tone="neutral">
                Opened · {c.signaturesRequested} {c.signaturesRequested === 1 ? "signature" : "signatures"}
              </Badge>
            )}
            <span className="min-w-0 truncate text-[13.5px] text-fg-2">held by {c.holder?.account ?? "nobody"}</span>
            {accountId && c.holder?.account === accountId ? <Badge tone="neutral">Yours</Badge> : null}
            <ArrowRight className="ml-auto size-4 text-fg-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Nothing for sale: say so plainly, and what a holder, a buyer or an agent does next. */
function NoOffers() {
  const vaults = useMainnetVaults();
  const { accountId } = useMainnetWallet();
  const mine = sellableBy(vaults.data ?? [], accountId);
  return (
    <Panel className="p-5 md:p-6">
      <div className="flex items-start gap-3">
        <Store className="mt-0.5 size-5 shrink-0 text-fg-3" />
        <div className="min-w-0 text-[14.5px] leading-relaxed text-fg-2">
          <p className="text-[16px] font-semibold text-fg">No vault is for sale right now.</p>
          <p className="mt-1">
            When a holder lists one, it appears here with its checks, and a buyer pays in USDC from their own wallet. The vault and the
            payment settle in one transaction, or not at all.
          </p>
        </div>
      </div>

      {mine.length ? (
        <div className="mt-5 rounded-[12px] border border-accent/30 bg-bg p-4">
          <p className="text-[14.5px] font-semibold text-fg">
            {accountId} holds {mine.length === 1 ? "a sealed vault" : `${mine.length} sealed vaults`} you could list:
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {mine.map((v) => (
              <li key={v.vault}>
                <Button asChild size="sm" variant="primary">
                  <Link href={`/mainnet/v/${v.vault}`}>
                    Sell {vaultNumber(v.vault)}
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-fg-3">Up to {PRICE_CAP_TEXT} per offer while the contracts are unaudited.</p>
        </div>
      ) : null}

      <ol className="mt-5 grid gap-3 text-[13.5px] leading-relaxed text-fg-2 md:grid-cols-3">
        {[
          ["Hold a sealed vault", accountId ? `${accountId} holds none that's sealed with 0 signatures.` : "Connect your mainnet wallet to see the ones you hold."],
          ["Set a price", `Open the vault's page and sign an offer of up to ${PRICE_CAP_TEXT}. The vault moves into NEAR Intents, still sealed, and your offer is published for buyers.`],
          ["Get paid, or take it back", "A buyer's USDC and your vault swap in one settlement, and you cash out when you like. Cancel any time before then, and the vault comes back to you, still sealed."],
        ].map(([title, text], i) => (
          <li key={title} className="rounded-[12px] border border-line bg-bg p-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">0{i + 1}</p>
            <p className="mt-1 font-semibold text-fg">{title}</p>
            <p className="mt-1">{text}</p>
          </li>
        ))}
      </ol>

      <p className="mt-5 text-[13.5px] leading-relaxed text-fg-3">
        It works: vault {vaultNumber(FIRST_SALE.vault)} sold sealed for {FIRST_SALE.price},{" "}
        <a className="text-accent hover:underline" href={FIRST_SALE.tx} target="_blank" rel="noreferrer">
          in one settlement
          <ArrowUpRight className="ml-0.5 inline size-3.5" />
        </a>
        . Agents see this list too, through{" "}
        <Link className="text-accent hover:underline" href="/agents">
          Bearer&apos;s MCP server
        </Link>
        .{" "}
        <a className="text-accent hover:underline" href={DESIGN} target="_blank" rel="noreferrer">
          How a sale works
        </a>
        .
      </p>
    </Panel>
  );
}

function Offers() {
  const q = useMainnetOffers();
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-24 w-full rounded-panel" />;
  if (!q.data.length) return <NoOffers />;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {q.data.map(({ offer, check }) => {
        const problems = [...siteOfferProblems(offer), ...check.problems];
        return (
          <li key={`${offer.seller}/${offer.tokenId}`}>
            <Panel className="p-5">
              <div className="flex items-center justify-between gap-3">
                <Link className="font-mono text-[14px] font-semibold hover:underline" href={`/mainnet/v/${offer.tokenId}`}>
                  {vaultNumber(offer.tokenId)}
                </Link>
                {!problems.length ? (
                  <Badge tone="ok" icon={<CheckCircle2 />}>
                    Checks pass
                  </Badge>
                ) : (
                  <Badge tone="warn" icon={<AlertTriangle />}>
                    Not buyable
                  </Badge>
                )}
              </div>
              <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em]">{formatAmount(offer.price, 6)} USDC</p>
              <p className="mt-1 text-[13px] text-fg-2">
                from {offer.seller}, until {new Date(offer.deadline).toUTCString().replace(" GMT", " UTC")}
              </p>
              {problems.length ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-fg-2">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : (
                <Button asChild className="mt-4" variant="primary" size="sm">
                  <Link href={`/mainnet/v/${offer.tokenId}`}>
                    Buy
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              )}
            </Panel>
          </li>
        );
      })}
    </ul>
  );
}

/** Shown once a mainnet wallet is connected: its USDC waiting in NEAR Intents. */
function YourBalance() {
  const { accountId } = useMainnetWallet();
  if (!accountId) return null;
  return (
    <Section title="Your NEAR Intents balance">
      <IntentsBalancePanel />
    </Section>
  );
}

function Lookup() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = value.trim().replace(/^no\.?\s*/i, "");
    if (/^\d{1,12}$/.test(n)) router.push(`/mainnet/v/${String(Number(n))}`);
  };
  return (
    <form onSubmit={submit} className="flex max-w-[420px] gap-2">
      <Input aria-label="Vault number" inputMode="numeric" placeholder="Vault number, such as 2" value={value} onChange={(e) => setValue(e.target.value)} />
      <Button type="submit" variant="primary">
        Check
      </Button>
    </form>
  );
}

export function MainnetHome() {
  return (
    <div className="mx-auto max-w-[1000px] px-5 pb-20 pt-14 md:px-8 md:pt-20">
      <Eyebrow>Mainnet</Eyebrow>
      <h1 className="text-balance mt-3 text-[clamp(34px,5vw,56px)] font-semibold leading-[1.02] tracking-[-0.04em]">Bearer on NEAR mainnet</h1>
      <p className="text-pretty mt-4 max-w-[68ch] text-[16.5px] leading-relaxed text-fg-2">
        The same locked contract that runs on testnet runs on mainnet as{" "}
        <a className="text-accent hover:underline" href={nearblocksAccount(MAINNET_CONTRACT)} target="_blank" rel="noreferrer">
          {MAINNET_CONTRACT}
          <ArrowUpRight className="ml-0.5 inline size-3.5" />
        </a>
        . Everything below is read live from mainnet, and selling or buying a vault asks your own mainnet wallet. The rest of the site stays
        on testnet.
      </p>
      <div className="mt-6">
        <MainnetNotice />
      </div>

      <Section title="The contract" sub="Read from NEAR mainnet just now: whether anyone holds a key to it, and whether its code is the build Bearer published.">
        <ContractPanel />
      </Section>

      <Section title="Vaults" sub="Every vault on the mainnet contract, with its seal. Open one for its contents and history.">
        <VaultList />
      </Section>

      <Section
        title="For sale through NEAR Intents"
        sub="Offers published for vaults in NEAR Intents, each checked here the way a buyer's browser would before paying: the signature, the price it signs, the vault in the seller's Intents balance, and its seal. The vault and the payment swap in one settlement, or not at all."
      >
        <Offers />
      </Section>

      <YourBalance />

      <Section title="Check a mainnet vault">
        <Lookup />
      </Section>
    </div>
  );
}
