import { VaultCard, illustration, previewImage } from "@/lib/og/preview";

export const alt = "Create a Bearer vault";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Creating a vault: an illustrative new one. */
export default function Image() {
  return previewImage({
    kicker: "CREATE",
    title: "Make a vault for Bitcoin, ETH and SOL.",
    subtitle: "Name it, pick a finish, and get its own addresses on Bitcoin, Base and Solana.",
    art: <VaultCard vault={illustration("Your vault", "obsidian", "create")} contents={{ btc: 40, evm: 35, sol: 25 }} rotate={-4} />,
  });
}
