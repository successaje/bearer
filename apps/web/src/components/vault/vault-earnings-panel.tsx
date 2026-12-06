"use client";

import type { VaultStream, VaultView } from "@bearervault/sdk";
import { EARN_RULES, earn } from "@bearervault/sdk";
import { HandCoins, Loader2, Pause, Plus, Sprout } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { formatWhen, nsToMsNumber, untilText } from "@/components/schedule/when";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldMessage, Input, Label, SimulatedTag } from "@/components/ui/primitives";
import { EscrowLock } from "@/components/vault/escrow-lock";
import { HeroPanel } from "@/components/vault/hero-panel";
import {
  EARN_CONTRACT,
  IS_SIMULATED,
  LEND_CONTRACT,
  MARKET_CONTRACT,
  SCHEDULE_CONTRACT,
  STANDING_CONTRACT,
  SWITCH_CONTRACT,
} from "@/lib/config";
import { cn } from "@/lib/utils";
import { earnErrorCopy } from "@/lib/vault/errors";
import { formatNear, parseNear, shortAccount, vaultNumber } from "@/lib/vault/format";
import { useClaimEarnings, useEarnFacts, useFundStream, useNow, useStopStream, useStreams } from "@/lib/vault/hooks";

const YOCTO = 10n ** 24n;
const HOUR = 3600;
const TERMS = [
  { secs: HOUR, label: "1 hour" },
  { secs: 24 * HOUR, label: "1 day" },
  { secs: 30 * 24 * HOUR, label: "30 days" },
  { secs: 365 * 24 * HOUR, label: "1 year" },
] as const;
/** Below this (0.00001 NEAR) there's nothing worth a claim's gas. */
const DUST = 10n ** 19n;
/** Streams shown before "Show all". */
const SHOWN = 3;

/** yoctoNEAR with exactly `digits` decimals, so a figure that ticks keeps its width. */
function fixedNear(yocto: bigint, digits: number) {
  const frac = (yocto % YOCTO).toString().padStart(24, "0").slice(0, digits);
  return `${(yocto / YOCTO).toLocaleString("en-US")}.${frac} NEAR`;
}

/** yoctoNEAR a second, while the stream runs. */
function ratePerSec(s: VaultStream) {
  const span = BigInt(s.end_ns) - BigInt(s.start_ns);
  return span > 0n ? (BigInt(s.total) * 1_000_000_000n) / span : 0n;
}

/** Enough decimals that the last one moves about once a second at `perSec` yoctoNEAR a second. */
function tickDigits(perSec: bigint) {
  let digits = 0;
  for (let unit = YOCTO; unit > perSec && digits < 10; unit /= 10n) digits++;
  return Math.max(5, digits);
}

/**
 * What the stream has accrued at `now`, worked out in the browser the way the contract does, so it
 * grows between reads. Never less than the chain last said, in case this clock runs a little slow.
 */
function liveOf(s: VaultStream, now: number) {
  const read = BigInt(s.accrued);
  const local = now ? earn.accrued(s, now) : read;
  const accrued = local > read ? local : read;
  const claimed = BigInt(s.claimed);
  return {
    accrued,
    claimable: accrued > claimed ? accrued - claimed : 0n,
    finished: earn.finished(s, now || Date.now()),
  };
}

const ESCROWS = [MARKET_CONTRACT, SCHEDULE_CONTRACT, LEND_CONTRACT, SWITCH_CONTRACT, STANDING_CONTRACT].filter(Boolean);

/**
 * NEAR anyone streams to a vault (contracts/earn). It accrues second by second, and whoever holds
 * the vault when they claim takes everything accrued and not yet claimed, sealed or not (E1). A
 * former holder can't. What passes on with the vault is the stream still to come plus anything
 * unclaimed (E8).
 */
