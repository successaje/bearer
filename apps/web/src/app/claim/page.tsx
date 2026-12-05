import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { ClaimView } from "@/components/claim/claim-view";

export const metadata: Metadata = pageMeta({
  title: "A Bearer link",
  previewTitle: "Someone sent you a sealed vault",
  description: "A sealed vault sent as a link. Open it to see what it holds, then keep it, pass it on, or break the seal and withdraw. No wallet needed.",
  path: "/claim",
  noindex: true,
});

export default function ClaimPage() {
  return <ClaimView />;
}
