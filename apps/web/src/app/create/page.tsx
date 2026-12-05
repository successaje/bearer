import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { CreateView } from "@/components/vault/create-view";

export const metadata: Metadata = pageMeta({ title: "Create a vault", description: "Create a sealed Bearer vault with its own Bitcoin, Base and Solana addresses.", path: "/create" });

export default function CreatePage() {
  return <CreateView />;
}
