"use client";

import { targetProblem, type ChainObservation, type ResealLeg, type VaultView, type Withdrawal } from "@bearervault/sdk";
import { Loader2, PackagePlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ChainIcon } from "@/components/brand/chain-icon";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/primitives";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { CREATE_DEPOSIT_NEAR, WITHDRAW_DEPOSIT_NEAR } from "@/lib/config";
import { cn } from "@/lib/utils";
import { errorCopy } from "@/lib/vault/errors";
import { CHAIN_META, formatAmount, vaultNumber } from "@/lib/vault/format";
import { useCreateVault, useReseal, useResealPlan, useVaults } from "@/lib/vault/hooks";
import { resealName } from "@/lib/vault/reseal";
import { ReviewBlock } from "./transfer-sheet";
import { WithdrawalTracker } from "./withdrawal-tracker";

/** How many withdrawals the legs that move request: Bitcoin asks once per coin it spends. */
const signaturesFor = (legs: ResealLeg[]) =>
  legs.filter((l) => l.status === "moves").reduce((n, l) => n + (l.chain === "btc" && l.plan && "inputs" in l.plan ? l.plan.inputs.length : 1), 0);

/**
 * "Reseal into a new vault": everything still in an opened vault moves to a clean sealed vault the
 * holder holds, made now or chosen from theirs, in one NEAR transaction. The opened vault stays
 * opened. Two wallet approvals for a new vault (make it, then move the coins), one for an existing.
 */
