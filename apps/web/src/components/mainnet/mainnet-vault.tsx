"use client";

import { AlertTriangle, ArrowLeft, ArrowUpRight, CheckCircle2, Lock, XCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { EmptyState, ErrorState } from "@/components/layout/page-states";
import { MainnetNotice } from "@/components/mainnet/mainnet-home";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { Eyebrow, Panel, Skeleton } from "@/components/ui/primitives";
import { MAINNET_CONTRACT, formatAmount, nearblocksAccount, useMainnetOffers, useMainnetVault } from "@/lib/mainnet/hooks";
import { vaultNumber } from "@/lib/vault/format";

const nsDate = (ns: string) => new Date(Number(BigInt(ns) / 1_000_000n)).toUTCString().replace(" GMT", " UTC");

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-fg-3">{label}</dt>
      <dd className="mt-1.5 min-w-0 break-words text-[15px]">{children}</dd>
    </div>
  );
}

function Verdict({ verdict, summary }: { verdict: "pass" | "caution" | "fail"; summary: string }) {
  const tone = verdict === "pass" ? "ok" : verdict === "caution" ? "warn" : "danger";
  const icon = verdict === "pass" ? <CheckCircle2 /> : verdict === "caution" ? <AlertTriangle /> : <XCircle />;
  return (
    <div>
      <Badge tone={tone} icon={icon}>
        {verdict === "pass" ? "Safe to accept" : verdict === "caution" ? "Look first" : "Don't accept"}
      </Badge>
      <p className="mt-3 text-[15px] leading-relaxed text-fg">{summary}</p>
    </div>
  );
}

