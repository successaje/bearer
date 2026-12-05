import type { Metadata } from "next";
import { loadVault } from "@/lib/nft/load";
import { pageMeta, vaultNumber } from "@/lib/meta";
import { readName } from "@/lib/vault/category";
import { connection } from "next/server";
import { Suspense } from "react";
import { VaultDetailSkeleton, VaultDetailView } from "@/components/vault/vault-detail-view";

/** A vault's own title and words in its link preview: its number and name, and what its seal says now. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const vault = await loadVault(id);
  if (!vault) return pageMeta({ title: "Vault", description: "A Bearer vault: what's inside, who can withdraw, its seal and its history." });
  const name = readName(vault.name).title;
  const title = `Vault ${vaultNumber(id)}${name ? ` · ${name}` : ""}`;
  const description =
    vault.state.kind === "opened"
      ? "Opened: its holder can withdraw the coins, and it can never change hands again."
      : "Sealed: no withdrawal was ever signed for it, on any chain. Check the live seal before you accept it.";
  return pageMeta({ title, description, path: `/v/${id}` });
}

/** Marks the page as per-request: its link preview depends on the vault's live state. */
async function PerRequest() {
  await connection();
  return null;
}

export default function VaultPage() {
  return (
    <>
      <Suspense fallback={null}>
        <PerRequest />
      </Suspense>
      <Suspense fallback={<VaultDetailSkeleton />}>
        <VaultDetailView />
      </Suspense>
    </>
  );
}
