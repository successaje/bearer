import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nearSecretKey, newLinkKey } from "@bearervault/sdk/link";
import type { SealCheck } from "@bearervault/sdk/seal";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOOLS, WRITE_TOOLS, createHandler, type Writer } from "./protocol";
import { assertTestnetRpc, createWriter, loadSigner } from "./writer";

const ME = "agent.testnet";

/** Vault 7: sealed, held by the agent. 8: opened, held by it. 9: sealed, someone else's. */
function check(id: string, holder = ME): SealCheck {
  const opened = id === "8";
  return {
    version: 1,
    vault: id,
    contract: "bearer.testnet",
    network: "testnet",
    chains: ["btc", "evm", "sol"],
    verdict: opened ? "fail" : "pass",
    summary: opened ? "It's opened." : "Sealed.",
    reasons: [],
    exists: id !== "404",
    sealed: !opened,
    signaturesRequested: opened ? 3 : 0,
    withdrawals: 0,
    holder: { account: id === "9" ? "carol.testnet" : holder, kind: "account", label: "a NEAR account", locked: null, since: null },
    holdersSoFar: 1,
    contractLocked: true,
    addresses: null,
    contents: null,
    checkedAt: "2026-12-05T00:00:00.000Z",
    sources: { near: "" },
    pageUrl: `https://bearervault.xyz/v/${id}`,
  };
}

function server(opts: { fail?: boolean } = {}) {
  const sent: string[] = [];
  let holder7 = ME;
  const writer: Writer = {
    accountId: ME,
    accountExists: async (id) => id !== "ghost.testnet",
    createVault: async ({ name, finish }) => {
      sent.push(`create ${name ?? "-"} ${finish}`);
      return { tokenId: "59", btc: "tb1qx", evm: "0xabc", sol: "Sol59", txHashes: ["T1"] };
    },
    transfer: async (id, to) => {
      if (opts.fail) throw new Error("RPC timed out");
      sent.push(`transfer ${id} ${to}`);
      holder7 = to;
      return { txHashes: ["T2"] };
    },
    sendAsLink: async (id) => {
      sent.push(`link ${id}`);
      return { link: "https://bearervault.xyz/claim#SEED", linkAccount: "ab".repeat(32), keyFile: "/k.json", txHashes: ["T3", "T4"] };
    },
  };
  const h = createHandler({ checkSeal: async (id) => check(id, id === "7" ? holder7 : ME), vaultsHeldBy: async () => [], writer });
  const call = async (name: string, args: object) => ((await h.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })) as any);
  return { h, call, sent };
}

