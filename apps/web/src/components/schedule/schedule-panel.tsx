"use client";

import type { HandoverSchedule } from "@bearervault/sdk";
import { CalendarClock, Gift, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ReminderButton } from "@/components/ui/reminder-button";
import { EscrowLock } from "@/components/vault/escrow-lock";
import { Account, Facts, HeroPanel } from "@/components/vault/hero-panel";
import { SCHEDULE_CONTRACT, SITE_URL } from "@/lib/config";
import { vaultNumber } from "@/lib/vault/format";
import { errorCopy } from "@/lib/vault/errors";
import { useCancelHandover, useReleaseHandover, useScheduleFacts } from "@/lib/vault/hooks";
import { formatWhen, nsToMsNumber, untilText } from "./when";

/** On a scheduled vault's page: who it's for, when, and Hand over (anyone, once due) or Cancel. */
export function SchedulePanel({
  schedule,
  viewer,
  now,
  onConnect,
}: {
  schedule: HandoverSchedule;
  /** The connected account, or null. */
  viewer: string | null;
  now: number;
  onConnect: () => void;
}) {
  const release = useReleaseHandover();
  const cancel = useCancelHandover();
  const at = nsToMsNumber(schedule.release_at_ns);
  const due = now >= at;
  const settling = schedule.state.kind !== "waiting";
  const isGiver = viewer === schedule.giver;
  const isRecipient = viewer === schedule.recipient;
  const canCancel = isGiver && schedule.cancellable && !due;

  return (
    <HeroPanel
      tone="escrow"
      icon={CalendarClock}
      label="Scheduled handover"
      status={<ScheduleLock badge />}
      about={
        <>
          <p>
            Held by the schedule contract (<span className="font-mono">{SCHEDULE_CONTRACT}</span>), still sealed: nobody
            can withdraw until it&apos;s handed over, {isGiver ? "you" : schedule.giver} included. Only{" "}
            {isGiver ? "you" : schedule.giver} can cancel, and only if the schedule allows it, before the date.
          </p>
          <ScheduleLock />
        </>
      }
    >
      <p className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.025em] [overflow-wrap:anywhere]">
        {isRecipient ? "For you" : <>For <span className="font-mono text-[21px]">{schedule.recipient}</span></>}
      </p>
      <Facts
        items={[
          {
            term: due ? "Ready since" : "On or after",
            value: now && !due ? `${formatWhen(at)} · ${untilText(at, now)}` : formatWhen(at),
          },
          { term: "From", value: <Account id={schedule.giver} you={isGiver} /> },
          { term: "Cancellable", value: schedule.cancellable ? (due ? "Not any more" : "Until the date") : "No" },
        ]}
      />

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        {settling ? (
          <span className="inline-flex items-center gap-2 text-[14px] text-fg-2" aria-live="polite">
            <Loader2 className="size-4 animate-spin" />
            {schedule.state.kind === "releasing" ? `Handing over to ${schedule.recipient}…` : `Going back to ${schedule.giver}…`}
          </span>
        ) : due ? (
          viewer ? (
            <Button
              variant="primary"
              disabled={release.isPending}
              onClick={() =>
                release.mutate(
                  { id: schedule.token_id, signer: viewer },
                  { onSuccess: () => toast.success(`Handed over to ${schedule.recipient}.`), onError: (e) => toast.error(errorCopy(e)) },
                )
              }
            >
              {release.isPending ? <Loader2 className="size-4 animate-spin" /> : <Gift className="size-4" />}
              {release.isPending ? "Confirm in your wallet…" : `Hand it over to ${isRecipient ? "me" : schedule.recipient}`}
            </Button>
          ) : (
            <Button variant="primary" onClick={onConnect}>
              Connect a wallet to hand it over
            </Button>
          )
        ) : canCancel ? (
          <Button
            disabled={cancel.isPending}
            onClick={() =>
              cancel.mutate(
                { id: schedule.token_id, signer: schedule.giver },
                { onSuccess: () => toast.success("Cancelled. The vault and your deposit are back with you."), onError: (e) => toast.error(errorCopy(e)) },
              )
            }
          >
            {cancel.isPending ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
            {cancel.isPending ? "Confirm in your wallet…" : "Cancel and take it back"}
          </Button>
        ) : (
          <p className="text-[13px] text-fg-3">Anyone can hand it over once the date arrives.</p>
        )}
        {!due && !settling ? (
          <ReminderButton
            label="Add the date to my calendar"
            filename={`bearer-${vaultNumber(schedule.token_id).replace(/\W+/g, "").toLowerCase()}-hand-over.ics`}
            reminder={{
              uid: `schedule-${schedule.token_id}`,
              start: new Date(at),
              title: isRecipient ? `Your Bearer vault ${vaultNumber(schedule.token_id)} can be handed over` : `Bearer vault ${vaultNumber(schedule.token_id)} goes to ${schedule.recipient}`,
              description: `From now, anyone can hand the vault to ${schedule.recipient}, still sealed: open its page and press Hand it over.`,
              url: `${SITE_URL}/v/${schedule.token_id}`,
            }}
          />
        ) : null}
      </div>
    </HeroPanel>
  );
}

/** The schedule account's lock state, read from the chain. */
export function ScheduleLock({ compact = false, badge = false }: { compact?: boolean; badge?: boolean }) {
  const facts = useScheduleFacts();
  if (!SCHEDULE_CONTRACT) return null;
  return <EscrowLock name="Schedule" account={SCHEDULE_CONTRACT} holds="a scheduled vault" facts={facts.data} compact={compact} badge={badge} />;
}
