import { FanArt, previewImage } from "@/lib/og/preview";

export const alt = "Try a real Bearer vault in six steps";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The tour's preview. */
export default function Image() {
  return previewImage({
    kicker: "TRY IT",
    title: "A real vault, in six steps.",
    subtitle: "What's inside, receiving it as a link, and why the last owner can't take it back. No wallet needed.",
    art: <FanArt />,
  });
}
