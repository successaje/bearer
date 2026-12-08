import { afterEach, describe, expect, it, vi } from "vitest";
import { timedFetch } from "./http";
import { checkSeal, vaultsHeldBy } from "./seal";
import { TestnetBearerClient, type FunctionCall, type WalletAdapter } from "./testnet/client";
import { MAINNET_ENDPOINTS as MAIN, NETWORKS, TESTNET_ENDPOINTS, endpointsFor } from "./testnet/config";
import type { VaultView } from "./types";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const viewResult = (v: unknown) => json({ result: { result: Array.from(new TextEncoder().encode(JSON.stringify(v))) } });

function vault(over: Partial<VaultView> = {}): VaultView {
  return {
    token_id: "2",
    owner_id: "buyer.near",
    state: { kind: "sealed" },
    signatures_requested: 0,
    withdrawal_count: 0,
    keys: { btc: "secp256k1:x", evm: "secp256k1:y", sol: "ed25519:z" },
    btc_address: "tb1qmainnetvault",
    evm_address: "0x00000000000000000000000000000000000000bb",
    sol_address: "So1MainVault",
    paths: { btc: "", evm: "", sol: "" },
    custody: [{ account_id: "buyer.near", since_ns: "1796600000000000000" }],
    created_at_ns: "1796600000000000000",
    name: null,
    finish: "obsidian",
    ...over,
  };
}

describe("timedFetch", () => {
  it("gives up on an endpoint that never answers, saying so", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))),
    );
    await expect(timedFetch("https://slow.example/rpc", {}, 30)).rejects.toThrow(/^TIMEOUT: slow\.example didn't answer/);
  });

  it("names a connection that fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(timedFetch("https://down.example/rpc")).rejects.toThrow(/^NETWORK: couldn't reach down\.example/);
  });

  it("passes the answer through, with a time limit attached", async () => {
    const seen: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => (seen.push(init ?? {}), json({ ok: 1 }))));
    const res = await timedFetch("https://fine.example", { method: "POST" });
    expect(await res.json()).toEqual({ ok: 1 });
    expect(seen[0].method).toBe("POST");
    expect(seen[0].signal).toBeInstanceOf(AbortSignal);
  });
});

describe("networks", () => {
  it("keeps testnet as it was, and gives mainnet its own contract, chain id and chains", () => {
    expect(NETWORKS.testnet).toMatchObject({ contractId: "bearer.testnet", evmChainId: 84532, chains: ["btc", "evm", "sol"] });
    expect(NETWORKS.mainnet).toMatchObject({ contractId: "bearervault.near", evmChainId: 8453, chains: ["evm", "sol"] });
    expect(endpointsFor()).toEqual(TESTNET_ENDPOINTS);
    expect(endpointsFor("mainnet", { near: "https://my.rpc" })).toEqual({ ...MAIN, near: "https://my.rpc", network: "mainnet" });
  });
});

/** A fake of mainnet's public endpoints; Bitcoin's must never be asked. */
function serveMainnet(v: VaultView, keys: Record<string, number> = {}) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith(MAIN.esplora) || url.startsWith(TESTNET_ENDPOINTS.esplora)) throw new Error("Bitcoin was read on mainnet");
      const body = JSON.parse(String(init?.body));
      if (url === MAIN.near) {
        const p = body.params;
        if (p.request_type === "view_access_key_list") return json({ result: { keys: Array(keys[p.account_id] ?? 0).fill({}) } });
        asked.push(`${p.account_id}.${p.method_name}`);
        if (p.method_name === "vault") return viewResult(v);
        if (p.method_name === "nft_tokens_for_owner") return viewResult([{ token_id: "1" }, { token_id: "2" }]);
        if (p.method_name === "get_config")
          return viewResult({ evm_chain_ids: [8453], max_btc_inputs: 4, create_deposit: "50000000000000000000000", withdraw_deposit: "10000000000000000000000", mpc_sign_deposit: "1" });
      }
      if (url === MAIN.evm) {
        asked.push(`base.${body.method}`);
        if (body.method === "eth_getBalance") return json({ result: "0x38d7ea4c68000" }); // 0.001 ETH
        if (body.method === "eth_getTransactionCount") return json({ result: "0x1" });
        if (body.method === "eth_getBlockByNumber") return json({ result: { baseFeePerGas: "0x5f5e100" } });
        if (body.method === "eth_maxPriorityFeePerGas") return json({ result: "0xf4240" });
      }
      if (url === MAIN.solana) {
        asked.push(`sol.${body.method}`);
        return json({ result: { value: 0 } });
      }
      throw new Error(`unexpected ${url} ${JSON.stringify(body)}`);
    }),
  );
  return asked;
}