function OfferForVault({ tokenId }: { tokenId: string }) {
  const q = useMainnetOffers();
  const found = q.data?.find((o) => o.offer.tokenId === tokenId);
  if (!q.data) return <Skeleton className="h-16 w-full" />;
  if (!found) return <p className="text-[14px] text-fg-2">It&apos;s in NEAR Intents, with no published offer.</p>;
  const { offer, check } = found;
  return (
    <div className="text-[14px] leading-relaxed">
      <p>
        <span className="text-[18px] font-semibold">{formatAmount(offer.price, 6)} USDC</span> from {offer.seller}
      </p>
      {check.buyable ? (
        <p className="mt-1 text-ok">Every check a buyer runs passes.</p>
      ) : (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-fg-2">
          {check.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MainnetVault() {
  const { id } = useParams<{ id: string }>();
  const q = useMainnetVault(id);
  const back = (
    <Link href="/mainnet" className="inline-flex items-center gap-1.5 text-[14px] text-fg-2 hover:text-fg">
      <ArrowLeft className="size-4" />
      Mainnet
    </Link>
  );

  if (q.isError) {
    return (
      <div className="mx-auto max-w-[1000px] px-5 pt-10 md:px-8">
        {back}
        <div className="mt-6">
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </div>
      </div>
    );
  }
  const c = q.data?.check;
  if (q.data && c?.exists === false) {
    return (
      <div className="mx-auto max-w-[1000px] px-5 pt-10 md:px-8">
        {back}
        <div className="mt-6">
          <EmptyState title="No such vault on mainnet">
            <p>{c.summary}</p>
          </EmptyState>
        </div>
      </div>
    );
  }

  const v = q.data?.view;
  const inIntents = c?.holder?.kind === "intents";
  const contents = c?.contents ?? [];

  return (
    <div className="mx-auto max-w-[1000px] px-5 pb-20 pt-10 md:px-8">
      {back}
      <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <div>
          {c ? (
            // The vault's own card, drawn from the chain on every request (its NEP-177 media).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/nft/mainnet/${c.vault}.svg`} alt={`Vault ${vaultNumber(c.vault)} on mainnet`} className="w-full rounded-[18px] border border-line" />
          ) : (
            <Skeleton className="aspect-[5/7] w-full rounded-[18px]" />
          )}
        </div>
        <div className="min-w-0">
          <Eyebrow>Mainnet · {MAINNET_CONTRACT}</Eyebrow>
          <h1 className="mt-2 text-[clamp(30px,4.4vw,44px)] font-semibold tracking-[-0.035em]">{vaultNumber(c?.vault ?? id)}</h1>
          <div className="mt-5">{c ? <Verdict verdict={c.verdict} summary={c.summary} /> : <Skeleton className="h-16 w-full" />}</div>
          {c && c.reasons.length > 1 ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-fg-2">
              {c.reasons.slice(1).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}

          {c ? (
            <dl className="mt-7 grid grid-cols-1 gap-5 rounded-panel border border-line bg-surface p-5 sm:grid-cols-2">
              <Fact label="State">
                {c.sealed ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="size-4 text-ok" />
                    Sealed
                  </span>
                ) : (
                  "Opened"
                )}
              </Fact>
              <Fact label="Signatures ever requested">{c.signaturesRequested}</Fact>
              <Fact label="Held by">
                {c.holder?.account}
                <span className="block text-[13px] text-fg-2">{c.holder?.label}</span>
              </Fact>
              <Fact label="Contract">
                {c.contractLocked ? "Locked: no access keys" : c.contractLocked === false ? "Has access keys" : "Couldn't read"}
              </Fact>
            </dl>
          ) : null}

          {c ? (
            <section className="mt-8">
              <h2 className="text-[17px] font-semibold">What&apos;s inside</h2>
              <ul className="mt-3 divide-y divide-line rounded-panel border border-line bg-surface">
                {contents.map((x) => (
                  <li key={x.chain} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5">
                    <span className="text-[15px] font-semibold">
                      {x.confirmed} {x.asset}
                    </span>
                    <span className="text-[13px] text-fg-2">on {x.network}</span>
                    {x.pending !== "0" ? <span className="text-[13px] text-warn">+{x.pending} pending</span> : null}
                    <span className="ml-auto flex min-w-0 items-center gap-1">
                      <a className="truncate font-mono text-[12.5px] text-accent hover:underline" href={x.explorerUrl} target="_blank" rel="noreferrer">
                        {x.address.length > 18 ? `${x.address.slice(0, 8)}…${x.address.slice(-6)}` : x.address}
                      </a>
                      <CopyButton value={x.address} label={`Copy the ${x.asset} address`} />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] text-fg-2">
                Bitcoin isn&apos;t shown: the locked build supports Bitcoin on testnet only. Never send Bitcoin to a vault on mainnet.
              </p>
            </section>
          ) : null}

          {inIntents && c ? (
            <section className="mt-8">
              <h2 className="text-[17px] font-semibold">In NEAR Intents</h2>
              <Panel className="mt-3 p-5">
                <OfferForVault tokenId={c.vault} />
              </Panel>
            </section>
          ) : null}

          {v ? (
            <section className="mt-8">
              <h2 className="text-[17px] font-semibold">Holders</h2>
              <ol className="mt-3 space-y-2 text-[14px]">
                {v.custody.map((h, i) => (
                  <li key={`${h.account_id}-${h.since_ns}`} className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-mono text-[12px] text-fg-3">{i + 1}</span>
                    <a className="text-fg hover:underline" href={nearblocksAccount(h.account_id)} target="_blank" rel="noreferrer">
                      {h.account_id}
                    </a>
                    <span className="text-[12.5px] text-fg-2">from {nsDate(h.since_ns)}</span>
                  </li>
                ))}
              </ol>
              {v.state.kind === "opened" ? (
                <p className="mt-3 text-[13px] text-fg-2">
                  Opened by {v.state.by} on {nsDate(v.state.at_ns)}. An opened vault can never change hands again.
                </p>
              ) : null}
            </section>
          ) : null}

          <p className="mt-8 text-[13px] text-fg-2">
            Read from NEAR mainnet, Base and Solana by your browser
            {c ? `, ${new Date(c.checkedAt).toUTCString().replace(" GMT", " UTC")}` : ""}.{" "}
            <a className="inline-flex items-center gap-0.5 text-accent hover:underline" href={nearblocksAccount(MAINNET_CONTRACT)} target="_blank" rel="noreferrer">
              The contract on NearBlocks
              <ArrowUpRight className="size-3.5" />
            </a>
          </p>
          <div className="mt-6">
            <MainnetNotice />
          </div>
        </div>
      </div>
    </div>
  );
}
