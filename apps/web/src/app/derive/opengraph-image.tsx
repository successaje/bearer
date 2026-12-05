import { SealArt, previewImage } from "@/lib/og/preview";

export const alt = "Derive a Bearer vault's addresses yourself";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Deriving a vault's addresses. */
export default function Image() {
  return previewImage({
    kicker: "DERIVE",
    title: "Recompute a vault's addresses yourself.",
    subtitle: "From NEAR's MPC root keys, in your browser, then compare them with the contract's.",
    art: <SealArt />,
  });
}
