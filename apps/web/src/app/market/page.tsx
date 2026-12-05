import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { MarketView } from "@/components/market/market-view";

export const metadata: Metadata = pageMeta({ title: "Market", description: "Sealed Bearer vaults for sale on NEAR testnet, held in escrow until they sell.", path: "/market" });

export default function MarketPage() {
  return <MarketView />;
}
