import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { AccountView } from "@/components/account/account-view";

export const metadata: Metadata = pageMeta({ title: "Your account", description: "What you've listed and sold on Bearer, what you've been paid, and the vaults handed or scheduled to you.", path: "/account", noindex: true });

export default function AccountPage() {
  return <AccountView />;
}
