import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSeal, formatUnits, normalizeVaultId } from "./seal";
import { TESTNET_ENDPOINTS as EP } from "./testnet/config";
import type { VaultView } from "./types";

const ADDR = { btc: "tb1qvault", evm: "0x00000000000000000000000000000000000000aa", sol: "So1Vault111" };

function vault(over: Partial<VaultView> = {}): VaultView {
  return {
    token_id: "46",
    owner_id: "alice.testnet",
    state: { kind: "sealed" },
    signatures_requested: 0,
    withdrawal_count: 0,
    keys: { btc: "secp256k1:x", evm: "secp256k1:y", sol: "ed25519:z" },
    btc_address: ADDR.btc,
    evm_address: ADDR.evm,
    sol_address: ADDR.sol,
    paths: { btc: "", evm: "", sol: "" },
    custody: [
      { account_id: "maker.testnet", since_ns: "1764000000000000000" },
      { account_id: "alice.testnet", since_ns: "1764500000000000000" },
    ],
    created_at_ns: "1764000000000000000",
    name: null,
    finish: "obsidian",
    ...over,
  };
}

interface World {
  vault: VaultView | null;
  keys?: Record<string, number>;
  sats?: number;
  wei?: bigint;
  lamports?: number;
  pendingSats?: number;
  solDown?: boolean;
}

