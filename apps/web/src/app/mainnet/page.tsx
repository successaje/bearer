import type { Metadata } from "next";
import { MainnetHome } from "@/components/mainnet/mainnet-home";
import { pageMeta } from "@/lib/meta";

export const metadata: Metadata = pageMeta({
  title: "Mainnet",
  description: "Bearer's locked contract on NEAR mainnet, read live: every vault and its seal, and offers to sell one through NEAR Intents. Read-only.",
  path: "/mainnet",
});

export default function MainnetPage() {
  return <MainnetHome />;
}
