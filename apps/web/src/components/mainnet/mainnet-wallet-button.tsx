"use client";

import { DropdownMenu } from "radix-ui";
import { ChevronDown, Copy, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/primitives";
import { connectMainnet, disconnectMainnet, useMainnetWallet } from "@/lib/mainnet/wallet";
import { walletError } from "@/lib/mainnet/sale";

const itemClass =
  "flex h-9 cursor-pointer select-none items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-fg-2 outline-none data-[highlighted]:bg-raised data-[highlighted]:text-fg";

/** Connects the wallet the /mainnet pages sign with. It's never the testnet wallet: see lib/mainnet/wallet.ts. */
export function connectMainnetWithToast() {
  return connectMainnet().catch((e: unknown) => {
    const text = walletError(e);
    if (!/closed the wallet/.test(text)) toast.error(text);
  });
}

/** The header's wallet on /mainnet: a mainnet account, apart from the testnet one the rest of the site uses. */
export function MainnetWalletButton() {
  const { ready, accountId, problem } = useMainnetWallet();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (problem) toast.error(problem);
  }, [problem]);

  if (!ready) return <Skeleton className="h-9 w-40 rounded-full" />;

  if (!accountId) {
    return (
      <Button
        variant="inverse"
        size="sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void connectMainnetWithToast().finally(() => setBusy(false));
        }}
      >
        Connect mainnet wallet
      </Button>
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="inline-flex h-9 items-center gap-2 rounded-full border border-warn/40 bg-surface-2 pr-2.5 pl-1 text-[13.5px] transition-colors hover:bg-raised data-[state=open]:bg-raised">
        <span
          aria-hidden
          className="inline-flex size-7 items-center justify-center rounded-full bg-warn/15 text-[12px] font-semibold text-warn"
        >
          {accountId[0].toUpperCase()}
        </span>
        <span className="max-w-[9.5rem] truncate font-mono text-[13px]">{accountId}</span>
        <ChevronDown className="size-3.5 text-fg-3" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-56 rounded-[12px] border border-line-strong bg-surface-2 p-1 shadow-lifted data-[state=open]:animate-panel-in"
        >
          <DropdownMenu.Label className="px-2.5 pt-2 pb-1.5 text-[12px] text-fg-3">
            Signed in to NEAR mainnet: real money
          </DropdownMenu.Label>
          <DropdownMenu.Item
            className={itemClass}
            onSelect={() => {
              void navigator.clipboard.writeText(accountId).then(() => toast.success("Account copied"));
            }}
          >
            <Copy className="size-4" />
            Copy account
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={itemClass} onSelect={() => void disconnectMainnet()}>
            <LogOut className="size-4" />
            Disconnect
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