describe("checkSeal on mainnet", () => {
  it("reads bearervault.near and Base and Solana, never Bitcoin, and has no site page", async () => {
    const asked = serveMainnet(vault());
    const c = await checkSeal(2, { network: "mainnet" });
    expect(c).toMatchObject({ contract: "bearervault.near", network: "mainnet", chains: ["evm", "sol"], verdict: "pass", pageUrl: null });
    expect(c.contents?.map((x) => `${x.confirmed} ${x.asset} on ${x.network}`)).toEqual(["0.001 ETH on Base", "0 SOL on Solana"]);
    expect(c.contents?.[0].explorerUrl).toBe("https://basescan.org/address/0x00000000000000000000000000000000000000bb");
    expect(c.sources).toEqual({ near: MAIN.near, evm: MAIN.evm, sol: MAIN.solana });
    expect(asked).toContain("bearervault.near.vault");
  });

  it("names NEAR Intents as the holder of a vault deposited for a trade, and that it has keys", async () => {
    serveMainnet(vault({ owner_id: "intents.near" }), { "intents.near": 3 });
    const c = await checkSeal(2, { network: "mainnet" });
    expect(c.holder).toMatchObject({ account: "intents.near", kind: "intents", locked: false });
    expect(c.verdict).toBe("caution");
    expect(c.reasons).toContain("It's held by intents.near, which has access keys.");
  });

  it("lists an account's vaults on bearervault.near", async () => {
    const asked = serveMainnet(vault());
    expect(await vaultsHeldBy("buyer.near", { network: "mainnet" })).toEqual(["2", "1"]);
    expect(asked).toContain("bearervault.near.nft_tokens_for_owner");
  });
});

/** A wallet that records the calls it's asked to send, and sends nothing. */
function recorder(account: string) {
  const sent: { receiverId: string; calls: FunctionCall[] }[] = [];
  const wallet: WalletAdapter = {
    accountId: () => account,
    send: async (receiverId, calls) => {
      sent.push({ receiverId, calls });
      throw new Error("recorded, not sent");
    },
  };
  return { wallet, sent };
}

describe("the client on mainnet", () => {
  it("defaults to testnet and bearer.testnet, as before", () => {
    const c = new TestnetBearerClient({ wallet: recorder("a.testnet").wallet });
    expect(c.network).toBe("testnet");
    expect(c.chains).toEqual(["btc", "evm", "sol"]);
  });

  it("signs Base withdrawals for chain 8453 on bearervault.near", async () => {
    serveMainnet(vault({ owner_id: "holder.near", state: { kind: "opened", at_ns: "1", by: "holder.near" } }));
    const { wallet, sent } = recorder("holder.near");
    const c = new TestnetBearerClient({ network: "mainnet", wallet });
    expect(c.chains).toEqual(["evm", "sol"]);
    await expect(c.withdraw("2", { chain: "evm", to: "0x00000000000000000000000000000000000000cc", amountWei: "1000" }, "holder.near")).rejects.toThrow(
      "recorded, not sent",
    );
    expect(sent[0].receiverId).toBe("bearervault.near");
    expect(sent[0].calls[0]).toMatchObject({ methodName: "withdraw_evm", args: { token_id: "2", params: { chain_id: "8453", nonce: "1" } } });
  });

  it("refuses Bitcoin before anything is read or sent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("nothing should be fetched"))));
    const { wallet, sent } = recorder("holder.near");
    const c = new TestnetBearerClient({ network: "mainnet", wallet });
    await expect(c.withdraw("2", { chain: "btc", to: "bc1qsomeone", amountSats: "1000" }, "holder.near")).rejects.toThrow(
      /Bitcoin isn't supported on mainnet/,
    );
    expect(sent).toEqual([]);
    // Nor does breaking the seal go ahead for one.
    await expect(c.breakSealAndWithdraw("2", { chain: "btc", to: "bc1qsomeone", amountSats: "1000" }, "holder.near")).rejects.toThrow(
      /Bitcoin isn't supported on mainnet/,
    );
    expect(sent).toEqual([]);
  });

  it("leaves Bitcoin out of what it observes", async () => {
    serveMainnet(vault());
    const c = new TestnetBearerClient({ network: "mainnet", wallet: recorder("x.near").wallet });
    const seen = await c.observe(vault(), { history: false });
    expect(seen.map((o) => o.chain)).toEqual(["evm", "sol"]);
    expect(seen[0].explorerUrl).toContain("https://basescan.org/");
  });
});
