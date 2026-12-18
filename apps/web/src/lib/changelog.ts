/**
 * What changed in Bearer, newest first, for /changelog. Written for people, not from commit
 * subjects: one entry per day that shipped something you can see or check, with the commits
 * behind it. Add the newest at the top; the tests check the order and the dates.
 */

export type Area = "Mainnet" | "Agents" | "Security" | "Site" | "Contracts" | "Developers";

export interface ChangelogEntry {
  /** ISO date, UTC. */
  date: string;
  title: string;
  areas: Area[];
  items: string[];
  /** Short hashes in github.com/successaje/bearer. */
  commits: string[];
  /** Where it's shipped, when that isn't the site alone, such as an npm release still to come. */
  note?: string;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-12-18",
    title: "A clearer /mainnet when nothing is for sale",
    areas: ["Mainnet", "Site", "Developers"],
    items: [
      "When no vault is listed, /mainnet says what happens next: a holder's sealed vaults, each with a Sell button once their wallet is connected, the three steps of a sale, and the first trade as proof that it settles.",
      "The draft standard, NEP 671, follows NEAR's new NEP template, ready for its expert reviews.",
    ],
    commits: ["5077f9d"],
  },
  {
    date: "2026-12-16",
    title: "Agents can find vaults for sale, and check them before paying",
    areas: ["Agents", "Mainnet", "Security"],
    items: [
      "Two new read-only tools in Bearer's MCP server on mainnet: list_offers finds the sealed vaults offered for sale through NEAR Intents, cheapest first, and check_offer checks one before anyone pays.",
      "Each offer is checked the way a buyer would: the signed terms, whether it's been used or cancelled, the seller's Intents balance, and the vault's seal and coins. Neither tool signs anything: buying stays a person's step, in their own wallet.",
      "Signature checks are stricter in the SDK's offer check and on each vault's holders page: weak keys are refused outright.",
      "A page for agents, /agents: how to add Bearer's MCP server, its seven tools, and what it won't do. And this changelog.",
      "The daily claims check now reads NEAR through a FastNEAR key: all 74 claims in 15 seconds.",
    ],
    commits: ["e8336be", "8136f01", "27337c7", "ee15951"],
    note: "Ships in @bearervault/mcp 0.4.0 and @bearervault/sdk 0.5.1, next on npm.",
  },
  {
    date: "2026-12-13",
    title: "The daily claims check, steadier",
    areas: ["Developers"],
    items: [
      "Every day, a public workflow checks 74 of the claims Bearer makes against the chains themselves. It now retries patiently when a free endpoint is busy, so its badge reports the chain, not the endpoint's mood.",
    ],
    commits: ["a43df26", "74c1cc5", "6b098c4"],
  },
  {
    date: "2026-12-10",
    title: "Sell and Buy on mainnet",
    areas: ["Mainnet", "Site"],
    items: [
      "Sealed vaults on NEAR mainnet can be sold and bought for USDC on /mainnet, through NEAR Intents, signed in your own wallet.",
      "The vault and the payment settle together in one transaction, or not at all. Up to 10 USDC per offer until an independent audit.",
      "/mainnet and each mainnet vault page now preview as themselves when shared.",
    ],
    commits: ["12abd66", "7014bac", "875190d"],
  },
  {
    date: "2026-12-09",
    title: "Mainnet pages, and a proposed NEAR standard",
    areas: ["Mainnet", "Developers", "Agents"],
    items: [
      "Read-only mainnet pages: /mainnet, and a page for every vault on bearervault.near.",
      "@bearervault/sdk 0.5.0: offers to sell a sealed vault through NEAR Intents, tested against the Verifier's own code. 0.4.0 added mainnet and a time limit on every request.",
      "@bearervault/mcp 0.3.0 checks mainnet vaults too, and is listed in the MCP Registry.",
      "Sealed vaults submitted to NEAR as a draft standard, NEP 671.",
    ],
    commits: ["a8fe729", "f81f90f", "e48ffae", "1682294", "578daf3"],
  },
  {
    date: "2026-12-07",
    title: "On npm, and a guide for wallets",
    areas: ["Developers"],
    items: [
      "@bearervault/sdk and @bearervault/mcp published on npm.",
      "A guide for wallets that want to show a vault's seal, with its code run on testnet.",
    ],
    commits: ["b3a49ba", "f8c0eee", "cd858ef"],
  },
  {
    date: "2026-12-06",
    title: "The first vaults on NEAR mainnet",
    areas: ["Mainnet", "Security"],
    items: [
      "bearervault.near was locked before its first vault existed. Vault No. 1 was handed over sealed holding real ETH on Base, and its new holder withdrew it through NEAR's MPC network.",
      "The first NEAR Intents trade of a Bearer vault: vault No. 2 sold sealed for 0.10 USDC in one settlement.",
      "A security review of the site, SDK and MCP server, and the fixes it led to: pages that use a link's key can't be framed by other sites, paid checks are rate-limited, and new standing payments no longer pay in Bitcoin.",
      "Shared images of a vault show its signature count.",
    ],
    commits: ["d522cee", "7d240df", "5e51e29", "b6e1e2d", "e7b2ce7", "79a523a", "eabd76b"],
  },
  {
    date: "2026-12-05",
    title: "The seal check, for anyone and any agent",
    areas: ["Agents", "Developers", "Site"],
    items: [
      "The seal check: one call answers whether anyone who held a vault before can still take its coins out. In the SDK, as a JSON endpoint, as a live badge, and as an MCP server agents call before accepting a vault.",
      "Agents acting for a testnet account can create a vault, hand it over, or send it as a Bearer link.",
      "Send a vault as a link from your wallet, with a sealed note. Reseal an opened vault's coins into a new sealed vault.",
      "Ask NEAR AI about a vault privately, end to end encrypted. bearervault.xyz, a preview for every shared page, and @bearervault on X.",
    ],
    commits: ["e5bf770", "92cb5fc", "42f8f68", "0e29c50", "6196b28", "4aea9b0", "6d3b55f", "c984d15"],
  },
  {
    date: "2026-12-04",
    title: "Sealed notes, and “Is it safe to accept?”",
    areas: ["Site"],
    items: [
      "Sealed notes: a message inside a Bearer link that only its holder can read.",
      "“Is it safe to accept?”: an attested NEAR AI check before you buy, claim or take a vault.",
      "Card portraits, calendar reminders for switches and schedules, and market sorting by newest, price or what's inside.",
    ],
    commits: ["9e1fa9b", "bf26154", "996954b", "ff6294b", "2614a91"],
  },
  {
    date: "2026-12-02",
    title: "Every card draws its own vault",
    areas: ["Site"],
    items: [
      "Each card's rosette is drawn from the vault's own keys and coloured by what's inside.",
      "Dollar figures say they're at fixed reference prices, and pages of vaults read only what they show.",
    ],
    commits: ["a2477d0", "1392c13", "9c65176"],
  },
  {
    date: "2026-11-29",
    title: "Vault earnings",
    areas: ["Contracts", "Site"],
    items: [
      "Stream NEAR to a vault; whoever holds it claims what's accrued, and the stream passes with the vault. bearer-earn.testnet runs a reproducible build and is locked.",
    ],
    commits: ["6d44b50", "b96ec26", "d28b3cd"],
  },
  {
    date: "2026-11-24",
    title: "/proof checks every contract live",
    areas: ["Site", "Security"],
    items: ["The proof page reads each of Bearer's contracts from the chain in your browser: locked, no keys, and running its public build."],
    commits: ["239eab2"],
  },
  {
    date: "2026-11-18",
    title: "Standing payments and vault names",
    areas: ["Contracts", "Site"],
    items: [
      "Standing payments: a vault that pays a fixed amount every period, and nothing more. bearer-standing.testnet is locked.",
      "Vault names on House of Stake's TLA contracts: a vault's own NEAR account, passed on with the vault.",
      "An attested NEAR AI risk note on loan requests. The site runs on testnet by default.",
    ],
    commits: ["853211f", "a531e6b", "d4d63f3", "2397ce2", "d305ef8", "a79bd7f"],
  },
  {
    date: "2026-11-17",
    title: "Payment links and a fuller history",
    areas: ["Site"],
    items: ["A payment link for each vault, with wallet-ready QR codes. Each vault's history shows its sales, loans, schedules and switches, with their terms."],
    commits: ["9eaf404", "88c9cf8"],
  },
  {
    date: "2026-11-13",
    title: "A holders-only page",
    areas: ["Site"],
    items: ["Each vault gets a page only its holder can open, checked on the server against a signed message."],
    commits: ["7d6a0a7"],
  },
  {
    date: "2026-11-12",
    title: "“If I go quiet”",
    areas: ["Contracts", "Site"],
    items: ["A dead man's switch for a sealed vault: check in, or it goes to the person you chose. bearer-switch.testnet is locked."],
    commits: ["c74b2c8", "ec5e0d6", "c41e712"],
  },
  {
    date: "2026-11-11",
    title: "Borrow against a sealed vault",
    areas: ["Contracts", "Site"],
    items: ["Borrow NEAR against a sealed vault; repay to get it back, or the lender takes it. bearer-lend.testnet is locked."],
    commits: ["883873d", "e76e36d"],
  },
  {
    date: "2026-11-09",
    title: "Live on NEAR testnet",
    areas: ["Site", "Contracts"],
    items: [
      "The site on the real, locked bearer.testnet contract, with a wallet.",
      "Derive any vault's addresses yourself, in your browser. Hand-over mode for giving a vault in person, and a printable bearer certificate.",
      "The proof page, with Bitcoin and Solana withdrawals confirmed on their own chains.",
    ],
    commits: ["c736bdd", "add2cef", "bcf1d74", "c77a6a7"],
  },
  {
    date: "2026-11-08",
    title: "The sealed vault",
    areas: ["Contracts"],
    items: [
      "A NEAR NFT that controls Bitcoin, Base and Solana at its own addresses, through NEAR's MPC network. It changes hands only while sealed, and signs only once opened.",
    ],
    commits: ["8ce50ef", "d7d7ded", "f1d8a26", "c0566f1"],
  },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "16 Dec 2026". */
export function changelogDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