export function VaultEarningsPanel({
  vault,
  viewer,
  onConnect,
}: {
  vault: VaultView;
  viewer: string | null;
  onConnect?: () => void;
}) {
  const streams = useStreams(vault.token_id);
  const facts = useEarnFacts();
  const claim = useClaimEarnings();
  const now = useNow(1000);
  const [funding, setFunding] = useState(false);
  const [all, setAll] = useState(false);
  if (!EARN_CONTRACT || streams.isPending) return null;
  const list = streams.data ?? [];

  const isHolder = !!viewer && viewer === vault.owner_id;
  const escrowed = ESCROWS.includes(vault.owner_id);
  const live = list.map((s) => ({ s, ...liveOf(s, now) }));
  const claimable = live.reduce((n, x) => n + x.claimable, 0n);
  const toCome = live.reduce((n, x) => n + (x.finished ? 0n : BigInt(x.s.total) - x.accrued), 0n);
  const running = live.filter((x) => !x.finished);
  const digits = running.length ? Math.max(...running.map((x) => tickDigits(ratePerSec(x.s)))) : 5;
  const shown = all ? live : live.slice(0, SHOWN);
  const holder = isHolder ? "you" : shortAccount(vault.owner_id);

  const account = EARN_CONTRACT;
  const lock = (badge: boolean) => (
    <EscrowLock name="Earnings" account={account} holds="earnings for a vault" facts={facts.data} compact badge={badge} />
  );
  const fundButton = viewer ? (
    <Button size="sm" aria-expanded={funding} onClick={() => setFunding((f) => !f)}>
      <Plus className="size-3.5" />
      Stream NEAR to this vault
    </Button>
  ) : onConnect ? (
    <Button size="sm" onClick={onConnect}>
      <Plus className="size-3.5" />
      Connect to stream NEAR to it
    </Button>
  ) : null;

  return (
    <HeroPanel
      icon={Sprout}
      label="Earnings"
      status={
        <span className="inline-flex items-center gap-2">
          {IS_SIMULATED ? <SimulatedTag /> : null}
          {lock(true)}
        </span>
      }
      about={
        <>
          <p>
            Anyone can stream NEAR to this vault. It accrues every second to whoever holds the vault, who can claim it
            any time, sealed or not
            {IS_SIMULATED ? "." : <>, through <span className="font-mono">{EARN_CONTRACT}</span>.</>}
          </p>
          <p>
            What passes with the vault is the stream still to come plus anything unclaimed. While an escrow contract (the
            market, a loan, a schedule…) holds the vault, nobody can claim; earnings wait for its next holder.
          </p>
          {lock(false)}
        </>
      }
    >
      {list.length ? (
        <>
          <p className="tabular mt-3 text-[22px] leading-tight font-semibold tracking-[-0.02em]">
            {fixedNear(claimable, digits)}
          </p>
          <p className="tabular text-fg-2 mt-1 text-[13.5px]">
            {escrowed ? (
              "Unclaimed"
            ) : (
              <>
                Unclaimed, for <span className={cn("text-fg", !isHolder && "font-mono")}>{holder}</span> to claim
              </>
            )}
            {toCome > 0n ? (
              <>
                {" "}
                · <span className="text-fg">{formatNear(toCome)}</span> still to come
              </>
            ) : null}
          </p>
          {escrowed ? (
            <p className="text-fg-2 mt-2 text-[13.5px] leading-relaxed">
              <span className="font-mono">{vault.owner_id}</span> holds the vault now, so nobody can claim. It keeps
              accruing and waits for the vault&apos;s next holder.
            </p>
          ) : null}
          <ul className="mt-4 grid gap-2.5">
            {shown.map((x) => (
              <StreamRow key={x.s.id} vault={vault} stream={x.s} live={x} now={now} viewer={viewer} />
            ))}
          </ul>
          {live.length > SHOWN ? (
            <Button variant="link" size="sm" className="mt-2" onClick={() => setAll((a) => !a)}>
              {all ? "Show fewer" : `Show all ${live.length} streams`}
            </Button>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {isHolder ? (
              <Button
                size="sm"
                variant="primary"
                disabled={claim.isPending || claimable < DUST}
                onClick={() =>
                  claim.mutate(
                    { id: vault.token_id, signer: viewer as string },
                    {
                      onSuccess: (paid) =>
                        BigInt(paid) > 0n
                          ? toast.success(
                              `Claimed ${formatNear(paid, 8)}. It's in ${viewer}${IS_SIMULATED ? " (simulated)" : ""}.`,
                            )
                          : toast("Nothing had accrued to claim yet."),
                      onError: (e) => toast.error(earnErrorCopy(e)),
                    },
                  )
                }
              >
                {claim.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <HandCoins className="size-3.5" />}
                <span className="tabular">
                  {claim.isPending ? "Confirm, then claiming…" : `Claim ${fixedNear(claimable, digits)}`}
                </span>
              </Button>
            ) : null}
            {fundButton}
          </div>
          <p className="text-fg-3 mt-3 text-[12.5px] leading-relaxed">
            The holder can claim any time, so a seller can claim up to the hand-over. Buy through the market to settle
            both at once.
          </p>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <p className="text-fg-2 text-[14px]">Nothing streams to this vault yet.</p>
          {fundButton}
        </div>
      )}
      {streams.isError && !streams.data ? (
        <FieldMessage tone="error">
          Couldn&apos;t read this vault&apos;s streams just now. Trying again shortly.
        </FieldMessage>
      ) : null}
      {viewer && funding ? <FundForm vault={vault} viewer={viewer} onDone={() => setFunding(false)} /> : null}
    </HeroPanel>
  );
}

function StreamRow({
  vault,
  stream: s,
  live,
  now,
  viewer,
}: {
  vault: VaultView;
  stream: VaultStream;
  live: { accrued: bigint; claimable: bigint; finished: boolean };
  now: number;
  viewer: string | null;
}) {
  const stop = useStopStream();
  const total = BigInt(s.total);
  const start = nsToMsNumber(s.start_ns);
  const end = nsToMsNumber(s.end_ns);
  const stoppedAt = s.stopped_at_ns ? nsToMsNumber(s.stopped_at_ns) : null;
  const t = now || start;
  const isFunder = !!viewer && viewer === s.funder;
  const canStop = isFunder && s.stoppable && stoppedAt === null && t < end;
  const share = total > 0n ? Number((live.accrued * 10_000n) / total) / 100 : 0;
  const digits = live.finished ? 5 : tickDigits(ratePerSec(s));

  return (
    <li className="border-line bg-bg rounded-[12px] border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="min-w-0 text-[14px] [overflow-wrap:anywhere]">
          <span className="tabular font-medium">{formatNear(total)}</span>
          <span className="text-fg-3"> from </span>
          <span className="font-mono text-[13px]" title={s.funder}>
            {isFunder ? "you" : shortAccount(s.funder)}
          </span>
        </p>
        {stoppedAt !== null ? (
          <Badge tone="neutral">Stopped</Badge>
        ) : live.finished ? (
          <Badge tone="neutral">Ended</Badge>
        ) : (
          <Badge tone={s.stoppable ? "neutral" : "ok"}>{s.stoppable ? "Stoppable" : "Can't be stopped"}</Badge>
        )}
      </div>
      <p className="tabular text-fg-3 mt-1 text-[12.5px]">
        {formatWhen(start)} → {formatWhen(end)}
        {stoppedAt !== null ? (
          <> · stopped {formatWhen(stoppedAt)}</>
        ) : !live.finished ? (
          <> · ends {untilText(end, t)}</>
        ) : null}
      </p>
      <div
        className="bg-raised mt-3 h-2 overflow-hidden rounded-full"
        role="progressbar"
        aria-label="Accrued so far"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share)}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-700",
            stoppedAt !== null ? "bg-fg-3" : "bg-accent",
          )}
          style={{ width: `${Math.min(100, share)}%` }}
        />
      </div>
      <dl className="tabular mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
        <div className="min-w-0">
          <dt className="text-fg-3 text-[12px]">Accrued</dt>
          <dd className="text-fg-2">{fixedNear(live.accrued, digits)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-fg-3 text-[12px]">Claimable</dt>
          <dd className="text-fg font-medium">{fixedNear(live.claimable, digits)}</dd>
        </div>
      </dl>
      {s.memo ? (
        <div className="border-line mt-3 border-l-2 pl-3">
          <p className="text-fg-3 text-[12px]">A note from the funder</p>
          {/* Plain text from the chain: React escapes it, and dir="auto" keeps its direction to itself. */}
          <p dir="auto" className="text-fg-2 mt-0.5 text-[13.5px] leading-relaxed [overflow-wrap:anywhere]">
            {s.memo}
          </p>
        </div>
      ) : null}
      {stoppedAt !== null ? (
        <p className="text-fg-3 mt-2.5 text-[12.5px]">
          What accrued before the stop stays the vault&apos;s; the rest went back to {isFunder ? "you" : "the funder"}.
        </p>
      ) : null}
      {canStop ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button
            size="sm"
            disabled={stop.isPending}
            onClick={() =>
              stop.mutate(
                { id: vault.token_id, streamId: s.id, signer: viewer as string },
                {
                  onSuccess: () =>
                    toast.success("Stopped. What accrued stays the vault's; the rest is on its way back to you."),
                  onError: (e) => toast.error(earnErrorCopy(e)),
                },
              )
            }
          >
            {stop.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Pause className="size-3.5" />}
            {stop.isPending ? "Confirm in your wallet…" : "Stop the stream"}
          </Button>
          <span className="text-fg-3 text-[12.5px]">
            What has accrued stays the vault&apos;s; the rest comes back to you.
          </span>
        </div>
      ) : null}
    </li>
  );
}

