import type { Metadata } from "next";
import { Suspense } from "react";
import { MainnetVault } from "@/components/mainnet/mainnet-vault";
import { Skeleton } from "@/components/ui/primitives";
import { pageMeta } from "@/lib/meta";

export const metadata: Metadata = pageMeta({
  title: "Mainnet vault",
  description: "A Bearer vault on NEAR mainnet, read live: its seal, what's inside on Base and Solana, who has held it, and selling or buying it through NEAR Intents.",
});

export default function MainnetVaultPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto mt-10 h-96 max-w-[1000px] rounded-panel" />}>
      <MainnetVault />
    </Suspense>
  );
}
