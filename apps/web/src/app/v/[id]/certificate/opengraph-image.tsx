import { vaultPreview } from "@/lib/og/vault-preview";

export const alt = "A printable certificate for a Bearer vault";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return vaultPreview(id, {
    kicker: "BEARER CERTIFICATE",
    title: (no) => `Vault ${no}, on one page.`,
    subtitle: "Its serial, seal and addresses, with a QR code to check it live.",
    missing: "A Bearer certificate.",
  });
}
