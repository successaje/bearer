"use client";

import type { ChainObservation } from "@bearervault/sdk";
import { ChevronRight, LockKeyhole, Presentation, ReceiptText, ScrollText, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { ChainIcon } from "@/components/brand/chain-icon";
import { Skeleton } from "@/components/ui/primitives";
import { CHAIN_META, formatAmount, formatUsd, toUsd } from "@/lib/vault/format";

/**
 * Under the vault card on wide screens: what's inside it, coin by coin, beside the total the page
 * leads with; and the vault's own tools. On a phone the card sits above the title, so these stay
 * where they were (the tools under the panels, the coins in the Inside tab).
 */
export function InsideSummary({ observations, onOpen }: { observations: ChainObservation[] | undefined; onOpen: () => void }) {
  const rows = (observations ?? []).map((o) => ({ ...o, usd: toUsd(o.chain, o.confirmed) }));
  const pending = rows.filter((r) => r.pending !== "0");
  const empty = !!observations && pending.length === 0 && rows.every((r) => r.confirmed === "0");
  return (
    <div className="border-line bg-surface rounded-[14px] border">
      <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-1">
        <h2 className="text-fg-3 font-mono text-[11px] font-medium tracking-[0.16em] uppercase">Inside</h2>
        <button
          type="button"
          onClick={onOpen}
          className="text-fg-2 hover:text-fg inline-flex items-center gap-0.5 text-[12.5px] font-medium transition-colors"
        >
          Addresses
          <ChevronRight aria-hidden className="size-3.5" />
        </button>
      </div>
      {empty ? (
        <p className="text-fg-2 px-4 pt-1 pb-3.5 text-[13.5px]">
          Empty for now. Anyone can send coins to its addresses, sealed or not.
        </p>
      ) : observations ? (
        <ul className="divide-line divide-y px-4">
          {rows.map((r) => (
            <li key={r.chain} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
              <span className="inline-flex min-w-0 items-center gap-2">
                <ChainIcon chain={r.chain} className="size-[18px] shrink-0" />
                <span className="truncate">{CHAIN_META[r.chain].name}</span>
              </span>
              <span className="tabular shrink-0 text-right">
                {formatAmount(r.chain, r.confirmed)} <span className="text-fg-2">{CHAIN_META[r.chain].unit}</span>
                <span className="text-fg-3 ml-2 inline-block min-w-[3.5rem]">{formatUsd(r.usd)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col gap-2 px-4 py-2.5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      )}
      {pending.length ? (
        <p className="text-info px-4 pb-3 text-[12.5px]">
          Arriving: {pending.map((p) => `${formatAmount(p.chain, p.pending)} ${CHAIN_META[p.chain].unit}`).join(", ")}, not counted until confirmed.
        </p>
      ) : empty ? null : (
        <div className="h-1.5" />
      )}
    </div>
  );
}

type Tool = { href: string; label: string; icon: LucideIcon };

function tools(tokenId: string, { handover, holders }: { handover: boolean; holders: boolean }): Tool[] {
  return [
    ...(handover ? [{ href: `/v/${tokenId}/handover`, label: "Hand it over in person", icon: Presentation }] : []),
    { href: `/v/${tokenId}/certificate`, label: "Print a bearer certificate", icon: ScrollText },
    { href: `/v/${tokenId}/pay`, label: "Get paid into it", icon: ReceiptText },
    ...(holders ? [{ href: `/v/${tokenId}/holders`, label: "Holders only", icon: LockKeyhole }] : []),
  ];
}

/** The vault's own pages: a list under the card on wide screens, a row of links on a phone. */
export function VaultTools({
  tokenId,
  handover,
  holders,
  variant,
}: {
  tokenId: string;
  /** Hand it over in person: only while it's sealed and nobody's contract holds it. */
  handover: boolean;
  /** The holders-only page needs a real chain. */
  holders: boolean;
  variant: "list" | "row";
}) {
  const items = tools(tokenId, { handover, holders });
  if (variant === "row") {
    return (
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        {items.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="text-fg-2 hover:text-fg inline-flex items-center gap-1.5 text-[13.5px] font-medium transition-colors"
          >
            <t.icon className="size-4" />
            {t.label}
          </Link>
        ))}
      </div>
    );
  }
  return (
    <nav aria-label="This vault's pages" className="border-line bg-surface overflow-hidden rounded-[14px] border">
      <ul className="divide-line divide-y">
        {items.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              className="text-fg-2 hover:bg-raised/60 hover:text-fg group flex items-center gap-3 px-4 py-2.5 text-[13.5px] font-medium transition-colors"
            >
              <t.icon aria-hidden className="text-fg-3 group-hover:text-fg-2 size-4 transition-colors" />
              <span className="flex-1">{t.label}</span>
              <ChevronRight aria-hidden className="text-fg-3 size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
