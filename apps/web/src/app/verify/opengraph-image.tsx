import { SealArt, previewImage } from "@/lib/og/preview";

export const alt = "Verify any Bearer vault";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Verifying a vault. */
export default function Image() {
  return previewImage({
    kicker: "VERIFY",
    title: "Check a vault before you take it.",
    subtitle: "Sealed or opened, every signature, who holds it and what's inside, live from the chains. No wallet needed.",
    art: <SealArt />,
  });
}
