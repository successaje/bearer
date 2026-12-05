import type { Metadata } from "next";
import { X_HANDLE } from "@/lib/config";

/**
 * A page's metadata, with its own title and description in its link preview too. Without this,
 * a page that sets only `title` and `description` previews as the home page: Open Graph and Twitter
 * fields are inherited from the root layout whole, not merged.
 *
 * The preview's image comes from the nearest `opengraph-image` / `twitter-image` file.
 */
export function pageMeta(o: {
  title: string;
  description: string;
  /** The page's path, for its canonical URL; left out for pages whose path names a vault. */
  path?: string;
  /** The preview's title, when it should read differently from the tab's. */
  previewTitle?: string;
  noindex?: boolean;
}): Metadata {
  const full = `${o.previewTitle ?? o.title} · Bearer`;
  return {
    title: o.title,
    description: o.description,
    ...(o.path ? { alternates: { canonical: o.path } } : {}),
    openGraph: { type: "website", siteName: "Bearer", title: full, description: o.description, ...(o.path ? { url: o.path } : {}) },
    twitter: { card: "summary_large_image", site: X_HANDLE, creator: X_HANDLE, title: full, description: o.description },
    ...(o.noindex ? { robots: { index: false } } : {}),
  };
}

/** "46" → "No. 0046", as the cards and pages write a vault's number. */
export const vaultNumber = (id: string) => `No. ${id.padStart(4, "0")}`;
