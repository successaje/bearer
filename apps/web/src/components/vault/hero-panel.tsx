"use client";

import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { shortAccount } from "@/lib/vault/format";

/**
 * A panel beside the vault card: a contract holding the vault (a sale, a loan, a schedule…) or
 * something attached to it (its name, its earnings), all in one shape. The header says what it is
 * and whether that contract is locked; the body leads with the facts and the one thing the viewer
 * can do; how it works sits behind a toggle, so the column beside the card stays short.
 */
export function HeroPanel({
  label,
  icon: Icon,
  tone = "plain",
  status,
  about,
  children,
}: {
  label: ReactNode;
  icon?: LucideIcon;
  /** "escrow" when a contract holds the vault: it's the vault's state, so it stands out. */
  tone?: "escrow" | "plain";
  /** Beside the label: the contract's lock badge. */
  status?: ReactNode;
  /** The mechanism and its guarantees, shown on request. */
  about?: ReactNode;
  children: ReactNode;
}) {
  const escrow = tone === "escrow";
  return (
    <section className={cn("rounded-panel border p-5", escrow ? "border-gold/35 bg-gold/[0.05]" : "border-line bg-surface")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h2
          className={cn(
            "inline-flex items-center gap-2 font-mono text-[11.5px] font-medium tracking-[0.16em] uppercase",
            escrow ? "text-accent" : "text-fg-3",
          )}
        >
          {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
          {label}
        </h2>
        {status}
      </div>
      {children}
      {about ? <About divider={escrow ? "border-gold/20" : "border-line"}>{about}</About> : null}
    </section>
  );
}

/** "How this works", closed until asked for. */
export function About({
  children,
  summary = "How this works",
  divider = "border-line",
  bare = false,
}: {
  children: ReactNode;
  summary?: string;
  divider?: string;
  /** No rule above it, for a toggle inside a section that already has one. */
  bare?: boolean;
}) {
  return (
    <details className={cn("group", bare ? "mt-2" : cn("mt-4 border-t pt-3", divider))}>
      <summary className="text-fg-3 hover:text-fg-2 inline-flex cursor-pointer list-none items-center gap-1 text-[12.5px] font-medium transition-colors select-none [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90" />
        {summary}
      </summary>
      <div className="text-fg-2 mt-2 flex flex-col gap-2 text-[13px] leading-relaxed">{children}</div>
    </details>
  );
}

/** The facts that matter, in a short grid: who, how much, when. */
export function Facts({ items }: { items: { term: string; value: ReactNode; tone?: "warn" }[] }) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
      {items.map((f) => (
        <div key={f.term} className="min-w-0">
          <dt className="text-fg-3 text-[12px]">{f.term}</dt>
          <dd className={cn("tabular mt-0.5 text-[14px] [overflow-wrap:anywhere]", f.tone === "warn" ? "text-warn" : "text-fg")}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** An account in a fact: "you", or the account on one line, cut short if it must be (in full on hover). */
export function Account({ id, you = false }: { id: string; you?: boolean }) {
  if (you) return <>you</>;
  return (
    <span className="block truncate font-mono text-[13px]" title={id}>
      {shortAccount(id)}
    </span>
  );
}
