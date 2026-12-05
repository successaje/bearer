import { vaultPreview } from "@/lib/og/vault-preview";

export const alt = "A payment request for a Bearer vault";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return vaultPreview(id, {
    kicker: "PAY INTO A VAULT",
    title: (no) => `Pay into vault ${no}.`,
    subtitle: "Bitcoin testnet4, Base Sepolia or Solana devnet. Whatever you send belongs to whoever holds the vault.",
    missing: "Pay into a Bearer vault.",
  });
}