/** A fake of every public endpoint the check reads; it records what was asked. */
function serve(w: World) {
  const asked: string[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith(EP.esplora)) {
        asked.push("btc");
        const stats = (n: number) => ({ funded_txo_sum: n, spent_txo_sum: 0 });
        return json({ chain_stats: stats(w.sats ?? 0), mempool_stats: stats(w.pendingSats ?? 0) });
      }
      const body = JSON.parse(String(init?.body));
      if (url === EP.near) {
        const p = body.params;
        if (p.request_type === "view_access_key_list") {
          asked.push(`keys:${p.account_id}`);
          return json({ result: { keys: Array((w.keys ?? {})[p.account_id] ?? 0).fill({}) } });
        }
        asked.push(`view:${p.method_name}`);
        return json({ result: { result: Array.from(new TextEncoder().encode(JSON.stringify(w.vault))) } });
      }
      if (url === EP.evm) {
        asked.push("evm");
        return json({ result: `0x${(w.wei ?? 0n).toString(16)}` });
      }
      if (url === EP.solana) {
        asked.push("sol");
        if (w.solDown) return new Response("bad gateway", { status: 502 });
        return json({ result: { value: w.lamports ?? 0 } });
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("checkSeal", () => {
  it("passes a sealed, funded vault on a locked contract, with its contents", async () => {
    serve({ vault: vault(), sats: 684_666, wei: 2_840_000_000_000_000n, lamports: 500_000_000 });
    const c = await checkSeal("No. 0046");
    expect(c.verdict).toBe("pass");
    expect(c.reasons).toEqual([]);
    expect(c.vault).toBe("46");
    expect(c.sealed).toBe(true);
    expect(c.signaturesRequested).toBe(0);
    expect(c.contractLocked).toBe(true);
    expect(c.holder).toMatchObject({ account: "alice.testnet", kind: "account", locked: null });
    expect(c.holder?.since).toBe("2025-11-30T10:53:20.000Z");
    expect(c.holdersSoFar).toBe(2);
    expect(c.contents?.map((x) => `${x.confirmed} ${x.asset}`)).toEqual(["0.00684666 BTC", "0.00284 ETH", "0.5 SOL"]);
    expect(c.pageUrl).toBe("https://bearer-near.vercel.app/v/46");
    expect(c.summary).toMatch(/nobody who held it before can take anything out/);
  });

  it("fails an opened vault, whatever else is true", async () => {
    serve({ vault: vault({ state: { kind: "opened", at_ns: "1", by: "alice.testnet" }, signatures_requested: 2 }), sats: 1000 });
    const c = await checkSeal(46);
    expect(c.verdict).toBe("fail");
    expect(c.reasons[0]).toMatch(/opened/);
    expect(c.reasons[1]).toMatch(/2 withdrawal signatures were requested/);
  });

  it("fails when the Bearer contract has access keys", async () => {
    serve({ vault: vault(), sats: 1000, keys: { "bearer.testnet": 1 } });
    const c = await checkSeal(46);
    expect(c.verdict).toBe("fail");
    expect(c.contractLocked).toBe(false);
    expect(c.reasons[0]).toMatch(/has access keys/);
  });

  it("fails a vault that doesn't exist, and a number that isn't one, without reading anything for the latter", async () => {
    serve({ vault: null });
    const missing = await checkSeal(999);
    expect(missing).toMatchObject({ verdict: "fail", exists: false });
    expect(missing.reasons[0]).toMatch(/no vault No. 0999/);

    const asked = serve({ vault: null });
    const bad = await checkSeal("46; drop");
    expect(bad.verdict).toBe("fail");
    expect(asked).toEqual([]);
  });

  it("cautions on an empty vault, a pending deposit and a chain that doesn't answer", async () => {
    serve({ vault: vault() });
    expect((await checkSeal(46)).reasons).toEqual(["It's empty: nothing is confirmed at its addresses."]);

    serve({ vault: vault(), sats: 1000, pendingSats: 500, solDown: true });
    const c = await checkSeal(46);
    expect(c.verdict).toBe("caution");
    expect(c.summary).toMatch(/^Vault No. 0046 is sealed with 0 signatures, but look first:/);
    expect(c.reasons).toEqual(["Couldn't read its SOL balance on Solana devnet.", "0.000005 BTC is still pending on Bitcoin testnet4 and could fail."]);
    expect(c.contents?.find((x) => x.chain === "sol")?.error).toMatch(/HTTP 502/);
  });

  it("names the holding contract and checks its lock", async () => {
    serve({ vault: vault({ owner_id: "bearer-market.testnet" }), sats: 1000 });
    const c = await checkSeal(46);
    expect(c.verdict).toBe("pass");
    expect(c.holder).toMatchObject({ kind: "market", locked: true, label: "the market contract, in escrow for a sale" });

    serve({ vault: vault({ owner_id: "bearer-lend.testnet" }), sats: 1000, keys: { "bearer-lend.testnet": 2 } });
    expect((await checkSeal(46)).reasons).toEqual(["It's held by bearer-lend.testnet, which has access keys."]);
  });

  it("calls an implicit account what it is", async () => {
    serve({ vault: vault({ owner_id: "a".repeat(64) }), sats: 1000 });
    expect((await checkSeal(46)).holder).toMatchObject({ kind: "implicit", label: "an implicit account, such as a Bearer link" });
  });

  it("reads only NEAR when contents aren't wanted", async () => {
    const asked = serve({ vault: vault(), sats: 1000 });
    const c = await checkSeal(46, { contents: false });
    expect(c.contents).toBeNull();
    expect(c.verdict).toBe("pass");
    expect(asked.sort()).toEqual(["keys:bearer.testnet", "view:vault"]);
    expect(c.sources).toEqual({ near: EP.near });
  });
});

describe("helpers", () => {
  it("reads a vault number however it's written", () => {
    expect(["46", "0046", "No. 0046", "no 46", 46].map(normalizeVaultId)).toEqual(["46", "46", "46", "46", "46"]);
    expect(["", "-1", "4.6", "abc", "1".repeat(13)].map(normalizeVaultId)).toEqual([null, null, null, null, null]);
  });

  it("formats base units exactly", () => {
    expect(formatUnits(684666n, 8)).toBe("0.00684666");
    expect(formatUnits("2840000000000000", 18)).toBe("0.00284");
    expect(formatUnits(0n, 9)).toBe("0");
    expect(formatUnits(1_500_000_000n, 9)).toBe("1.5");
  });
});
