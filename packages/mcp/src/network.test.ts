import type { SealCheck } from "@bearervault/sdk/seal";
import { describe, expect, it } from "vitest";
import { configFromEnv } from "./config";
import { createHandler, describeCheck } from "./protocol";

describe("configFromEnv", () => {
  it("defaults to testnet and bearer.testnet, as before", () => {
    expect(configFromEnv({})).toEqual({ network: "testnet", contractId: "bearer.testnet", endpoints: undefined });
  });

  it("reads mainnet: bearervault.near, with any RPC given", () => {
    expect(configFromEnv({ BEARER_NETWORK: "Mainnet ", BEARER_NEAR_RPC: "https://my.rpc" })).toEqual({
      network: "mainnet",
      contractId: "bearervault.near",
      endpoints: { near: "https://my.rpc" },
    });
  });

  it("refuses to start on mainnet with an account to act for", () => {
    expect(() => configFromEnv({ BEARER_NETWORK: "mainnet", BEARER_ACCOUNT_ID: "me.near" })).toThrow(/tools that send are testnet only/);
  });

  it("refuses a network it doesn't know", () => {
    expect(() => configFromEnv({ BEARER_NETWORK: "betanet" })).toThrow(/testnet or mainnet/);
  });
});

const mainnetCheck: SealCheck = {
  version: 1,
  vault: "2",
  contract: "bearervault.near",
  network: "mainnet",
  chains: ["evm", "sol"],
  verdict: "pass",
  summary: "Vault No. 0002 is sealed.",
  reasons: [],
  exists: true,
  sealed: true,
  signaturesRequested: 0,
  withdrawals: 0,
  holder: { account: "buyer.near", kind: "account", label: "a NEAR account", locked: null, since: null },
  holdersSoFar: 3,
  contractLocked: true,
  addresses: null,
  contents: [
    { chain: "evm", asset: "ETH", network: "Base", address: "0xbb", confirmed: "0.001", pending: "0", confirmedBase: "1000000000000000", source: "", explorerUrl: "" },
    { chain: "sol", asset: "SOL", network: "Solana", address: "So1", confirmed: "0", pending: "0", confirmedBase: "0", source: "", explorerUrl: "" },
  ],
  checkedAt: "2026-12-09T00:00:00.000Z",
  sources: { near: "" },
  pageUrl: null,
};

describe("on mainnet, what the agent reads", () => {
  it("tells the agent it's mainnet and never to send Bitcoin", async () => {
    const { handleLine } = createHandler({ network: "mainnet", checkSeal: async () => mainnetCheck, vaultsHeldBy: async () => [] });
    const out = JSON.parse((await handleLine(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })))!);
    expect(out.result.instructions).toMatch(/NEAR mainnet \(bearervault\.near\)/);
    expect(out.result.instructions).toMatch(/never send Bitcoin to a vault's address/);
    expect(out.result.instructions).not.toMatch(/no market value/);
  });

  it("describes a mainnet check without testnet's caveat, and with Bitcoin's warning", () => {
    const text = describeCheck(mainnetCheck);
    expect(text).toMatch(/Contents: 0\.001 ETH on Base; 0 SOL on Solana\.$/m);
    expect(text).not.toMatch(/Testnet coins/);
    expect(text).toMatch(/never send Bitcoin to this vault's address/);
  });

  it("keeps testnet's wording on testnet", async () => {
    const { handleLine } = createHandler({ checkSeal: async () => mainnetCheck, vaultsHeldBy: async () => [] });
    const out = JSON.parse((await handleLine(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })))!);
    expect(out.result.instructions).toMatch(/NEAR testnet, whose coins have no market value/);
  });
});