describe("the write tools", () => {
  it("exist only when the server acts for an account, and say they give things away", async () => {
    const readOnly = createHandler({ checkSeal: async (id) => check(id), vaultsHeldBy: async () => [] });
    expect(((await readOnly.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })) as any).result.tools).toHaveLength(TOOLS.length);
    const refused = (await readOnly.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "transfer_vault", arguments: { vault: "7", receiver: "bob.testnet" } } })) as any;
    expect(refused.error.code).toBe(-32602);

    const { h } = server();
    const list = ((await h.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })) as any).result.tools;
    expect(list.map((t: { name: string }) => t.name)).toEqual(["check_vault", "vaults_held_by", "create_vault", "transfer_vault", "send_as_link"]);
    for (const t of WRITE_TOOLS) expect(t.annotations.readOnlyHint).toBe(false);
    expect(WRITE_TOOLS.find((t) => t.name === "send_as_link")?.description).toMatch(/The link IS the vault/);
    const init = ((await h.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })) as any).result;
    expect(init.instructions).toMatch(/acts for agent\.testnet/);
  });

  it("creates a vault, checking the name and finish first", async () => {
    const { call, sent } = server();
    const r = await call("create_vault", { name: " Prize for round 3 ", finish: "sage" });
    expect(r.result.isError).toBe(false);
    expect(r.result.structuredContent).toMatchObject({ vault: "59", holder: ME, sealed: true, signaturesRequested: 0, addresses: { evm: "0xabc" } });
    expect(sent).toEqual(["create Prize for round 3 sage"]);
    expect((await call("create_vault", { name: "x".repeat(33) })).error.code).toBe(-32602);
    expect((await call("create_vault", { finish: "gold" })).error.code).toBe(-32602);
    await call("create_vault", {});
    expect(sent[1]).toBe("create - obsidian");
  });

  it("hands over only a sealed vault the account holds, to an account that exists", async () => {
    const { call, sent } = server();
    const no = async (args: object, why: RegExp) => {
      const r = await call("transfer_vault", args);
      expect(r.result.isError).toBe(true);
      expect(r.result.content[0].text).toMatch(why);
    };
    await no({ vault: "8", receiver: "bob.testnet" }, /opened, and an opened vault can never change hands/);
    await no({ vault: "9", receiver: "bob.testnet" }, /doesn't hold vault No\. 0009; carol\.testnet does/);
    await no({ vault: "404", receiver: "bob.testnet" }, /There's no vault No\. 0404/);
    await no({ vault: "7", receiver: "ghost.testnet" }, /doesn't exist on NEAR testnet/);
    await no({ vault: "7", receiver: ME }, /already holds it/);
    expect(sent).toEqual([]);
    expect((await call("transfer_vault", { vault: "7", receiver: "not an account" })).error.code).toBe(-32602);

    const r = await call("transfer_vault", { vault: "No. 0007", receiver: "bob.testnet" });
    expect(sent).toEqual(["transfer 7 bob.testnet"]);
    expect(r.result.structuredContent).toMatchObject({ vault: "7", to: "bob.testnet", holder: "bob.testnet", sealed: true, signaturesRequested: 0, verdict: "pass" });
    expect(r.result.content[0].text).toMatch(/Handed vault No\. 0007 to bob\.testnet/);
  });

  it("returns a link with the warning that it is the vault, and refuses what it can't send", async () => {
    const { call, sent } = server();
    expect((await call("send_as_link", { vault: "8" })).result.isError).toBe(true);
    const r = await call("send_as_link", { vault: "7" });
    expect(sent).toEqual(["link 7"]);
    expect(r.result.structuredContent).toMatchObject({ vault: "7", linkAccount: "ab".repeat(32), keySavedAt: "/k.json" });
    // The link is the vault's key: once, in the text the agent reads, and nowhere else (internal audit G5).
    expect(JSON.stringify(r.result).split("claim#SEED")).toHaveLength(2);
    expect(r.result.structuredContent).not.toHaveProperty("link");
    expect(r.result.content[0].text).toMatch(/This link is the vault\. Give it only to the person it's for/);
  });

  it("reports a failed write as a tool error the agent can read", async () => {
    const r = await server({ fail: true }).call("transfer_vault", { vault: "7", receiver: "bob.testnet" });
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/transfer_vault failed: RPC timed out\. Check the vault/);
  });
});

describe("the signer", () => {
  it("is off without BEARER_ACCOUNT_ID, and reads the key from the environment or near-cli's file", () => {
    const dir = mkdtempSync(join(tmpdir(), "bearer-mcp-"));
    const key = newLinkKey();
    expect(loadSigner({}, dir)).toBeNull();
    expect(loadSigner({ BEARER_ACCOUNT_ID: ME, BEARER_PRIVATE_KEY: nearSecretKey(key) }, dir)?.key.accountId).toBe(ME);
    writeFileSync(join(dir, `${ME}.json`), JSON.stringify({ account_id: ME, private_key: nearSecretKey(key) }));
    const s = loadSigner({ BEARER_ACCOUNT_ID: ME }, dir);
    expect(s?.accountId).toBe(ME);
    expect(Buffer.from(s!.key.publicKey).equals(Buffer.from(key.publicKey))).toBe(true);
    expect(() => loadSigner({ BEARER_ACCOUNT_ID: "nobody.testnet" }, dir)).toThrow(/no key file/);
    expect(() => loadSigner({ BEARER_ACCOUNT_ID: ME, BEARER_PRIVATE_KEY: "nonsense" }, dir)).toThrow(/isn't an ed25519 key/);
  });

  it("refuses to write anywhere but testnet", () => {
    const signer = { accountId: "me.near", key: { ...newLinkKey(), accountId: "me.near" } };
    expect(() => createWriter({ signer, contractId: "bearer.near", rpcUrl: "https://rpc.mainnet.near.org" })).toThrow(/testnet only/);
  });
});

describe("the network the writes go to", () => {
  afterEach(() => vi.unstubAllGlobals());
  const rpcSays = (chain_id: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ result: { chain_id } }))));

  it("must be testnet by the RPC's own word, not by the contract's name (internal audit G9)", async () => {
    rpcSays("testnet");
    await expect(assertTestnetRpc("https://rpc.example")).resolves.toBeUndefined();
    rpcSays("mainnet");
    await expect(assertTestnetRpc("https://rpc.example")).rejects.toThrow(/testnet only, and https:\/\/rpc.example answers as mainnet/);
  });
});
