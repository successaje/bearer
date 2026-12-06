"use client";

import type { MarketListing, VaultLoan } from "@bearervault/sdk";
import { contentsOf } from "@/lib/card/vault-art";
import { mergeHistory, recordEvents } from "@bearervault/sdk";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, Code, Coins, Eye, HandCoins, History, Hourglass, Link2, PackageOpen, PackagePlus, Repeat, Send, ShieldCheck, Store, Swords } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Tabs } from "radix-ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/layout/page-states";
import { VerifyForm } from "@/components/landing/verify-form";
import { BorrowSheet } from "@/components/lend/borrow-sheet";
import { LendSheet } from "@/components/lend/lend-sheet";
import { lenderOf } from "@/components/lend/lend-bits";
import { LoanPanel } from "@/components/lend/loan-panel";
import { SwitchPanel } from "@/components/switch/switch-panel";
import { SwitchSheet } from "@/components/switch/switch-sheet";
import { StandingPanel } from "@/components/standing/standing-panel";
import { StandingSheet } from "@/components/standing/standing-sheet";
import { BuySheet } from "@/components/market/buy-sheet";
import { ListSheet } from "@/components/market/list-sheet";
import { ListingPanel } from "@/components/market/listing-panel";
import { AcceptCheckPanel } from "@/components/vault/accept-check";
import { SchedulePanel } from "@/components/schedule/schedule-panel";
import { ScheduleSheet } from "@/components/schedule/schedule-sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Callout, Skeleton } from "@/components/ui/primitives";
import { useWallet } from "@/components/wallet/wallet-provider";
import { IS_SIMULATED, LEND_CONTRACT, MARKET_CONTRACT, SCHEDULE_CONTRACT, STANDING_CONTRACT, SWITCH_CONTRACT } from "@/lib/config";
import { useContractFacts, useListing, useLoan, useNow, useObservation, useSchedule, useStandingPlan, useSwitch, useVault, useVaultHistory, useWithdrawals } from "@/lib/vault/hooks";
import { CHAIN_META, formatAmount, formatDate, formatUsd, nsToMs, REFERENCE_PRICES, shortAccount, truncateMiddle, vaultNumber } from "@/lib/vault/format";
import { fiveQuestions, isSealed, observedUsd, vaultReport, vaultStatus } from "@/lib/vault/report";
import { parseLinkKey } from "@/lib/vault/bearer-link";
import { newPendingSend, pendingSend, savePendingSend, type PendingSend } from "@/lib/vault/send-link";
import { Activity } from "./activity";
import { AttackLab } from "./attack-lab";
import { BreakSealSheet } from "./break-seal-sheet";
import { ResealSheet } from "./reseal-sheet";
import { ResealStatus } from "./reseal-status";
import { FiveQuestions } from "./five-questions";
import { FundSheet } from "./fund-sheet";
import { ReceivedMoment, useJustReceived } from "./received-moment";
import { RecipientChecklist } from "./recipient-checklist";
import { SendLinkSheet } from "./send-link-sheet";
import { SealPanel } from "./seal-panel";
import { SlotCard, SlotCardSkeleton } from "./slot-card";
import { CustodyRail, HoldingsRail, RulesRail, VerifyRail } from "./tab-rail";
import { TechnicalDetails } from "./technical-details";
import { TransferSheet } from "./transfer-sheet";
import { InsideSummary, VaultTools } from "./vault-aside";
import { VaultCard } from "./vault-card";
import { VaultEarningsPanel } from "./vault-earnings-panel";
import { VaultNamePanel } from "./vault-name-panel";
import { VaultStatusBadge } from "./vault-status-badge";
import { WithdrawSheet } from "./withdraw-sheet";
import { WithdrawalsList } from "./withdrawals-list";

type SheetName = "transfer" | "link" | "break" | "withdraw" | "reseal" | "fund" | "list" | "buy" | "schedule" | "borrow" | "lend" | "switch" | "standing";