function FundForm({ vault, viewer, onDone }: { vault: VaultView; viewer: string; onDone: () => void }) {
  const id = useId();
  const fund = useFundStream();
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState<number>(TERMS[1].secs);
  const [stoppable, setStoppable] = useState(false);
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);

  const yocto = parseNear(amount);
  const amountError = !amount.trim()
    ? "Enter an amount."
    : yocto === null
      ? "Enter a number, like 1 or 0.5."
      : BigInt(yocto) < EARN_RULES.minStream
        ? "A stream carries at least 0.1 NEAR."
        : null;
  const memo = note.trim();
  const chars = [...memo].length;
  const noteError =
    memo && !earn.validMemo(memo)
      ? chars > EARN_RULES.maxMemoChars
        ? `At most ${EARN_RULES.maxMemoChars} characters.`
        : "No control or direction-changing characters."
      : null;
  const attached = yocto && !amountError ? BigInt(yocto) + EARN_RULES.streamDeposit : null;
  const termLabel = TERMS.find((x) => x.secs === term)?.label ?? `${term} s`;

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (amountError || noteError || !yocto) return;
    fund.mutate(
      { id: vault.token_id, amountYocto: yocto, termSecs: term, stoppable, memo: memo || null, signer: viewer },
      {
        onSuccess: () => {
          toast.success(`Streaming ${formatNear(yocto)} to vault ${vaultNumber(vault.token_id)} over ${termLabel}.`);
          onDone();
        },
        onError: (err) => toast.error(earnErrorCopy(err)),
      },
    );
  }

  const chip = (active: boolean) =>
    cn(
      "inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-[13px] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
      active ? "border-gold/60 bg-gold/[0.08] text-fg" : "border-line text-fg-2 hover:border-line-strong hover:text-fg",
    );

  return (
    <form onSubmit={submit} noValidate className="border-line mt-4 grid gap-4 border-t pt-4">
      <p className="text-[14px] font-medium">Stream NEAR to this vault</p>
      <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div>
          <Label htmlFor={`${id}-amount`}>Amount</Label>
          <div className="relative mt-1.5">
            <Input
              id={`${id}-amount`}
              className="tabular bg-bg pr-16"
              inputMode="decimal"
              placeholder="1"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={touched && amountError ? true : undefined}
              aria-describedby={`${id}-amount-msg`}
            />
            <span className="text-fg-3 pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[13.5px]">
              NEAR
            </span>
          </div>
          <FieldMessage id={`${id}-amount-msg`} tone={touched && amountError ? "error" : "muted"}>
            {touched && amountError ? amountError : "At least 0.1 NEAR."}
          </FieldMessage>
        </div>
        <fieldset>
          <legend className="text-[13.5px] font-medium">Over</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {TERMS.map((x) => (
              <label key={x.secs} className={chip(term === x.secs)}>
                <input
                  type="radio"
                  name={`${id}-term`}
                  className="sr-only"
                  checked={term === x.secs}
                  onChange={() => setTerm(x.secs)}
                />
                {x.label}
              </label>
            ))}
          </div>
          <FieldMessage tone="muted">It accrues evenly, second by second, from when it starts.</FieldMessage>
        </fieldset>
      </div>
      <div>
        <Label htmlFor={`${id}-note`}>
          A note <span className="text-fg-3 font-normal">(optional)</span>
        </Label>
        <Input
          id={`${id}-note`}
          className="bg-bg mt-1.5"
          placeholder="A little every second, with love"
          autoComplete="off"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-invalid={noteError ? true : undefined}
          aria-describedby={`${id}-note-msg`}
        />
        <FieldMessage id={`${id}-note-msg`} tone={noteError ? "error" : "muted"}>
          {noteError ??
            `Shown beside the stream as plain text, and public on NEAR. ${chars}/${EARN_RULES.maxMemoChars}`}
        </FieldMessage>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5">
        <input
          type="checkbox"
          checked={stoppable}
          onChange={(e) => setStoppable(e.target.checked)}
          className="mt-1 size-4 shrink-0 accent-[var(--color-gold)]"
        />
        <span>
          <span className="text-[13.5px] font-medium">Let me stop it later</span>
          <span className="text-fg-3 block text-[12.5px] leading-snug">
            {stoppable
              ? "You could stop it and take back what hasn't accrued yet; what has stays the vault's."
              : "Off: it runs to its end and nobody can stop it, so whoever holds the vault can count on it."}
          </span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          type="submit"
          variant="primary"
          disabled={fund.isPending || (touched && (!!amountError || !!noteError))}
        >
          {fund.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sprout className="size-4" />}
          {fund.isPending ? "Confirm, then streaming…" : "Start the stream"}
        </Button>
        <p className="tabular text-fg-3 min-w-0 flex-1 basis-[240px] text-[12.5px] leading-snug">
          {attached !== null ? (
            <>
              You attach <span className="text-fg-2 font-medium">{formatNear(attached)}</span>: the stream, and 0.01
              NEAR for its record, back to you once it&apos;s done and claimed.
            </>
          ) : (
            "You also attach 0.01 NEAR for the stream's record, back to you once it's done and claimed."
          )}
        </p>
      </div>
    </form>
  );
}
