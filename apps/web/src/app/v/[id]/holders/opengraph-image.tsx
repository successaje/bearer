import { vaultPreview } from "@/lib/og/vault-preview";

export const alt = "A page only a Bearer vault's holder can open";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return vaultPreview(id, {
    kicker: "HOLDERS ONLY",
    title: (no) => `Vault ${no}: holders only.`,
    subtitle: "Sign with your wallet, and the server checks on NEAR that you hold the vault right now.",
    missing: "Only its holder gets in.",
  });
}