export function ResealSheet({
  open,
  onOpenChange,
  vault,
  observations,
  signer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault: VaultView;
  observations: ChainObservation[];
  signer: string;
}) {
  const from = vaultNumber(vault.token_id);
  const { data: held } = useVaults(signer);
  const clean = (held ?? []).filter((v) => targetProblem(v, signer, vault.token_id) === null);
  // A vault made for this reseal earlier, whose coins never moved: pick up where it stopped.
  const madeForThis = clean.find((v) => v.name === resealName(vault.token_id));
  const [choice, setChoice] = useState<"new" | "held">("new");
  const [picked, setPicked] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [legsSent, setLegsSent] = useState<Withdrawal[] | null>(null);
  const create = useCreateVault();
  const reseal = useReseal();
  const plan = useResealPlan(vault.token_id, legsSent ? null : target, signer);

  const withCoins = observations.filter((o) => BigInt(o.confirmed) > 0n);
  const to = target ? vaultNumber(target) : "the new vault";

  function close(o: boolean) {
    onOpenChange(o);
    if (!o) {
      setTarget(null);
      setLegsSent(null);
      setPicked(null);
    }
  }

  function start() {
    if (choice === "held") {
      if (picked) setTarget(picked);
      return;
    }
    if (madeForThis) return setTarget(madeForThis.token_id);
    create.mutate(
      { name: resealName(vault.token_id), finish: vault.finish, signer },
      { onSuccess: (v) => setTarget(v.token_id), onError: (e) => toast.error(errorCopy(e)) },
    );
  }

  const legs = plan.data?.legs ?? [];
  const moving = legs.filter((l) => l.status === "moves");
  const staying = legs.filter((l) => l.status === "too_small" && l.note);
  const signatures = signaturesFor(legs);

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent
        title={legsSent ? `Moving into ${to}` : "Reseal into a new vault"}
        description={
          legsSent
            ? undefined
            : `Everything still in ${from} moves into a sealed vault you can hand on. ${from} stays opened: an opened vault never becomes sealed again.`
        }
      >
        {legsSent ? (
          <div className="flex flex-col gap-5">
            {legsSent.map((w) => (
              <WithdrawalTracker key={w.index} tokenId={vault.token_id} withdrawal={w} />
            ))}
            <p className="text-[13.5px] leading-relaxed text-fg-2">
              When every chain says confirmed: {from} stays opened and empty. {to} is sealed, 0 signatures. You can close this; it&apos;s all
              on the chain, and {from}&apos;s page shows where each part stands.
            </p>
            <Link href={`/v/${target}`} className="text-[14px] font-medium text-accent hover:underline">
              Open {to} →
            </Link>
            <Button variant="primary" size="lg" onClick={() => close(false)}>
              Done
            </Button>
          </div>
        ) : !target ? (
          <div className="flex flex-col gap-5">
            <ReviewBlock title={`Still in ${from}`} tone="neutral">
              {withCoins.length ? (
                withCoins.map((o) => (
                  <li key={o.chain}>
                    {formatAmount(o.chain, o.confirmed)} {CHAIN_META[o.chain].unit} on {CHAIN_META[o.chain].name}
                  </li>
                ))
              ) : (
                <li>Nothing confirmed at its addresses.</li>
              )}
            </ReviewBlock>

            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-2 text-[13.5px] font-medium">Into</legend>
              <Option checked={choice === "new"} onSelect={() => setChoice("new")} title={madeForThis ? `${vaultNumber(madeForThis.token_id)}, made for this` : "A new vault"}>
                {madeForThis
                  ? `Made earlier for this reseal and still clean: sealed, 0 signatures. Nothing has moved into it yet.`
                  : `Made now, named "${resealName(vault.token_id)}", in the same finish. ${CREATE_DEPOSIT_NEAR} NEAR, and one wallet approval.`}
              </Option>
              <Option checked={choice === "held"} onSelect={() => setChoice("held")} title="A vault you already hold" disabled={!clean.length}>
                {clean.length ? "It must be sealed, never signed for, with its addresses derived." : "None of your vaults is a clean seal right now."}
              </Option>
              {choice === "held" && clean.length ? (
                <select
                  aria-label="Your sealed vault"
                  value={picked ?? ""}
                  onChange={(e) => setPicked(e.target.value || null)}
                  className="h-11 rounded-control border border-line-strong bg-bg px-3 text-[14px]"
                >
                  <option value="">Choose one of your sealed vaults</option>
                  {clean.map((v) => (
                    <option key={v.token_id} value={v.token_id}>
                      {vaultNumber(v.token_id)}
                      {v.name ? ` · ${v.name}` : ""}
                    </option>
                  ))}
                </select>
              ) : null}
            </fieldset>

            <Button variant="primary" size="lg" onClick={start} disabled={create.isPending || !withCoins.length || (choice === "held" && !picked)}>
              {create.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Making the new vault…
                </>
              ) : choice === "new" && !madeForThis ? (
                <>
                  <PackagePlus className="size-4" />
                  Make the new vault
                </>
              ) : (
                "Review what moves"
              )}
            </Button>
          </div>
        ) : plan.isLoading ? (
          <p className="inline-flex items-center gap-2 text-[14px] text-fg-2">
            <Loader2 className="size-4 animate-spin" />
            Reading each chain: balances, fees, minimums…
          </p>
        ) : plan.isError ? (
          <div className="flex flex-col gap-4">
            <Callout tone="danger">{errorCopy(plan.error)}</Callout>
            <Button onClick={() => setTarget(null)}>Back</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <ul className="divide-y divide-line rounded-[14px] border border-line">
              {legs.map((l) => (
                <li key={l.chain} className="flex items-start gap-3 px-4 py-3.5">
                  <ChainIcon chain={l.chain} className="mt-0.5 size-6" />
                  <div className="min-w-0 flex-1 text-[13.5px] leading-relaxed">
                    <p className={cn("font-medium", l.status !== "moves" && "text-fg-3")}>
                      {l.status === "moves"
                        ? `${formatAmount(l.chain, l.amount)} ${CHAIN_META[l.chain].unit} moves`
                        : l.status === "empty"
                          ? `Nothing on ${CHAIN_META[l.chain].name}`
                          : `${formatAmount(l.chain, l.balance)} ${CHAIN_META[l.chain].unit} stays`}
                    </p>
                    {l.status === "moves" ? (
                      <p className="text-fg-3">
                        to {to}&apos;s own {CHAIN_META[l.chain].name} address · network fee up to {formatAmount(l.chain, l.fee)} {CHAIN_META[l.chain].unit}
                      </p>
                    ) : null}
                    {l.note ? <p className="text-fg-3">{l.note}</p> : null}
                  </div>
                </li>
              ))}
            </ul>

            <ReviewBlock title="What changes" tone="gold">
              <li>
                {to} gets the coins, and stays sealed with 0 signatures: anyone you hand it to can check it, like any other vault.
              </li>
              <li>
                {from} stays opened, now with less inside. Its record gains {signatures} signature{signatures === 1 ? "" : "s"}, one per withdrawal:{" "}
                {vault.signatures_requested} now, {vault.signatures_requested + signatures} after. Opened vaults keep their history; sealed ones have none.
              </li>
            </ReviewBlock>
            <ReviewBlock title="What it doesn't do" tone="neutral">
              <li>It doesn&apos;t seal {from} again. Nothing can.</li>
              <li>
                It doesn&apos;t hide anything on-chain: anyone can follow the coins from {from}&apos;s addresses to {to}&apos;s. The new seal proves no
                withdrawal was ever signed for {to}, not that the coins have no past.
              </li>
              {staying.length ? <li>Some coins can&apos;t move yet; they stay in {from}, as listed above.</li> : null}
            </ReviewBlock>

            <p className="text-[13px] text-fg-3">
              One NEAR transaction, one wallet approval: {(Number(WITHDRAW_DEPOSIT_NEAR) * signatures).toFixed(2)} NEAR for the withdrawal records and NEAR&apos;s
              MPC fee, plus gas. Fees are read again every 30 seconds.
            </p>

            <Button
              variant="primary"
              size="lg"
              disabled={!moving.length || reseal.isPending}
              onClick={() =>
                reseal.mutate(
                  { id: vault.token_id, legs, signer },
                  { onSuccess: setLegsSent, onError: (e) => toast.error(errorCopy(e)) },
                )
              }
            >
              {reseal.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Confirm in your wallet…
                </>
              ) : moving.length ? (
                `Reseal into ${to}`
              ) : (
                "Nothing can move yet"
              )}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Option({ checked, onSelect, title, children, disabled }: { checked: boolean; onSelect: () => void; title: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-[14px] border px-4 py-3.5",
        checked ? "border-gold/50 bg-gold/[0.06]" : "border-line bg-bg",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input type="radio" className="mt-1 accent-[var(--accent-text)]" checked={checked} onChange={onSelect} disabled={disabled} />
      <span className="text-[13.5px] leading-relaxed">
        <span className="block font-medium">{title}</span>
        <span className="text-fg-3">{children}</span>
      </span>
    </label>
  );
}
