import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { MyVaultsView } from "@/components/vault/my-vaults-view";

export const metadata: Metadata = pageMeta({ title: "My vaults", description: "The Bearer vaults you hold on NEAR testnet.", path: "/vaults" });

export default function MyVaultsPage() {
  return <MyVaultsView />;
}
