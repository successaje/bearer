"use client";

import type { VaultView } from "@bearervault/sdk";
import { PackageCheck } from "lucide-react";
import Link from "next/link";
import { vaultNumber } from "@/lib/vault/format";
import { useNow, useVaults, useWithdrawals } from "@/lib/vault/hooks";
import { findReseal } from "@/lib/vault/reseal";
import { WithdrawalsList } from "./withdrawals-list";

/**
 * On an opened vault's page, for its holder: where a reseal's coins went and where each part stands,
 * read from the chain, so closing the tab mid-way loses nothing. Each leg is a withdrawal on this
 * vault, shown with its chain's status and, if it's signed but unsent, a Broadcast button.
 */
export function ResealStatus({ vault, holder }: { vault: VaultView; holder: string }) {
  const { data: withdrawals } = useWithdrawals(vault.token_id);
  const { data: held } = useVaults(holder);
  const now = useNow(1000);
  const found = withdrawals && held ? findReseal(vault, withdrawals, held) : null;
  if (!found) return null;
  const { target, legs } = found;
  const from = vaultNumber(vault.token_id);
  const to = vaultNumber(target.token_id);
  const clean = target.state.kind === "sealed" && target.signatures_requested === 0;
  return (
    <section className="rounded-panel border border-gold/35 bg-gold/[0.05]">
      <div className="flex items-start gap-3 px-5 pt-4">
        <PackageCheck className="mt-0.5 size-5 shrink-0 text-accent" />
        <div className="text-[13.5px] leading-relaxed">
          <p className="text-[14.5px] font-medium">
            Resealed into{" "}
            <Link href={`/v/${target.token_id}`} className="text-accent hover:underline">
              {to}
            </Link>
          </p>
          <p className="text-fg-2">
            {from} stays opened. {to} is {clean ? "sealed, 0 signatures" : target.state.kind === "sealed" ? `sealed, ${target.signatures_requested} signatures` : "opened now"}.
            Each part below is a withdrawal on {from}; its status comes from its own chain.
          </p>
        </div>
      </div>
      <div className="mt-3 [&>ol]:rounded-none [&>ol]:border-x-0 [&>ol]:border-b-0">
        <WithdrawalsList tokenId={vault.token_id} withdrawals={legs} now={now} />
      </div>
    </section>
  );
}
