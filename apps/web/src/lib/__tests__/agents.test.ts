import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_TOOLS, INSTALLS, TOOL_GROUPS } from "@/lib/agents";

// The MCP server's own source: the page may only name tools it really has.
const server = readFileSync(join(__dirname, "../../../../../packages/mcp/src/protocol.ts"), "utf8");
const serverTools = [...server.matchAll(/^\s+name: "([a-z_]+)",$/gm)].map((m) => m[1]);

describe("the agents page", () => {
  it("lists exactly the MCP server's tools", () => {
    expect(serverTools.length).toBeGreaterThan(0);
    expect(AGENT_TOOLS.map((t) => t.name).sort()).toEqual([...serverTools].sort());
  });

  it("puts every tool in a group that exists", () => {
    const groups = new Set(TOOL_GROUPS.map((g) => g.id));
    for (const t of AGENT_TOOLS) expect(groups.has(t.group)).toBe(true);
  });

  it("installs the published package, and acts only for a testnet account", () => {
    for (const i of INSTALLS) expect(i.cmd).toContain("npx -y @bearervault/mcp");
    const acting = INSTALLS.filter((i) => i.cmd.includes("BEARER_ACCOUNT_ID"));
    expect(acting.every((i) => /\.testnet\b/.test(i.cmd) && !i.cmd.includes("mainnet"))).toBe(true);
  });
});
