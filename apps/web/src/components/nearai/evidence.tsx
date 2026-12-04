"use client";

import { Check as CheckIcon, Cpu, X } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import type { Check, ModelEvidence, SignatureCheck } from "@/lib/nearai/types";
import { cn } from "@/lib/utils";

/**
 * The proof behind an answer from NEAR AI's enclaves: each attestation check, the reply's signature,
 * and the raw evidence to check by hand. Shared by the loan risk note and "Is it safe to accept?".
 */

type AttestedBytes = { requestHash: string; responseHash: string; chatId: string | null; signature: SignatureCheck | null };

export function Row({ c }: { c: Pick<Check, "ok" | "label" | "detail"> }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5">
      <span
        aria-hidden
        className={cn(
          "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full",
          c.ok ? "bg-ok/15 text-ok" : "bg-danger/10 text-danger",
        )}
      >
        {c.ok ? <CheckIcon className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 text-[13px] leading-relaxed">
        <span className="font-medium">{c.label}.</span>{" "}
        <span className="text-fg-2 [overflow-wrap:anywhere]">{c.detail}</span>
        <span className="sr-only">{c.ok ? " Passed." : " Failed."}</span>
      </span>
    </li>
  );
}

export function Evidence({
  evidence,
  signature,
  result,
}: {
  evidence: ModelEvidence;
  signature: SignatureCheck | null;
  /** The answer's bytes and hashes, when the model was asked; null for an enclave check alone. */
  result: AttestedBytes | null;
}) {
  const passed = evidence.ok && (!result || signature?.ok === true);
  return (
    <div className="border-line mt-4 border-t pt-3">
      <p className={cn("inline-flex items-center gap-2 text-[13.5px] font-medium", passed ? "text-ok" : "text-danger")}>
        <Cpu aria-hidden className="size-4" />
        {passed
          ? `${evidence.instances} enclave${evidence.instances === 1 ? "" : "s"} of ${evidence.model} attested, checked here ${new Date(evidence.checkedAt).toLocaleTimeString()}`
          : "Not verified"}
      </p>
      <ul className="mt-1.5">
        {evidence.checks.map((c) => (
          <Row key={c.id} c={c} />
        ))}
        {result && evidence.ok ? (
          <Row
            c={
              signature
                ? { ok: signature.ok, label: "Signed in the enclave", detail: signature.detail }
                : { ok: false, label: "Signed in the enclave", detail: "NEAR AI returned no signature for this reply." }
            }
          />
        ) : null}
      </ul>
      <details className="text-fg-2 mt-2 text-[12.5px]">
        <summary className="text-accent cursor-pointer">The evidence, to check yourself</summary>
        <dl className="[&_dt]:text-fg-3 mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono text-[12px] [&_dd]:[overflow-wrap:anywhere]">
          <dt>model</dt>
          <dd>{evidence.model}</dd>
          <dt>nonce</dt>
          <dd>{evidence.nonce}</dd>
          <dt>signer</dt>
          <dd>{evidence.signingAddress ?? "none"}</dd>
          {evidence.composes.map((c) => (
            <Pair key={c.sha256 ?? "none"} k="compose" v={`${c.name ?? "unnamed"} ${c.sha256 ?? ""}`} />
          ))}
          {result ? (
            <>
              <dt>request</dt>
              <dd>sha256 {result.requestHash}</dd>
              <dt>reply</dt>
              <dd>sha256 {result.responseHash}</dd>
              <dt>chat id</dt>
              <dd>{result.chatId ?? "none"}</dd>
              {signature ? (
                <>
                  <dt>signed</dt>
                  <dd>{signature.text}</dd>
                  <dt>signature</dt>
                  <dd>{signature.signature}</dd>
                </>
              ) : null}
            </>
          ) : null}
        </dl>
        <p className="mt-2 leading-relaxed">
          The request and reply bytes are in the copy below: hash them with SHA-256 and the result must be the signed
          text; the signature must recover (EIP-191) to the signer, which each Intel quote binds next to the nonce.
          Quotes check against Intel&apos;s certification service, and GPU evidence against NVIDIA&apos;s
          (docs.near.ai/cloud/verification).
        </p>
        <div className="mt-2">
          <CopyButton value={JSON.stringify(result ?? evidence, null, 2)} label="Copy the evidence as JSON" size="sm" />
        </div>
      </details>
    </div>
  );
}

function Pair({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}
