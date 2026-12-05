import { VaultCard, illustration, previewImage } from "@/lib/og/preview";
import { LEND_CONTRACT } from "@/lib/config";

export const alt = "Borrow against a sealed Bearer vault";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Lending's preview: an illustrative vault, banded as pledged. */
export default function Image() {
  return previewImage({
    kicker: "LEND",
    title: "Borrow against a sealed vault.",
    subtitle: "Get NEAR without selling it. It waits in escrow, sealed, until you repay or the lender takes it.",
    art: <VaultCard vault={illustration("Savings", "graphite", "lend", LEND_CONTRACT ?? "")} contents={{ btc: 70, evm: 30 }} rotate={-4} />,
  });
}
