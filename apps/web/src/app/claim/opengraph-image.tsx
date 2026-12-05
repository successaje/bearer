import { VaultCard, illustration, previewImage } from "@/lib/og/preview";

export const alt = "Someone sent you a sealed Bearer vault";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** A Bearer link's preview. The link's key is after the #, which never reaches a server, so this says nothing about the vault: only what a link is. */
export default function Image() {
  return previewImage({
    kicker: "A BEARER LINK",
    title: "Someone sent you a sealed vault.",
    subtitle: "Open it to see what's inside and check nobody took anything out first. No wallet needed.",
    art: <VaultCard vault={illustration("For you", "champagne", "claim")} contents={{ btc: 60, evm: 25, sol: 15 }} rotate={-4} />,
  });
}