/** The page below the card, one tab at a time. Each tab has a link: /v/1#attack-lab opens that tab. */
const TABS = [
  { id: "overview", label: "Overview", icon: ShieldCheck },
  { id: "inside", label: "Inside", icon: Coins },
  { id: "history", label: "History", icon: History },
  { id: "attack-lab", label: "Attack lab", icon: Swords },
  { id: "technical", label: "Technical", icon: Code },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** A tab's content, and beside it on wide screens a column that sums it up. */
const TAB_GRID = "mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-7 focus-visible:outline-none lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]";

/** Below the site header (64px) and the tab bar that sticks under it (45px). */
const BELOW_TABS = "lg:sticky lg:top-32";

function Rail({ children }: { children: ReactNode }) {
  return <aside className={`flex flex-col gap-5 ${BELOW_TABS}`}>{children}</aside>;
}

function tabFromHash(): TabId | null {
  const h = window.location.hash.slice(1);
  return TABS.find((t) => t.id === h)?.id ?? null;
}

/** The open tab, kept in the URL's fragment so a link (or the back of a shared link) opens it. */
function useHashTab(loaded: boolean) {
  // The tabs render only once the vault has loaded, after hydration, so reading the URL here is safe.
  const [tab, setTab] = useState<TabId>(() => (typeof window === "undefined" ? null : tabFromHash()) ?? "overview");
  /** Where the tab bar sits before it sticks under the header: opening a tab scrolls back here. */
  const tabsRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loaded) return;
    if (tabFromHash()) tabsRef.current?.scrollIntoView({ block: "start" });
    const onHash = () => {
      const t = tabFromHash();
      if (!t) return;
      setTab(t);
      tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [loaded]);

  // On a phone the tab bar scrolls sideways: keep the open tab in sight.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>("[data-state=active]");
    if (!list || !active) return;
    const right = active.offsetLeft + active.offsetWidth;
    if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
    else if (active.offsetLeft < list.scrollLeft) list.scrollLeft = active.offsetLeft;
  }, [tab, loaded]);

  function selectTab(t: TabId) {
    setTab(t);
    const { pathname, search } = window.location;
    history.replaceState(history.state, "", t === "overview" ? pathname + search : `${pathname}${search}#${t}`);
  }

  function openTab(t: TabId) {
    selectTab(t);
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** A tab chosen from the stuck bar, further down the page, opens at its top rather than mid-way. */
  function chooseTab(t: TabId) {
    selectTab(t);
    const mark = tabsRef.current;
    if (mark && mark.getBoundingClientRect().top < parseFloat(getComputedStyle(mark).scrollMarginTop) - 1) {
      mark.scrollIntoView({ block: "start" });
    }
  }

  return { tab, chooseTab, openTab, tabsRef, listRef };
}

