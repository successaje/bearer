/**
 * What /agents says about Bearer's MCP server (packages/mcp). The tool names are checked against
 * the server's own source in the tests, so this page can't list a tool the server doesn't have.
 */

export type ToolGroup = "check" | "shop" | "act";

export interface AgentTool {
  name: string;
  group: ToolGroup;
  what: string;
}

export const AGENT_TOOLS: AgentTool[] = [
  {
    name: "check_vault",
    group: "check",
    what: "Whether the vault is sealed, how many withdrawal signatures were ever requested (0 means none, on any chain, ever), who holds it and why, whether the contracts are locked, and the coins at its addresses. Returns pass, caution or fail, with the reasons in plain words.",
  },
  { name: "vaults_held_by", group: "check", what: "The vaults a NEAR account holds now, newest first, each with its seal check. How an agent finds the vault someone just sent it." },
  {
    name: "list_offers",
    group: "shop",
    what: "The sealed vaults offered for sale through NEAR Intents, cheapest first, each checked as a buyer would: the signed terms, whether the offer was used or cancelled, the seller's Intents balance, and the vault's seal and coins.",
  },
  {
    name: "check_offer",
    group: "shop",
    what: "One offer, by vault number or as the JSON a seller gave you: buyable or not, every problem in plain words, and what the buyer pays with the Verifier's fee.",
  },
  { name: "create_vault", group: "act", what: "Mints a sealed vault held by the agent's testnet account, and returns its Bitcoin, Base and Solana addresses." },
  { name: "transfer_vault", group: "act", what: "Hands a sealed vault to another NEAR account, and returns the receiver's seal check. Refused before signing if the vault is opened." },
  { name: "send_as_link", group: "act", what: "Puts a sealed vault into a Bearer link for someone with no NEAR account. The link is the vault: given privately, never posted." },
];

export const TOOL_GROUPS: { id: ToolGroup; title: string; when: string; note?: string }[] = [
  { id: "check", title: "Check before accepting", when: "Testnet by default, or mainnet. Read-only." },
  { id: "shop", title: "Find vaults for sale", when: "Mainnet only. Read-only: buying stays a person's step, in their own wallet.", note: "In @bearervault/mcp 0.4.0, next on npm." },
  { id: "act", title: "Act for a testnet account", when: "Only when the server is given a NEAR testnet account. Never on mainnet." },
];

export const INSTALLS: { label: string; cmd: string }[] = [
  { label: "Check testnet vaults, read-only", cmd: "claude mcp add bearer -- npx -y @bearervault/mcp" },
  { label: "Check mainnet vaults and offers, read-only", cmd: "claude mcp add bearer -e BEARER_NETWORK=mainnet -- npx -y @bearervault/mcp" },
  { label: "Act for a testnet account whose key near-cli saved", cmd: "claude mcp add bearer -e BEARER_ACCOUNT_ID=you.testnet -- npx -y @bearervault/mcp" },
];
