import { VaultCard, illustration, previewImage } from "@/lib/og/preview";
import { MARKET_CONTRACT } from "@/lib/config";

export const alt = "Sealed Bearer vaults for sale";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The market's preview: an illustrative vault, banded as the market holds it. */
export default function Image() {
  return previewImage({
    kicker: "MARKET",
    title: "Sealed vaults for sale.",
    subtitle: "Native Bitcoin, ETH and SOL, sold from escrow. The buyer gets the vault before the seller is paid.",
    art: <VaultCard vault={illustration("Tournament prize", "midnight", "market", MARKET_CONTRACT ?? "")} contents={{ sol: 60, evm: 25, btc: 15 }} rotate={-4} />,
  });
}
