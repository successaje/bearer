"use client";

import type { ChainObservation, VaultView } from "@bearervault/sdk";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, Loader2, LockKeyhole, Send, Share2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { linkBalance, linkUrl, linkWallet, parseLinkKey, type LinkKey } from "@/lib/vault/bearer-link";
import { errorCopy } from "@/lib/vault/errors";
import { CHAIN_META, formatAmount, formatNear, formatUsd, vaultNumber } from "@/lib/vault/format";
import { observedUsd } from "@/lib/vault/report";
import { fetchSealedNote, MAX_NOTE } from "@/lib/vault/sealed-note";
import {
  clearPendingSend,
  LINK_NEAR,
  moveVaultIntoLink,
  NOTE_NEAR,
  savePendingSend,
  stillWith,
  writeLinkNote,
  type PendingSend,
} from "@/lib/vault/send-link";
import { track } from "@/lib/usage/track";
import { sendWithWallet } from "@/lib/vault/wallet-bridge";
import { ReviewBlock } from "./transfer-sheet";
import { VaultCard } from "./vault-card";

const NEAR = 10n ** 24n;
/** Left behind when NEAR comes back from a link that never got the vault: the transfer's own fee. */
const SWEEP_MARGIN = NEAR / 100n;

/**
 * "Send as a link" (lib/vault/send-link.ts): the holder saves a new private link, then their wallet
 * moves the vault into it, with NEAR for the holder's fees and an optional sealed note. The link is
 * kept in this browser from the moment the sheet opens until Done, so the sheet can be reopened to
 * finish a send that a wallet redirect, a reload or an error stopped.
 */
