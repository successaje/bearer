import { ChecksArt, previewImage } from "@/lib/og/preview";

export const alt = "Bearer for agents: money an agent can check before it takes it";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The agents page's preview: what one tool call tells an agent. */
export default function Image() {
  return previewImage({
    kicker: "FOR AGENTS",
    title: "Money an agent can check first.",
    subtitle: "Bearer's MCP server: one tool call reads the chain before an agent accepts a vault.",
    art: <ChecksArt items={["Sealed", "Signatures ever requested: 0", "Contracts locked", "Offers checked before paying"]} />,
  });
}
