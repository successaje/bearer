import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { LendView } from "@/components/lend/lend-view";

export const metadata: Metadata = pageMeta({ title: "Lend", description: "Borrow NEAR against a sealed Bearer vault on testnet. The vault is held in escrow until the loan is repaid or the lender takes it.", path: "/lend" });

export default function LendPage() {
  return <LendView />;
}
