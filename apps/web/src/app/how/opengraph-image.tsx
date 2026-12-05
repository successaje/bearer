import { SealPairArt, previewImage } from "@/lib/og/preview";

export const alt = "How a Bearer vault works: sealed, then opened";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** How it works: the one rule, as two seals. */
export default function Image() {
  return previewImage({
    kicker: "HOW IT WORKS",
    title: "Sealed, it moves. Opened, it never does.",
    subtitle: "The rule behind a Bearer vault, why the last owner can't take the coins back, and what you're trusting.",
    textWidth: 500,
    art: <SealPairArt />,
  });
}
