import { ChecksArt, previewImage } from "@/lib/og/preview";
import { CHANGELOG, changelogDate } from "@/lib/changelog";

export const alt = "Bearer's changelog: what's new, newest first";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The changelog's preview: the date of its newest entry, and a few highlights short enough for the art. */
export default function Image() {
  const latest = CHANGELOG[0];
  return previewImage({
    kicker: "CHANGELOG",
    title: "What's new in Bearer.",
    subtitle: `Latest: ${changelogDate(latest.date)}. Every change, the day it shipped, and its commits.`,
    art: <ChecksArt items={["Agents check offers first", "Sell and Buy on mainnet", "First vaults on mainnet", "A draft NEAR standard"]} />,
  });
}
