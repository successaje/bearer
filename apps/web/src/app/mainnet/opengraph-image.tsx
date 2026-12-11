import { VaultCard, illustration, previewImage } from "@/lib/og/preview";

export const alt = "Sealed Bearer vaults on NEAR mainnet, sold for USDC through NEAR Intents";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * The /mainnet preview (its vault pages use it too). Its own file because a page's Open Graph fields
 * replace the root's whole, image included. The card is an illustration holding Base and Solana
 * only: a mainnet vault holds no Bitcoin.
 */
export default function Image() {
  return previewImage({
    kicker: "NEAR MAINNET",
    title: "Sealed vaults, sold for USDC.",
    subtitle: "Through NEAR Intents, signed in your own wallet. Up to 10 USDC per offer.",
    network: "mainnet",
    art: <VaultCard vault={illustration("A gift for Ada", "midnight", "mainnet")} contents={{ evm: 55, sol: 45 }} rotate={-4} />,
  });
}
