"use client";

import { useMutation } from "@tanstack/react-query";
import { Check, Loader2, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { Evidence } from "@/components/nearai/evidence";
import { Button } from "@/components/ui/button";
import type { PrivateStep } from "@/lib/nearai/private-ask-browser";
import { cn } from "@/lib/utils";

const MAX_QUESTION = 600;

const STEPS: [PrivateStep, string][] = [
  ["facts", "Reading the vault's facts from the chain"],
  ["attest", "Checking NEAR AI's enclaves here, in your browser"],
  ["encrypt", "Encrypting your question to the enclave's key"],
  ["relay", "Sending ciphertext through Bearer's relay"],
  ["verify", "Decrypting the answer and checking its signature"],
];

/**
 * "Ask privately": a question about this vault, with anything the person wants to add ("the seller
 * told me…"), encrypted in this browser to a NEAR AI enclave's key that this browser has just
 * attested. Bearer's server relays ciphertext it can't read. See lib/nearai/private-ask.ts.
 */
export function PrivateAsk({ tokenId, model, disabled }: { tokenId: string; model: string | undefined; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [step, setStep] = useState<PrivateStep | null>(null);
  const ask = useMutation({
    mutationFn: async () => {
      const { askPrivatelyHere } = await import("@/lib/nearai/private-ask-browser");
      return askPrivatelyHere({ tokenId, question, model: model as string, onStep: setStep });
    },
    onSettled: () => setStep(null),
  });
  const r = ask.data;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-accent mt-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium hover:underline">
        <LockKeyhole className="size-3.5" />
        Ask privately, end to end encrypted
      </button>
    );
  }

  return (
    <div className="border-line mt-4 border-t pt-4">
      <p className="inline-flex items-center gap-1.5 text-[14px] font-medium">
        <LockKeyhole className="size-4" />
        Ask privately
      </p>
      <p className="text-fg-2 mt-1 text-[13px] leading-relaxed">
        Ask anything about this vault, and add what you know that others shouldn&apos;t: what the seller told you, what you&apos;d
        pay. Your browser checks NEAR AI&apos;s enclaves itself, then encrypts the question to the enclave&apos;s key. Bearer&apos;s
        server only relays ciphertext: it can&apos;t read your question or the answer.
      </p>
      <label htmlFor={`private-ask-${tokenId}`} className="sr-only">
        Your question
      </label>
      <textarea
        id={`private-ask-${tokenId}`}
        value={question}
        onChange={(e) => setQuestion(e.target.value.slice(0, MAX_QUESTION))}
        rows={3}
        placeholder="The seller says it holds 0.5 ETH and wants 900 USDC. Do the facts back that up?"
        className="border-line-strong bg-surface focus:border-gold mt-2.5 w-full resize-y rounded-control border px-3 py-2 text-[14px] outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2.5">
        <Button size="sm" variant="primary" onClick={() => ask.mutate()} disabled={!question.trim() || !model || disabled || ask.isPending}>
          {ask.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <LockKeyhole className="size-3.5" />}
          {ask.isPending ? "Asking privately…" : "Ask privately"}
        </Button>
        <span className="text-fg-3 tabular text-[12px]">
          {question.length}/{MAX_QUESTION}
        </span>
      </div>
      {disabled ? <p className="text-fg-3 mt-2 text-[12.5px]">This deployment has no NEAR AI key, so its relay can&apos;t pass questions on.</p> : null}

      {ask.isPending ? (
        <ol className="mt-3 flex flex-col gap-1 text-[13px]" aria-live="polite">
          {STEPS.map(([id, label], i) => {
            const at = STEPS.findIndex(([s]) => s === step);
            const done = at > i;
            const now = at === i;
            return (
              <li key={id} className={cn("inline-flex items-center gap-2", done ? "text-fg-2" : now ? "text-fg" : "text-fg-3")}>
                {done ? <Check className="text-ok size-3.5" /> : now ? <Loader2 className="size-3.5 animate-spin" /> : <span className="size-3.5" />}
                {label}
              </li>
            );
          })}
        </ol>
      ) : null}

      {ask.isError ? <p className="text-danger mt-3 text-[13px]">{(ask.error as Error).message}</p> : null}

      {r ? (
        <div className="mt-4">
          {!r.evidence.ok ? (
            <p className="text-danger text-[13.5px] font-medium">The enclaves didn&apos;t pass the checks in your browser, so nothing was sent.</p>
          ) : !r.signature?.ok ? (
            <p className="text-danger text-[13.5px] font-medium">The answer&apos;s signature didn&apos;t verify against the attested key, so it isn&apos;t shown.</p>
          ) : (
            <>
              <p className="text-[15px] leading-relaxed">{r.answer}</p>
              {r.points.length ? (
                <ul className="text-fg-2 mt-2 flex flex-col gap-1 text-[13.5px] leading-relaxed [&>li]:flex [&>li]:gap-2 [&>li]:before:mt-[9px] [&>li]:before:size-1 [&>li]:before:shrink-0 [&>li]:before:rounded-full [&>li]:before:bg-current [&>li]:before:opacity-50 [&>li]:before:content-['']">
                  {r.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : null}
              <p className="text-fg-3 mt-2 text-[12px] leading-relaxed">
                Bearer&apos;s relay saw {r.wire.requestBytes.toLocaleString()} bytes of ciphertext go out and {r.wire.responseBytes.toLocaleString()}{" "}
                come back, and nothing else. Answered by {model} at {new Date(r.at).toLocaleTimeString()}; advice, not a guarantee.
              </p>
            </>
          )}
          <Evidence evidence={r.evidence} signature={r.signature} result={r.evidence.ok ? { ...r.wire, signature: r.signature } : null} />
        </div>
      ) : null}
    </div>
  );
}
