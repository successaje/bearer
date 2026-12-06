"use client";

import type { MarketListing } from "@bearervault/sdk";
import { Loader2, ShoppingBag, Store, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HeroPanel } from "@/components/vault/hero-panel";
import { MARKET_CONTRACT } from "@/lib/config";
import { errorCopy } from "@/lib/vault/errors";
import { formatNear, nsToMs, relativeTime, shortAccount } from "@/lib/vault/format";
import { useDelistVault } from "@/lib/vault/hooks";
import { MarketLock } from "./market-bits";

/** On a listed vault's page: the price, who's selling, and Buy or Delist. */
export function ListingPanel({
  listing,
  viewer,
  now,
  onBuy,
  onConnect,
}: {
  listing: MarketListing;
  /** The connected account, or null. */
  viewer: string | null;
  now: number;
  onBuy: () => void;
  onConnect: () => void;
}) {
  const delist = useDelistVault();
  const isSeller = viewer === listing.seller;
  const settling = listing.state.kind !== "listed";

  return (
    <HeroPanel
      tone="escrow"
      icon={Store}
      label="For sale"
      status={<MarketLock badge />}
      about={
        <>
          <p>
            Held in escrow by the market contract (<span className="font-mono">{MARKET_CONTRACT}</span>), still sealed. A
            buyer gets the vault before the seller gets paid.
          </p>
          <MarketLock />
        </>
      }
    >
      <p className="tabular mt-3 text-[34px] font-semibold leading-none tracking-[-0.035em]">{formatNear(listing.price)}</p>
      <p className="mt-2 text-[13.5px] text-fg-3">
        Listed by{" "}
        <span className="font-mono text-fg-2" title={listing.seller}>
          {isSeller ? "you" : shortAccount(listing.seller)}
        </span>
        {now ? `, ${relativeTime(nsToMs(listing.listed_at_ns), now)}` : null}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        {settling ? (
          <span className="inline-flex items-center gap-2 text-[14px] text-fg-2" aria-live="polite">
            <Loader2 className="size-4 animate-spin" />
            {listing.state.kind === "selling" ? `Selling to ${listing.state.buyer}…` : "Going back to the seller…"}
          </span>
        ) : isSeller ? (
          <Button
            disabled={delist.isPending}
            onClick={() =>
              delist.mutate(
                { id: listing.token_id, signer: listing.seller },
                { onSuccess: () => toast.success("Delisted. The vault and your listing deposit are back with you."), onError: (e) => toast.error(errorCopy(e)) },
              )
            }
          >
            {delist.isPending ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
            {delist.isPending ? "Confirm in your wallet…" : "Delist and take it back"}
          </Button>
        ) : viewer ? (
          <Button variant="primary" onClick={onBuy}>
            <ShoppingBag className="size-4" />
            Buy for {formatNear(listing.price)}
          </Button>
        ) : (
          <Button variant="primary" onClick={onConnect}>
            Connect a wallet to buy
          </Button>
        )}
      </div>
    </HeroPanel>
  );
}
