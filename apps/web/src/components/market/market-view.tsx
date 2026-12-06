"use client";

import type { MarketListing } from "@bearervault/sdk";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ChainStack } from "@/components/brand/chain-icon";
import { BearerCard } from "@/components/card/bearer-card";
import { EmptyState, ErrorState } from "@/components/layout/page-states";
import { buttonVariants } from "@/components/ui/button";
import { Eyebrow, SimulatedTag, Skeleton } from "@/components/ui/primitives";
import { IS_SIMULATED, MARKET_CONTRACT } from "@/lib/config";
import { formatNear, formatUsd, nsToMs, REFERENCE_PRICES, relativeTime } from "@/lib/vault/format";
import { keys, useListings, useNow, useObservation, useVault } from "@/lib/vault/hooks";
import { observedUsd } from "@/lib/vault/report";
import { cardSeed, contentsOf } from "@/lib/card/vault-art";
import { cn } from "@/lib/utils";
import type { ChainObservation } from "@bearervault/sdk";
import { MarketLock } from "./market-bits";

type Sort = "newest" | "cheapest" | "priciest" | "most-inside";
const SORTS: { id: Sort; label: string }[] = [
  { id: "newest", label: "Newest" },
  { id: "cheapest", label: "Lowest price" },
  { id: "priciest", label: "Highest price" },
  { id: "most-inside", label: "Most inside" },
];

/** Sealed vaults for sale, each held in escrow by the market contract (docs/features/market.md). */
export function MarketView() {
  const listings = useListings();
  const now = useNow(10_000);
  const [sort, setSort] = useState<Sort>("newest");
  const all = listings.data ?? [];
  // What each card has already read, from the shared cache: sorting asks no chain anything.
  const inside = useQueries({
    queries: all.map((l) => ({
      queryKey: [...keys.observe(l.token_id), "balances"] as const,
      queryFn: (): ChainObservation[] => [],
      enabled: false,
    })),
  });
  const usdOf = new Map(all.map((l, i) => [l.token_id, inside[i]?.data ? observedUsd(inside[i].data) : -1]));
  // A dozen listings: sorting each render costs nothing.
  const byPrice = (a: MarketListing, b: MarketListing) => (BigInt(a.price) < BigInt(b.price) ? -1 : BigInt(a.price) > BigInt(b.price) ? 1 : 0);
  const items = [...all].sort((a, b) =>
    sort === "cheapest"
      ? byPrice(a, b)
      : sort === "priciest"
        ? byPrice(b, a)
        : sort === "most-inside"
          ? (usdOf.get(b.token_id) ?? -1) - (usdOf.get(a.token_id) ?? -1)
          : BigInt(b.listed_at_ns) > BigInt(a.listed_at_ns)
            ? 1
            : -1,
  );

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-20 pt-14 md:px-8 md:pt-20">
      <div className="max-w-[760px]">
        <div className="flex items-center gap-2.5">
          <Eyebrow>Market</Eyebrow>
          {IS_SIMULATED ? <SimulatedTag /> : null}
        </div>
        <h1 className="text-balance mt-3 text-[clamp(38px,5.4vw,60px)] font-semibold leading-[1.02] tracking-[-0.045em]">
          Sealed vaults, <span className="text-fg-3">for sale.</span>
        </h1>
        <p className="text-pretty mt-5 text-[17px] leading-relaxed text-fg-2">
          Held in escrow, still sealed. Pay the price and the vault is yours before the seller is paid.
        </p>
        {MARKET_CONTRACT ? (
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-fg-3">
            <Link href="/market/how" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
              How the market works
              <ArrowRight className="size-3.5" />
            </Link>
            <MarketLock compact />
          </div>
        ) : null}
      </div>

      <section aria-label="Listings" className="mt-10">
        {!MARKET_CONTRACT ? (
          <EmptyState title="No market on this deployment">
            The market sells vaults of <span className="font-mono">bearer.testnet</span>. This site points at another contract.
          </EmptyState>
        ) : listings.isError ? (
          <ErrorState error={listings.error} onRetry={() => void listings.refetch()} />
        ) : listings.isPending ? (
          <Grid>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[380px] rounded-[20px]" />
            ))}
          </Grid>
        ) : items.length === 0 ? (
          <EmptyState
            title="Nothing for sale right now"
            action={
              <Link href="/vaults" className={buttonVariants({ variant: "primary", size: "lg" })}>
                List one of your vaults
              </Link>
            }
          >
            Open a sealed vault you hold and choose List for sale.
          </EmptyState>
        ) : (
          <>
            <div role="group" aria-label="Sort listings" className="mb-5 flex w-fit flex-wrap gap-1 rounded-[12px] border border-line bg-surface p-1">
              {SORTS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={sort === o.id}
                  onClick={() => setSort(o.id)}
                  className={cn("h-9 rounded-[8px] px-3.5 text-[13.5px] transition-colors", sort === o.id ? "bg-raised font-medium text-fg" : "text-fg-2 hover:text-fg")}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <Grid>
              {items.map((l) => (
                <ListingCard key={l.token_id} listing={l} now={now} />
              ))}
            </Grid>
          </>
        )}
      </section>

    </div>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