export function SendLinkSheet({
  open,
  onOpenChange,
  vault,
  observations,
  pending,
  signer,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault: VaultView;
  observations: ChainObservation[] | undefined;
  pending: PendingSend;
  /** The connected wallet, if it holds the vault; null when it can't sign the send. */
  signer: string | null;
  /** The send is finished, or cancelled: this browser has forgotten the link. */
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const key = parseLinkKey(pending.seed) as LinkKey;
  const url = linkUrl(key);
  const moved = vault.owner_id === key.accountId;
  const [note, setNote] = useState(pending.note);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<"send" | "note" | "cancel" | null>(null);
  const balance = useQuery({ queryKey: ["link-balance", key.accountId], queryFn: () => linkBalance(key.accountId, "optimistic") });
  const sealedNote = useQuery({
    queryKey: ["sealed-note", key.accountId, vault.token_id],
    queryFn: () => fetchSealedNote(key.accountId, vault.token_id),
    enabled: moved && !!pending.note,
  });
  const funded = !!balance.data;
  const withNote = !!note.trim();

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["vaults"] });
    void qc.invalidateQueries({ queryKey: ["vault"] });
    void qc.invalidateQueries({ queryKey: ["link-balance"] });
    void qc.invalidateQueries({ queryKey: ["sealed-note", key.accountId] });
    void qc.invalidateQueries({ queryKey: ["activity"] });
  };

  async function send() {
    if (!signer) return;
    // The note is kept with the link before the wallet opens, in case the wallet redirects.
    const p = { ...pending, note: note.trim() };
    if (!savePendingSend(p)) return toast.error("This browser won't keep the link, so sending from here could lose the vault.");
    setBusy("send");
    try {
      await moveVaultIntoLink({ tokenId: vault.token_id, from: signer, key, withNote: !!p.note }, sendWithWallet);
      track("link_sent");
      refresh();
      if (p.note) await sealInto(p.note);
    } catch (e) {
      toast.error("It wasn't sent", { description: errorCopy(e) });
    } finally {
      refresh();
      setBusy(null);
    }
  }

  async function sealInto(text: string) {
    setBusy("note");
    try {
      await writeLinkNote(key, vault.token_id, text);
    } catch (e) {
      toast.error("The vault is in the link, but the note wasn't sealed", { description: errorCopy(e) });
    } finally {
      void qc.invalidateQueries({ queryKey: ["sealed-note", key.accountId] });
      setBusy(null);
    }
  }

  /** Before the vault moves: forget the link, and bring back any NEAR that already reached it. */
  async function cancel() {
    setBusy("cancel");
    try {
      // Read the chain, not this page: a send that reported an error may still be landing (internal audit G1).
      if (!(await stillWith(vault.token_id, pending.from))) {
        refresh();
        return toast.error("The vault may be moving into the link", { description: "Its key is kept here. Check again in a moment." });
      }
      const b = await linkBalance(key.accountId, "optimistic");
      if (b && b.spendable > SWEEP_MARGIN) await linkWallet(key).transfer(pending.from, b.spendable - SWEEP_MARGIN);
      clearPendingSend(vault.token_id);
      refresh();
      onDone();
    } catch (e) {
      toast.error("Couldn't cancel", { description: errorCopy(e) });
    } finally {
      setBusy(null);
    }
  }

  function close(o: boolean) {
    if (busy) return;
    // Nothing has moved and nothing was sent to the link: there's nothing to keep, once the chain
    // agrees that the vault is still with the sender (internal audit G1).
    if (!o && !moved && !funded && !balance.isPending) {
      onOpenChange(o);
      void stillWith(vault.token_id, pending.from).then((still) => {
        if (!still) return;
        clearPendingSend(vault.token_id);
        onDone();
      });
      return;
    }
    onOpenChange(o);
  }

  const copy = () =>
    void navigator.clipboard
      .writeText(url)
      .then(() => {
        setSaved(true);
        toast.success("Link copied. Anyone who has it can take the vault.");
      })
      .catch(() => toast.error("Couldn't copy the link."));

  const share = () =>
    void navigator
      .share({ title: `A sealed vault, ${vaultNumber(vault.token_id)}`, text: "A Bearer vault for you. Open the link to see what's inside and check the seal.", url })
      .catch(() => undefined);

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const noteOnChain = !!sealedNote.data;

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent
        title={moved ? "Sent to the link" : "Send as a link"}
        description={
          moved
            ? undefined
            : "Put the vault in a private link you can send in any message. Whoever opens it holds the vault, with no wallet or account."
        }
      >
        {moved ? (
          <div className="flex flex-col gap-5" aria-live="polite">
            <div className="mx-auto w-[240px] animate-card-flip">
              <VaultCard vault={vault} flippable={false} />
            </div>
            <div className="text-center">
              <p className="text-[20px] font-semibold tracking-[-0.02em]">Vault {vaultNumber(vault.token_id)} is in the link</p>
              <p className="mx-auto mt-2 max-w-[340px] text-[14.5px] leading-relaxed text-fg-2">
                Send the link to whoever it&apos;s for, privately: anyone who has it can take the vault. Still sealed, and nothing moved on Bitcoin, Base
                or Solana.
              </p>
            </div>
            <LinkBox url={url} saved={saved} onCopy={copy} />
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {canShare ? (
                <Button onClick={share}>
                  <Share2 className="size-4" />
                  Share…
                </Button>
              ) : null}
            </div>
            <div className="mx-auto rounded-[14px] bg-white p-3">
              <QRCodeSVG value={url} size={152} level="M" marginSize={0} role="img" aria-label="QR code of the link" />
            </div>
            {pending.note ? (
              <p className={cn("inline-flex items-center justify-center gap-1.5 text-[13.5px]", noteOnChain ? "text-fg-2" : "text-fg-3")}>
                <LockKeyhole className="size-3.5" />
                {busy === "note"
                  ? "Sealing the note into the link…"
                  : noteOnChain
                    ? "Sealed note saved in the link. Only its holder can read it."
                    : sealedNote.isPending
                      ? "Checking the note…"
                      : "The note isn't in the link yet."}
                {!noteOnChain && !sealedNote.isPending && busy === null ? (
                  <button type="button" onClick={() => void sealInto(pending.note)} className="font-medium text-accent hover:underline">
                    Seal it now
                  </button>
                ) : null}
              </p>
            ) : null}
            <Button
              variant="primary"
              size="lg"
              disabled={busy !== null}
              onClick={() => {
                clearPendingSend(vault.token_id);
                onDone();
              }}
            >
              Done
            </Button>
            <p className="text-center text-[12.5px] leading-relaxed text-fg-3">
              This browser keeps the link until you press Done. After that, the link you sent is the only copy.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">The link</p>
                <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
                  Made in this browser. Its key is after the <span className="font-mono">#</span>, which browsers never send to a server, so Bearer never
                  sees it.
                </p>
              </div>
              <div className="shrink-0 rounded-[10px] bg-white p-2">
                <QRCodeSVG value={url} size={84} level="M" marginSize={0} role="img" aria-label="QR code of the link" />
              </div>
            </div>
            <LinkBox url={url} saved={saved} onCopy={copy} />

            <div>
              <label className="block text-[14px] font-medium" htmlFor="send-link-note">
                A sealed note, for whoever opens it <span className="font-normal text-fg-3">(optional)</span>
              </label>
              <textarea
                id="send-link-note"
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE))}
                rows={3}
                placeholder="Happy 18th. This was always yours."
                className="mt-1.5 w-full resize-y rounded-control border border-line-strong bg-bg px-3 py-2 text-[14px] outline-none focus:border-gold"
              />
              <p className="mt-1 flex justify-between gap-3 text-[12px] text-fg-3">
                <span>Encrypted in this browser with the link&apos;s key. Only whoever opens the link can read it; not us, not anyone reading the chain.</span>
                <span className="tabular shrink-0">
                  {note.length}/{MAX_NOTE}
                </span>
              </p>
            </div>

            <ReviewBlock title="Changing hands" tone="gold">
              <li>The vault goes to the link&apos;s own NEAR account. Whoever opens the link holds it: they can keep it, pass it on, or break the seal.</li>
              <li>
                Inside now:{" "}
                {observations
                  ? observations
                      .filter((o) => o.confirmed !== "0")
                      .map((o) => `${formatAmount(o.chain, o.confirmed)} ${CHAIN_META[o.chain].unit}`)
                      .join(" · ") || "nothing confirmed yet"
                  : "checking…"}{" "}
                <span className="text-fg-3">({formatUsd(observedUsd(observations))} est.)</span>
              </li>
            </ReviewBlock>

            <ReviewBlock title="Going with it" tone="neutral">
              <li>
                {formatNear(funded ? (balance.data?.yocto ?? LINK_NEAR) : LINK_NEAR + (withNote ? NOTE_NEAR : 0n))} from your wallet, for the
                holder&apos;s fees{withNote && !funded ? " and the note" : ""}: enough to break the seal and withdraw on every chain, or pass it on
                {funded ? " (already in the link)" : ""}
              </li>
              <li>No coins move on Bitcoin, Base or Solana; the addresses stay the same</li>
            </ReviewBlock>

            <ReviewBlock title="After this" tone="danger">
              <li>Anyone with the link can take the vault. Send it only to the person it&apos;s for.</li>
              <li>You can&apos;t take it back, unless you open the link yourself.</li>
              <li>If every copy of the link is lost, so is the vault. Nobody can recover it, us included.</li>
            </ReviewBlock>

            <label className="flex cursor-pointer items-start gap-2.5 text-[14px]">
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1 size-4 accent-[var(--color-gold)]" />
              I&apos;ve copied the link. If every copy is lost, nobody can get the vault back.
            </label>

            <div className="flex flex-col gap-2.5">
              <Button variant="primary" size="lg" disabled={!saved || !signer || !vault.keys || busy !== null} onClick={() => void send()}>
                {busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                {busy === "send" ? "Confirm in your wallet…" : "Send it to the link"}
              </Button>
              <Button variant="ghost" onClick={() => void cancel()} disabled={busy !== null}>
                {busy === "cancel" ? <Loader2 className="size-4 animate-spin" /> : null}
                Cancel
              </Button>
            </div>
            <p className="text-center text-[12.5px] leading-relaxed text-fg-3">
              {signer
                ? funded
                  ? "One transaction in your wallet: the vault, to the link."
                  : "One approval in your wallet, two transactions: NEAR to the link, then the vault."
                : `Sign in with the wallet that holds vault ${vaultNumber(vault.token_id)} to send it.`}
            </p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function LinkBox({ url, saved, onCopy }: { url: string; saved: boolean; onCopy: () => void }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-control border border-line-strong bg-bg px-3 py-2">
      <Link2 aria-hidden className="size-4 shrink-0 text-fg-3" />
      <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg-2">{url}</span>
      <Button size="sm" onClick={onCopy}>
        {saved ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {saved ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
