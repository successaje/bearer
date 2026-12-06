import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@bearervault/sdk"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // Internal audit G3: no MIME sniffing anywhere, and the SVG documents served from this origin (a
    // vault's NFT image, its badge) can run nothing and load nothing, so a slip in their escaping
    // could never reach the link keys this origin keeps in web storage.
    const svg = [{ key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; sandbox" }];
    // The pages where a Bearer link's key is used can't be shown inside another site's frame, so no
    // page can disguise their buttons or pose as a wallet around them (G3). They never need a wallet.
    // The rest of the site stays embeddable for wallets with a built-in browser, until we know which
    // ones frame it.
    const noFraming = [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Frame-Options", value: "DENY" },
    ];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/nft/:path*", headers: svg },
      { source: "/badge/:path*", headers: svg },
      { source: "/claim", headers: noFraming },
      { source: "/claim/:path*", headers: noFraming },
      { source: "/v/:id/holders", headers: noFraming },
    ];
  },
  async redirects() {
    // v2 used "cards"; v3 calls them vaults.
    return [
      { source: "/cards", destination: "/vaults", permanent: true },
      { source: "/c/:id", destination: "/v/:id", permanent: true },
    ];
  },
};

export default nextConfig;