export function ListingCard({ listing, now }: { listing: MarketListing; now: number }) {
  const vault = useVault(listing.token_id).data;
  const obs = useObservation(vault, { list: true }).data;
  const name = vault?.name ?? `Vault ${listing.token_id}`;
  const held = (obs ?? []).filter((o) => o.confirmed !== "0" || o.pending !== "0");
  const settling = listing.state.kind !== "listed";

  return (
    <Link
      href={`/v/${listing.token_id}`}
      className="group block rounded-[20px] border border-line bg-surface p-3.5 transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lifted focus-visible:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      {vault ? (
        <BearerCard name={name} id={vault.token_id} finish={vault.finish} seal="monogram" chains={[]} shadow={false} seed={cardSeed(vault)} contents={contentsOf(obs)} escrow="market" />
      ) : (
        <Skeleton className="aspect-[1.586] w-full rounded-[14px]" />
      )}
      <div className="px-1.5 pb-1 pt-4">
        {/* The card carries the name and number; the tile adds only what the card can't show. */}
        <div className="flex items-baseline justify-between gap-3">
          {/* The sale price, in NEAR; what's inside is the line below, in USD at reference prices. */}
          <p className="tabular whitespace-nowrap text-[18px] font-semibold">
            <span className="mr-1.5 text-[12px] font-medium tracking-normal text-fg-3">Price</span>
            {formatNear(listing.price)}
          </p>
          {now ? <p className="whitespace-nowrap text-[12.5px] text-fg-3">listed {relativeTime(nsToMs(listing.listed_at_ns), now)}</p> : null}
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-fg-3" title={listing.seller}>
          {listing.seller}
        </p>
        <div className="mt-3.5 flex items-center justify-between gap-3">
          <span className="inline-flex h-6 items-center rounded-full border border-ok/30 bg-ok/10 px-2.5 text-[12px] font-medium text-ok">
            {settling ? "Sale settling" : `Sealed · ${vault?.signatures_requested ?? 0} signatures`}
          </span>
          {held.length ? <ChainStack chains={held.map((o) => o.chain)} ring="var(--surface)" iconClassName="size-[18px]" /> : null}
        </div>
        <p className="mt-2.5 text-[13px] leading-snug text-fg-3">
          {obs ? (
            held.length ? (
              <>
                <span title={`Fixed reference prices, not live quotes: ${REFERENCE_PRICES}.`}>
                  Inside ≈ {formatUsd(observedUsd(obs))} at reference prices
                </span>
                , confirmed coins only.
                {held.some((o) => o.pending !== "0") ? <span className="text-info"> A deposit is still pending.</span> : null}
              </>
            ) : (
              "Nothing at its addresses yet."
            )
          ) : (
            "Checking its addresses…"
          )}
        </p>
      </div>
    </Link>
  );
}
