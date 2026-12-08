import { normalizeVaultId, type SealCheck } from "@bearervault/sdk/seal";
import { describe, expect, it } from "vitest";
import { HELD_LIMIT, PROTOCOL_VERSIONS, TOOLS, createHandler, describeCheck } from "./protocol";

function check(id: string, over: Partial<SealCheck> = {}): SealCheck {
  return {
    version: 1,
    vault: id,
    contract: "bearer.testnet",
    network: "testnet",
    chains: ["btc", "evm", "sol"],
    verdict: "pass",
    summary: `Vault No. ${id.padStart(4, "0")} is sealed.`,
    reasons: [],
    exists: true,
    sealed: true,
    signaturesRequested: 0,
    withdrawals: 0,
    holder: { account: "alice.testnet", kind: "account", label: "a NEAR account", locked: null, since: null },
    holdersSoFar: 1,
    contractLocked: true,
    addresses: null,
    contents: [
      { chain: "btc", asset: "BTC", network: "Bitcoin testnet4", address: "tb1q", confirmed: "0.003", pending: "0", confirmedBase: "300000", source: "", explorerUrl: "" },
    ],
    checkedAt: "2026-12-05T00:00:00.000Z",
    sources: { near: "" },
    pageUrl: `https://bearervault.xyz/v/${id}`,
    ...over,
  };
}

function server(held: string[] = []) {
  const calls: { id: string; contents?: boolean }[] = [];
  const h = createHandler({
    checkSeal: async (id, opts) => {
      calls.push({ id, contents: opts?.contents });
      id = normalizeVaultId(id) ?? id; // as checkSeal does
      return id === "1" ? check(id, { verdict: "fail", sealed: false, summary: "It's opened.", reasons: ["It's opened.", "30 signatures."] }) : check(id);
    },
    vaultsHeldBy: async (account) => {
      if (account === "down.testnet") throw new Error("RPC timed out");
      return held;
    },
  });
  const rpc = async (method: string, params?: unknown, id: number | string = 1) => h.handle({ jsonrpc: "2.0", id, method, params }) as Promise<any>;
  return { ...h, rpc, calls };
}

describe("the MCP protocol", () => {
  it("negotiates a version it speaks, and says what it's for", async () => {
    const s = server();
    const r = await s.rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(r.result.protocolVersion).toBe("2025-03-26");
    expect(r.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(r.result.serverInfo.name).toBe("bearer");
    expect(r.result.instructions).toMatch(/call check_vault/);
    expect((await s.rpc("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it("answers pings, ignores notifications, and refuses what it doesn't know", async () => {
    const s = server();
    expect(await s.rpc("ping")).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect(await s.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    expect((await s.rpc("resources/list")).error.code).toBe(-32601);
    expect((await s.handle({ id: 3, method: "ping" }) as any).error.code).toBe(-32600);
    expect(JSON.parse((await s.handleLine("{not json"))!).error.code).toBe(-32700);
    expect(await s.handleLine("   ")).toBeNull();
  });

  it("lists two tools, both read-only", async () => {
    const r = await server().rpc("tools/list");
    expect(r.result.tools.map((t: { name: string }) => t.name)).toEqual(["check_vault", "vaults_held_by"]);
    for (const t of TOOLS) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("checks a vault, with the verdict first and the facts as structured content", async () => {
    const s = server();
    const r = await s.rpc("tools/call", { name: "check_vault", arguments: { vault: "No. 0046" } });
    expect(r.result.isError).toBe(false);
    expect(r.result.structuredContent.verdict).toBe("pass");
    expect(r.result.content[0].text).toMatch(/^PASS: Vault No\. 0046 is sealed\./);
    expect(r.result.content[0].text).toMatch(/0\.003 BTC on Bitcoin testnet4\. Testnet coins have no market value\./);
    expect(JSON.parse(r.result.content[1].text).vault).toBe("46");
    expect(s.calls).toEqual([{ id: "No. 0046", contents: true }]);

    await s.rpc("tools/call", { name: "check_vault", arguments: { vault: 9, contents: false } });
    expect(s.calls[1]).toEqual({ id: "9", contents: false });
  });

  it("puts a failed vault's reasons in the text", async () => {
    const text = describeCheck(check("1", { verdict: "fail", summary: "It's opened.", reasons: ["It's opened.", "30 signatures."] }));
    expect(text.split("\n").slice(0, 2)).toEqual(["FAIL: It's opened.", "- 30 signatures."]);
  });

  it("refuses bad arguments and unknown tools as invalid params", async () => {
    const s = server();
    for (const p of [
      { name: "check_vault", arguments: {} },
      { name: "check_vault", arguments: { vault: "46", contents: "yes" } },
      { name: "vaults_held_by", arguments: { account: "Not An Account!" } },
      { name: "send_vault", arguments: {} },
      { name: "check_vault", arguments: "46" },
    ])
      expect((await s.rpc("tools/call", p)).error.code).toBe(-32602);
    expect(s.calls).toEqual([]);
  });

  it("lists an account's vaults with a light check of each, and says when it couldn't read", async () => {
    const many = Array.from({ length: HELD_LIMIT + 3 }, (_, i) => String(100 - i));
    const s = server(many);
    const r = await s.rpc("tools/call", { name: "vaults_held_by", arguments: { account: "alice.testnet" } });
    expect(r.result.structuredContent.count).toBe(HELD_LIMIT + 3);
    expect(r.result.structuredContent.vaults).toHaveLength(HELD_LIMIT);
    expect(r.result.content[0].text.split("\n")[0]).toBe(`alice.testnet holds ${HELD_LIMIT + 3} vaults; the newest ${HELD_LIMIT}:`);
    expect(s.calls.every((c) => c.contents === false)).toBe(true);

    const none = await server([]).rpc("tools/call", { name: "vaults_held_by", arguments: { account: "bob.testnet" } });
    expect(none.result.content[0].text).toBe("bob.testnet holds no vaults.");

    const down = await server().rpc("tools/call", { name: "vaults_held_by", arguments: { account: "down.testnet" } });
    expect(down.result.isError).toBe(true);
    expect(down.result.content[0].text).toMatch(/RPC timed out/);
  });
});
