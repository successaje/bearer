"use client";

import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { IS_SIMULATED } from "@/lib/config";
import type { ContractFacts } from "@/lib/vault/contract-facts";

/**
 * An escrow contract's lock state (the market's or the schedule's), read from the chain. Until it
 * has no full-access keys, whoever holds one could act as the owner of every vault it holds, so
 * this says so plainly.
 */
export function EscrowLock({
  name,
  account,
  holds,
  facts,
  compact = false,
  badge = false,
}: {
  /** "Market" or "Schedule". */
  name: string;
  account: string;
  /** What the key holder could act as the owner of: "a listed vault". */
  holds: string;
  facts: ContractFacts | undefined;
  compact?: boolean;
  /** A small pill for a panel's header; the full sentence goes in its "How this works". */
  badge?: boolean;
}) {
  if (badge) return <LockBadge name={name} account={account} holds={holds} facts={facts} />;
  if (!facts) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-3">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Checking the {name.toLowerCase()} contract…
      </span>
    );
  }
  if (facts.locked) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-2">
        <Check className="size-3.5 text-ok" strokeWidth={3} aria-hidden />
        {name} contract locked{IS_SIMULATED ? " (simulated)" : ": no keys, nobody can change it"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-start gap-1.5 text-[13px] leading-snug text-fg-2">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden />
      <span>
        {name} contract not locked yet
        {compact
          ? "."
          : `: ${account} still has ${facts.fullAccessKeys} full-access key${facts.fullAccessKeys === 1 ? "" : "s"}, so whoever holds it could act as the owner of ${holds}. Locking deletes it for good.`}
      </span>
    </span>
  );
}

function LockBadge({ name, account, holds, facts }: { name: string; account: string; holds: string; facts: ContractFacts | undefined }) {
  if (!facts) {
    return (
      <span className="text-fg-3 inline-flex h-6 items-center gap-1.5 text-[12px]">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        <span className="sr-only">Checking the {name.toLowerCase()} contract</span>
      </span>
    );
  }
  if (facts.locked) {
    const why = `${name} contract (${account}) locked${IS_SIMULATED ? " (simulated)" : ": no keys, nobody can change it"}`;
    return (
      <span title={why} className="bg-ok/12 text-ok inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium">
        <Check className="size-3" strokeWidth={3} aria-hidden />
        Locked
        <span className="sr-only">: {why}</span>
      </span>
    );
  }
  const why = `${name} contract not locked yet: ${account} still has ${facts.fullAccessKeys} full-access key${facts.fullAccessKeys === 1 ? "" : "s"}, so whoever holds it could act as the owner of ${holds}`;
  return (
    <span title={why} className="bg-warn/15 text-warn inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium">
      <AlertTriangle className="size-3" aria-hidden />
      Not locked
      <span className="sr-only">: {why}</span>
    </span>
  );
}
