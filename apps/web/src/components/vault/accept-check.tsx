"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Evidence } from "@/components/nearai/evidence";
import { Button } from "@/components/ui/button";
import { IS_SIMULATED } from "@/lib/config";
import type { AcceptCheckResult, AcceptVerdictKind, ModelEvidence, RiskNoteStatus } from "@/lib/nearai/types";
import { cn } from "@/lib/utils";
import { HeroPanel } from "./hero-panel";
import { PrivateAsk } from "./private-ask";

const VERDICT: Record<AcceptVerdictKind, { label: string; tone: string }> = {
  accept: { label: "Safe to accept", tone: "bg-ok/15 text-ok" },
  caution: { label: "Look before you accept", tone: "bg-warn/15 text-warn" },
  decline: { label: "Don't accept it", tone: "bg-danger/10 text-danger" },
};

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}

/**
 * "Is it safe to accept?": an open model in NEAR AI Cloud's confidential enclaves reads this vault's
 * live facts (its seal, its signatures, who holds it, what's inside, whether its contracts are
 * locked) and says in plain words whether it's safe to buy, claim or take. The server checks a fresh
 * attestation of the enclaves before asking and the reply's signature after; both are shown.
 */
export function AcceptCheck({ tokenId, className }: { tokenId: string; className?: string }) {
  const status = useQuery({
    queryKey: ["risk-note-status"],
    queryFn: () => call<RiskNoteStatus>("/api/risk-note"),
    enabled: !IS_SIMULATED,
    staleTime: Infinity,
  });
  const ask = useMutation({
    mutationFn: () =>
      call<AcceptCheckResult>("/api/accept-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token_id: tokenId }),
      }),
  });
  const enclaves = useMutation({ mutationFn: () => call<ModelEvidence>("/api/risk-note?check=1") });
  const result = ask.data;
  const evidence = result?.evidence ?? enclaves.data;

  if (IS_SIMULATED) {
    return (
      <p className={cn("text-fg-2 text-[13.5px] leading-relaxed", className)}>
        On testnet, an open model in NEAR AI&apos;s confidential enclaves reads this vault&apos;s live facts and says
        whether it&apos;s safe to accept, with the enclaves&apos; attestation shown. The simulated demo asks no model.
      </p>
    );
  }

  return (
    <div className={className}>
      {!result ? (
        <p className="text-fg-2 text-[13.5px] leading-relaxed">
          Before you buy, claim or take this vault, ask a model running in NEAR AI&apos;s confidential enclaves to read
          its live facts and say plainly whether it&apos;s what it looks like.
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => ask.mutate()} disabled={ask.isPending || status.data?.configured === false}>
          {ask.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldQuestion className="size-3.5" />}
          {ask.isPending ? "Attesting, then asking…" : result ? "Check again" : "Is it safe to accept?"}
        </Button>
        <Button size="sm" onClick={() => enclaves.mutate()} disabled={enclaves.isPending || ask.isPending}>
          {enclaves.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
          {enclaves.isPending ? "Checking…" : "Check the enclaves"}
        </Button>
      </div>
      {status.data?.configured === false ? (
        <p className="text-fg-3 mt-2 text-[12.5px]">This deployment has no NEAR AI key, so it can&apos;t ask the model. The enclave check still works.</p>
      ) : null}
      {ask.isError ? <p className="text-danger mt-2 text-[13px]">{(ask.error as Error).message}</p> : null}
      {enclaves.isError ? <p className="text-danger mt-2 text-[13px]">{(enclaves.error as Error).message}</p> : null}
      {result ? <VerdictView result={result} /> : null}
      {evidence ? <Evidence evidence={evidence} signature={result?.signature ?? null} result={result ?? null} /> : null}
      <PrivateAsk tokenId={tokenId} model={status.data?.model} disabled={status.data?.configured === false} />
    </div>
  );
}

/** The check as a panel beside the vault card. */
export function AcceptCheckPanel({ tokenId }: { tokenId: string }) {
  return (
    <HeroPanel
      label="Is it safe to accept?"
      icon={ShieldQuestion}
      about={
        <>
          <p>
            An open model in NEAR AI Cloud&apos;s confidential enclaves (Intel TDX, NVIDIA GPUs) is given this vault&apos;s
            facts, read live by the server from NEAR and the vault&apos;s chains: its seal, the signatures ever requested,
            who holds it, what&apos;s inside, and whether the contracts are locked. It answers in plain words.
          </p>
          <p>
            Before asking, the server checks a fresh attestation of the enclaves; after, it checks the reply was signed
            inside them. The chain is still the authority: the model explains what the facts mean, it can&apos;t move
            anything, and it isn&apos;t financial advice.
          </p>
        </>
      }
    >
      <AcceptCheck tokenId={tokenId} className="mt-3" />
    </HeroPanel>
  );
}

function VerdictView({ result }: { result: AcceptCheckResult }) {
  if (!result.evidence.ok) {
    return <p className="text-danger mt-3 text-[13.5px] font-medium">The enclaves&apos; attestation didn&apos;t pass, so the model wasn&apos;t asked.</p>;
  }
  if (!result.signature?.ok) {
    return (
      <p className="text-danger mt-3 text-[13.5px] font-medium">
        The reply&apos;s signature didn&apos;t verify against the attested enclave key, so the answer isn&apos;t shown.
      </p>
    );
  }
  const v = result.verdict;
  if (!v) {
    return (
      <p className="text-fg-2 mt-3 text-[13.5px]">
        The model&apos;s reply wasn&apos;t in the expected shape. As it came: <span className="font-mono text-[12.5px]">{result.raw.slice(0, 400)}</span>
      </p>
    );
  }
  return (
    <div className="mt-4">
      <span className={cn("inline-flex h-7 items-center rounded-full px-3 text-[12.5px] font-medium", VERDICT[v.verdict].tone)}>
        {VERDICT[v.verdict].label}
      </span>
      <p className="mt-2.5 text-[15px] leading-relaxed">{v.summary}</p>
      {v.points.length ? (
        <ul className="text-fg-2 mt-2 flex flex-col gap-1 text-[13.5px] leading-relaxed [&>li]:flex [&>li]:gap-2 [&>li]:before:mt-[9px] [&>li]:before:size-1 [&>li]:before:shrink-0 [&>li]:before:rounded-full [&>li]:before:bg-current [&>li]:before:opacity-50 [&>li]:before:content-['']">
          {v.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      {v.caveat ? <p className="text-fg-3 mt-2 text-[12.5px]">{v.caveat}</p> : null}
      <p className="text-fg-3 mt-2 text-[12px]">
        Answered by {result.model} inside an attested enclave at {new Date(result.at).toLocaleString()}. Advice, not a
        guarantee: the contracts&apos; rules decide.
      </p>
    </div>
  );
}
