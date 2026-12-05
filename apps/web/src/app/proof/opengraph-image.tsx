import { ChecksArt, previewImage } from "@/lib/og/preview";

export const alt = "Bearer's proof page: every contract checked live";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The proof page's preview: what it checks, from the visitor's browser. */
export default function Image() {
  return previewImage({
    kicker: "PROOF",
    title: "Don't trust this site. Check it.",
    subtitle: "Live checks against NEAR testnet, from your browser, not our server.",
    art: <ChecksArt items={["Contracts locked: no keys", "Code matches its public build", "Every number measured, with sources", "Every threat, with its test"]} />,
  });
}
