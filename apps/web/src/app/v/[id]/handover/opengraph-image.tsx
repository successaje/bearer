import { vaultPreview } from "@/lib/og/vault-preview";

export const alt = "Handing a Bearer vault over in person";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return vaultPreview(id, {
    kicker: "HAND-OVER",
    title: (no) => `Vault ${no}, handed over in person.`,
    subtitle: "Check the seal on your own phone, then it changes hands in one NEAR transaction.",
    missing: "A vault, handed over in person.",
  });
}