export function VaultDetailView() {
  const { id } = useParams<{ id: string }>();
  const handover = useSearchParams().get("handover") === "1";
  const query = useVault(id);
  const vault = query.data;
  const obs = useObservation(vault);
  const withdrawals = useWithdrawals(id);
  const listingQuery = useListing(id);
  const scheduleQuery = useSchedule(id);
  const loanQuery = useLoan(id);
  const switchQuery = useSwitch(id);
  const planQuery = useStandingPlan(id);
  const facts = useContractFacts();
  const now = useNow(1000);
  const { accountId, ready, openConnect, link } = useWallet();
  const [sheet, setSheet] = useState<SheetName | null>(null);
  // The link a "Send as a link" is putting this vault into, kept in this browser until Done.
  const [sending, setSending] = useState<PendingSend | null>(null);
  // The listing being bought, kept so the success screen survives the listing's removal.
  const [buying, setBuying] = useState<MarketListing | null>(null);
  // Likewise the loan being funded: the lender sees the terms they agreed to, even as the loan changes.
  const [lending, setLending] = useState<VaultLoan | null>(null);
  const received = useJustReceived(query.data, ready ? accountId : null);
  const { tab, chooseTab, openTab, tabsRef, listRef } = useHashTab(!!query.data && !!now);
  const historyQuery = useVaultHistory(vault, tab === "history");

  if (query.isPending || !now) return <VaultDetailSkeleton />;
  if (query.isError) return <Shell><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Shell>;
  if (!vault) {
    return (
      <Shell>
        <EmptyState seal="opened" title={`There's no vault ${vaultNumber(id)}`}>
          <p>Check the number or link and try again.</p>
          <VerifyForm className="mt-6 text-left" label="Vault number or link" />
        </EmptyState>
      </Shell>
    );
  }

  const sealed = isSealed(vault);
  const isOwner = ready && accountId === vault.owner_id;
  const wasOwner = ready && !!accountId && !isOwner && vault.custody.some((c) => c.account_id === accountId);
  const observations = obs.data;
  const report = vaultReport(vault, observations, facts.data ?? { locked: null, fullAccessKeys: null, codeHash: null, simulated: false });
  const status = vaultStatus(vault, withdrawals.data, observations);
  const value = observedUsd(observations);
  const pending = observations?.some((o) => o.pending !== "0");
  const handedAt = vault.custody.at(-1);
  const listing = listingQuery.data ?? null;
  const inEscrow = !!listing && vault.owner_id === MARKET_CONTRACT;
  const scheduled = scheduleQuery.data ?? null;
  const inSchedule = !!scheduled && vault.owner_id === SCHEDULE_CONTRACT;
  const loan = loanQuery.data ?? null;
  const pledged = !!loan && vault.owner_id === LEND_CONTRACT;
  const sw = switchQuery.data ?? null;
  const inSwitch = !!sw && vault.owner_id === SWITCH_CONTRACT;
  const plan = planQuery.data ?? null;
  const inPlan = !!plan && vault.owner_id === STANDING_CONTRACT;
  const escrowed = inEscrow || inSchedule || pledged || inSwitch || inPlan;
  // A send to a link this browser started and hasn't finished: a wallet redirect, a reload or an error.
  const unfinished = sheet === "link" ? null : pendingSend(vault.token_id);
  const unfinishedMoved = !!unfinished && vault.owner_id === parseLinkKey(unfinished.seed)?.accountId;

  function sendAsLink() {
    if (!accountId || !vault) return;
    const p = pendingSend(vault.token_id) ?? newPendingSend(accountId, vault.token_id);
    if (!savePendingSend(p)) {
      return toast.error("This browser won't keep a new link, so sending from here could lose the vault.", { description: "Transfer it to a NEAR account instead." });
    }
    setSending(p);
    setSheet("link");
  }

  return (
    <Shell>
      {unfinished ? (
        <Callout tone="info" icon={<Link2 />} className="mb-8">
          <p className="font-medium text-fg">
            {unfinishedMoved ? `Vault ${vaultNumber(vault.token_id)} is in the link you made in this browser.` : "You started sending this vault as a link in this browser."}
          </p>
          <p className="mt-0.5 text-fg-2">
            {unfinishedMoved ? "Copy the link and send it, then press Done. " : "Nothing is lost: finish sending it, or cancel. "}
            <button
              type="button"
              onClick={() => {
                setSending(unfinished);
                setSheet("link");
              }}
              className="font-medium text-accent hover:underline"
            >
              Open it
            </button>
          </p>
        </Callout>
      ) : null}
      {wasOwner && handedAt && !unfinishedMoved && !(inEscrow && listing.seller === accountId) && !(inSchedule && scheduled.giver === accountId) && !(pledged && loan.borrower === accountId) && !(inSwitch && sw.owner === accountId) && !(inPlan && plan.giver === accountId) ? (
        <Callout tone="warn" icon={<History />} className="mb-8">
          <p className="font-medium text-fg">
            You handed this vault to {shortAccount(vault.owner_id)} on {formatDate(nsToMs(handedAt.since_ns))}. You can&apos;t withdraw from it.
          </p>
          <p className="mt-0.5 text-fg-2">
            Want to see what happens if you try?{" "}
            <button type="button" onClick={() => openTab("attack-lab")} className="font-medium text-accent hover:underline">
              {IS_SIMULATED ? "Run it in the attack lab" : "See the real attempts in the attack lab"}
            </button>
            .
          </p>
        </Callout>
      ) : null}
      {!isOwner && !wasOwner ? (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-4 py-3 text-[13.5px] text-fg-2">
          <span className="inline-flex items-center gap-2">
            <Eye aria-hidden className="size-4" />
            Public vault page. Anyone with this link sees the same checks.
          </span>
          <Button
            size="sm"
            onClick={() =>
              void navigator.clipboard
                .writeText(window.location.href)
                .then(() => toast.success("Link copied"))
                .catch(() => toast.error("Couldn't copy the link."))
            }
          >
            <Link2 className="size-3.5" />
            Copy link
          </Button>
        </div>
      ) : null}

      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13.5px] text-fg-3">
        <Link href={isOwner ? "/vaults" : "/verify"} className="text-fg-2 hover:text-fg">
          {isOwner ? "My vaults" : "Verify"}
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="truncate text-fg">
          {vault.name ?? `Vault ${vault.token_id}`}
        </span>
      </nav>

      <section className="mt-7 grid items-start gap-10 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-12">
        {/* Lined up with the title, and in view until the column beside it has scrolled past (when the
            window is tall enough to show all of it). Under the card on wide screens: what's inside, and
            the vault's own pages. */}
        <div className="mx-auto flex w-full max-w-[380px] flex-col gap-5 lg:top-24 lg:[@media(min-height:800px)]:sticky">
          <VaultCard vault={vault} valueUsd={observations ? value : null} contents={contentsOf(observations)} />
          <div className="hidden flex-col gap-4 lg:flex">
            <InsideSummary observations={observations} onOpen={() => openTab("inside")} />
            <VaultTools tokenId={vault.token_id} handover={sealed && !escrowed} holders={!IS_SIMULATED} variant="list" />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <VaultStatusBadge status={status} />
            <span className="font-mono text-[13px] text-fg-3">{vaultNumber(vault.token_id)}</span>
            {isOwner ? <span className="text-[13px] text-fg-3">· You hold this vault</span> : null}
          </div>
          <h1 className="text-balance mt-3.5 text-[clamp(32px,4vw,44px)] font-semibold leading-[1.05] tracking-[-0.04em]">
            {vault.name ?? `Vault ${vault.token_id}`}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13.5px] text-fg-3">
            {inEscrow ? (
              <span className="inline-flex items-center gap-1.5">
                Held by the market for <span className="font-mono text-fg">{listing.seller}</span>
              </span>
            ) : inSchedule ? (
              <span className="inline-flex items-center gap-1.5">
                Scheduled for <span className="font-mono text-fg">{scheduled.recipient}</span>
              </span>
            ) : pledged ? (
              <span className="inline-flex items-center gap-1.5">
                Pledged for a loan by <span className="font-mono text-fg">{loan.borrower}</span>
              </span>
            ) : inSwitch ? (
              <span className="inline-flex items-center gap-1.5">
                In a switch set by <span className="font-mono text-fg">{sw.owner}</span>
              </span>
            ) : inPlan ? (
              <span className="inline-flex items-center gap-1.5">
                Paying <span className="font-mono text-fg">{plan.payee}</span> for <span className="font-mono text-fg">{plan.giver}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                Owner <span className="font-mono text-fg" title={vault.owner_id}>{shortAccount(vault.owner_id)}</span>
                <CopyButton value={vault.owner_id} label="Copy owner account" size="sm" />
              </span>
            )}
            <span>Created {formatDate(nsToMs(vault.created_at_ns))}</span>
          </div>

          <div className="mt-6">
            <p className="text-[13px] text-fg-3">Observed value, at reference prices</p>
            <div className="mt-1.5 flex items-baseline gap-2.5">
              {observations ? (
                <span className="tabular text-[clamp(40px,5vw,52px)] font-semibold leading-none tracking-[-0.04em]">{formatUsd(value)}</span>
              ) : (
                <Skeleton className="h-[52px] w-48" />
              )}
              <span className="text-[15px] text-fg-3">est.</span>
            </div>
            <p className="mt-2 text-[13.5px] text-fg-2">
              {IS_SIMULATED
                ? `Simulated balances, priced at fixed reference prices: ${REFERENCE_PRICES}.`
                : `Testnet coins have no value. Balances are from public data, priced at fixed reference prices, not live quotes: ${REFERENCE_PRICES}.`}
              {pending ? <span className="text-info"> A deposit is pending.</span> : null}
            </p>
          </div>

          {isOwner ? (
            <div className="mt-7 flex flex-wrap gap-2.5">
              {sealed ? (
                <>
                  <Button variant="primary" onClick={() => setSheet("transfer")}>
                    <Send className="size-4" />
                    Transfer
                  </Button>
                  {!IS_SIMULATED && !link ? (
                    <Button onClick={sendAsLink} disabled={!vault.keys}>
                      <Link2 className="size-4" />
                      Send as a link
                    </Button>
                  ) : null}
                  {SCHEDULE_CONTRACT ? (
                    <Button onClick={() => setSheet("schedule")} disabled={!vault.keys}>
                      <CalendarClock className="size-4" />
                      Schedule a handover
                    </Button>
                  ) : null}
                  {MARKET_CONTRACT ? (
                    <Button onClick={() => setSheet("list")} disabled={!vault.keys}>
                      <Store className="size-4" />
                      List for sale
                    </Button>
                  ) : null}
                  {LEND_CONTRACT ? (
                    <Button onClick={() => setSheet("borrow")} disabled={!vault.keys}>
                      <HandCoins className="size-4" />
                      Borrow against it
                    </Button>
                  ) : null}
                  {SWITCH_CONTRACT ? (
                    <Button onClick={() => setSheet("switch")} disabled={!vault.keys}>
                      <Hourglass className="size-4" />
                      If I go quiet
                    </Button>
                  ) : null}
                  {STANDING_CONTRACT ? (
                    <Button onClick={() => setSheet("standing")} disabled={!vault.keys}>
                      <Repeat className="size-4" />
                      Pay someone regularly
                    </Button>
                  ) : null}
                  <Button onClick={() => setSheet("fund")}>
                    <ArrowDownLeft className="size-4" />
                    Deposit
                  </Button>
                  <Button onClick={() => setSheet("break")} disabled={!observations || !vault.keys}>
                    <PackageOpen className="size-4" />
                    Break the seal
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" onClick={() => setSheet("withdraw")} disabled={!observations}>
                    <ArrowUpRight className="size-4" />
                    Withdraw
                  </Button>
                  {!IS_SIMULATED ? (
                    <Button onClick={() => setSheet("reseal")} disabled={!observations || !observations.some((o) => BigInt(o.confirmed) > 0n)}>
                      <PackagePlus className="size-4" />
                      Reseal into a new vault
                    </Button>
                  ) : null}
                  <Button onClick={() => setSheet("fund")}>
                    <ArrowDownLeft className="size-4" />
                    Deposit
                  </Button>
                </>
              )}
            </div>
          ) : null}
          {/* What holds the vault, then what's attached to it: one stack, evenly spaced. */}
          <div className="mt-7 flex flex-col gap-4 empty:hidden">
            {isOwner && accountId && !sealed && !IS_SIMULATED ? <ResealStatus vault={vault} holder={accountId} /> : null}
            {inEscrow ? (
              <ListingPanel
                listing={listing}
                viewer={ready ? accountId : null}
                now={now}
                onBuy={() => {
                  setBuying(listing);
                  setSheet("buy");
                }}
                onConnect={() => openConnect()}
              />
            ) : null}
            {inSchedule ? (
              <SchedulePanel schedule={scheduled} viewer={ready ? accountId : null} now={now} onConnect={() => openConnect()} />
            ) : null}
            {pledged ? (
              <LoanPanel
                loan={loan}
                vault={vault}
                viewer={ready ? accountId : null}
                now={now}
                onFund={() => {
                  setLending(loan);
                  setSheet("lend");
                }}
                onConnect={() => openConnect()}
              />
            ) : null}
            {inSwitch ? <SwitchPanel sw={sw} viewer={ready ? accountId : null} now={now} onConnect={() => openConnect()} /> : null}
            {inPlan ? <StandingPanel plan={plan} observations={observations} viewer={ready ? accountId : null} now={now} onConnect={() => openConnect()} /> : null}
            {sealed ? <AcceptCheckPanel tokenId={vault.token_id} /> : null}
            <VaultNamePanel vault={vault} viewer={ready ? accountId : null} />
            <VaultEarningsPanel vault={vault} viewer={ready ? accountId : null} onConnect={() => openConnect()} />
          </div>
          <div className="lg:hidden">
            <VaultTools tokenId={vault.token_id} handover={sealed && !escrowed} holders={!IS_SIMULATED} variant="row" />
          </div>
          {isOwner && !vault.keys ? (
            <p className="mt-3 text-[12.5px] text-fg-3" aria-live="polite">
              Waiting for NEAR&apos;s signer to derive this vault&apos;s keys…
            </p>
          ) : null}
        </div>
      </section>

      {handover && !isOwner ? <RecipientChecklist vault={vault} viewer={accountId} /> : null}

      <Tabs.Root value={tab} onValueChange={(t) => chooseTab(t as TabId)} className="mt-10">
        <div ref={tabsRef} aria-hidden className="scroll-mt-16" />
        {/* Sticks under the site header, edge to edge across the page's padding. */}
        <div className="sticky top-16 z-30 -mx-5 bg-bg/85 px-5 backdrop-blur-xl md:-mx-8 md:px-8 print:static">
          <div className="border-b border-line">
            <Tabs.List ref={listRef} aria-label="About this vault" className="relative -mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
              {TABS.map((t) => (
                <Tabs.Trigger
                  key={t.id}
                  value={t.id}
                  className="inline-flex h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-[14px] text-fg-2 transition-colors hover:text-fg data-[state=active]:border-accent data-[state=active]:font-medium data-[state=active]:text-fg"
                >
                  <t.icon aria-hidden className="hidden size-4 sm:block" />
                  {t.label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </div>
        </div>

        <Tabs.Content value="overview" className="mt-7 focus-visible:outline-none">
          <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_380px]">
            <SealPanel
              tokenId={vault.token_id}
              owner={vault.owner_id}
              report={report}
              now={now}
              checkedAt={obs.dataUpdatedAt}
              onRecheck={() => {
                void query.refetch();
                void obs.refetch();
              }}
              rechecking={query.isFetching || obs.isFetching}
            />
            <div className={BELOW_TABS}>
              <FiveQuestions
                stacked
                answers={fiveQuestions(
                  vault,
                  observations,
                  accountId,
                  inSchedule
                    ? { kind: "schedule", giver: scheduled.giver, recipient: scheduled.recipient }
                    : inEscrow
                      ? { kind: "market", seller: listing.seller }
                      : pledged
                        ? { kind: "loan", borrower: loan.borrower, lender: lenderOf(loan) }
                        : inSwitch
                          ? { kind: "switch", owner: sw.owner, beneficiary: sw.beneficiary }
                          : inPlan
                            ? { kind: "standing", giver: plan.giver, payee: plan.payee, to: truncateMiddle(plan.to, 10, 6), each: `${formatAmount(plan.chain, plan.amount)} ${CHAIN_META[plan.chain].unit}`, cancellable: plan.cancellable }
                            : null,
                )}
              />
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="inside" className={TAB_GRID}>
          <div className="min-w-0">
            <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Inside this vault</h2>
            <div className="mt-4 flex flex-col gap-3">
              {observations
                ? observations.map((o) => <SlotCard key={o.chain} obs={o} now={now} opened={!sealed} />)
                : [0, 1, 2].map((i) => <SlotCardSkeleton key={i} />)}
            </div>

            {!sealed || (withdrawals.data?.length ?? 0) > 0 ? (
              <>
                <h2 className="mt-11 text-[20px] font-semibold tracking-[-0.02em]">Withdrawals</h2>
                <div className="mt-4">
                  <WithdrawalsList tokenId={vault.token_id} withdrawals={withdrawals.data ?? []} now={now} />
                </div>
              </>
            ) : null}
          </div>
          <Rail>
            <HoldingsRail observations={observations} />
          </Rail>
        </Tabs.Content>

        <Tabs.Content value="history" className={TAB_GRID}>
          <div className="min-w-0">
            <h2 className="sr-only">History</h2>
            <Activity
              vault={vault}
              withdrawals={withdrawals.data ?? []}
              observations={observations}
              history={{
                // What was logged as the vault moved, plus the escrow records this page keeps polling,
                // so a check-in or a loan's funding shows without asking the index again.
                events: mergeHistory(
                  (historyQuery.data?.events ?? []).filter((e) => e.from === "log"),
                  recordEvents({ listing, schedule: scheduled, loan, switch: sw, plan }),
                ),
                state: historyQuery.isPending ? "loading" : historyQuery.isError ? "error" : historyQuery.data?.complete ? "complete" : "partial",
              }}
              now={now}
            />
          </div>
          <Rail>
            <CustodyRail vault={vault} />
          </Rail>
        </Tabs.Content>

        <Tabs.Content value="attack-lab" className={TAB_GRID}>
          <div className="min-w-0">
            <AttackLab vault={vault} />
          </div>
          <Rail>
            <RulesRail vault={vault} facts={facts.data} />
          </Rail>
        </Tabs.Content>

        <Tabs.Content value="technical" className={TAB_GRID}>
          <div className="min-w-0">
            <TechnicalDetails vault={vault} facts={facts.data} />
          </div>
          <Rail>
            <VerifyRail vault={vault} />
          </Rail>
        </Tabs.Content>
      </Tabs.Root>

      {!isOwner && ready && !accountId ? (
        <p className="mt-10 text-center text-[13.5px] text-fg-3">
          Own this vault?{" "}
          <button type="button" onClick={() => openConnect()} className={buttonVariants({ variant: "link" })}>
            Connect your wallet
          </button>{" "}
          to manage it.
        </p>
      ) : null}

      <ReceivedMoment
        vault={vault}
        observations={observations}
        open={received.show}
        onDone={received.dismiss}
        onHandOn={() => {
          received.dismiss();
          setSheet("transfer");
        }}
      />

      {accountId && (isOwner || sheet === "transfer") ? (
        // Stays mounted after a transfer so its success screen survives the owner change.
        <TransferSheet
          open={sheet === "transfer"}
          onOpenChange={(o) => setSheet(o ? "transfer" : null)}
          vault={vault}
          observations={observations}
          signer={accountId}
        />
      ) : null}
      {sending && sending.tokenId === vault.token_id && !IS_SIMULATED ? (
        // Stays mounted after the vault moves, so the link can still be copied and the send finished.
        <SendLinkSheet
          open={sheet === "link"}
          onOpenChange={(o) => setSheet(o ? "link" : null)}
          vault={vault}
          observations={observations}
          pending={sending}
          signer={isOwner && !link ? accountId : null}
          onDone={() => {
            setSheet(null);
            setSending(null);
          }}
        />
      ) : null}
      {accountId && observations && (isOwner || sheet === "break") ? (
        <BreakSealSheet
          open={sheet === "break"}
          onOpenChange={(o) => setSheet(o ? "break" : null)}
          vault={vault}
          observations={observations}
          signer={accountId}
        />
      ) : null}
      {isOwner && accountId && observations && !sealed && !IS_SIMULATED ? (
        <ResealSheet open={sheet === "reseal"} onOpenChange={(o) => setSheet(o ? "reseal" : null)} vault={vault} observations={observations} signer={accountId} />
      ) : null}
      {isOwner && accountId && observations ? (
        <WithdrawSheet
          open={sheet === "withdraw"}
          onOpenChange={(o) => setSheet(o ? "withdraw" : null)}
          vault={vault}
          observations={observations}
          signer={accountId}
        />
      ) : null}
      {accountId && (isOwner || sheet === "schedule") ? (
        // Stays mounted after scheduling so its success screen survives the move to the schedule.
        <ScheduleSheet open={sheet === "schedule"} onOpenChange={(o) => setSheet(o ? "schedule" : null)} vault={vault} signer={accountId} />
      ) : null}
      {accountId && (isOwner || sheet === "list") ? (
        // Stays mounted after listing so its success screen survives the move to the market.
        <ListSheet open={sheet === "list"} onOpenChange={(o) => setSheet(o ? "list" : null)} vault={vault} signer={accountId} />
      ) : null}
      {accountId && (isOwner || sheet === "borrow") ? (
        // Stays mounted after pledging so its success screen survives the move to the lending contract.
        <BorrowSheet open={sheet === "borrow"} onOpenChange={(o) => setSheet(o ? "borrow" : null)} vault={vault} signer={accountId} />
      ) : null}
      {accountId && (isOwner || sheet === "standing") ? (
        // Stays mounted after planning so its success screen survives the move to the contract.
        <StandingSheet open={sheet === "standing"} onOpenChange={(o) => setSheet(o ? "standing" : null)} vault={vault} observations={observations} signer={accountId} />
      ) : null}
      {accountId && (isOwner || sheet === "switch") ? (
        // Stays mounted after arming so its success screen survives the move to the switch.
        <SwitchSheet open={sheet === "switch"} onOpenChange={(o) => setSheet(o ? "switch" : null)} vault={vault} signer={accountId} />
      ) : null}
      {accountId && lending ? (
        <LendSheet
          open={sheet === "lend"}
          onOpenChange={(o) => {
            setSheet(o ? "lend" : null);
            if (!o) setLending(null);
          }}
          vault={vault}
          loan={lending}
          observations={observations}
          signer={accountId}
        />
      ) : null}
      {accountId && buying ? (
        <BuySheet
          open={sheet === "buy"}
          onOpenChange={(o) => {
            setSheet(o ? "buy" : null);
            if (!o) setBuying(null);
          }}
          vault={vault}
          listing={buying}
          observations={observations}
          signer={accountId}
        />
      ) : null}
      {isOwner ? (
        <FundSheet
          open={sheet === "fund"}
          onOpenChange={(o) => setSheet(o ? "fund" : null)}
          tokenId={vault.token_id}
          observations={observations}
          opened={!sealed}
        />
      ) : null}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[1200px] px-5 pb-8 pt-8 md:px-8 md:pt-10">{children}</div>;
}

export function VaultDetailSkeleton() {
  return (
    <Shell>
      <Skeleton className="h-4 w-40" />
      <div className="mt-7 grid items-start gap-10 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-12">
        <Skeleton className="mx-auto aspect-[1.586] w-full max-w-[380px] rounded-[20px]" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-56 rounded-full" />
          <Skeleton className="h-11 w-3/4" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="mt-4 h-12 w-48" />
          <div className="mt-4 flex gap-2.5">
            <Skeleton className="h-11 w-32" />
            <Skeleton className="h-11 w-28" />
          </div>
        </div>
      </div>
      <Skeleton className="mt-10 h-36 rounded-panel" />
      <span className="sr-only" role="status">
        Loading vault…
      </span>
    </Shell>
  );
}
