import { afterEach, describe, expect, it, vi } from "vitest";
import { TESTNET_ENDPOINTS as EP, btcVsize } from "./testnet/config";
import { btcSweep, evmSweep, planReseal, resealCalls, solSweep, targetProblem, type Utxo } from "./testnet/reseal";
import type { ContractConfig, VaultView } from "./types";

const coin = (value: number, confirmed = true, n = value): Utxo => ({ txid: n.toString(16).padStart(64, "0"), vout: 0, value, confirmed });

function vault(id: string, over: Partial<VaultView> = {}): VaultView {
  return {
    token_id: id,
    owner_id: "bob.testnet",
    state: { kind: "sealed" },
    signatures_requested: 0,
    withdrawal_count: 0,
    keys: { btc: "secp256k1:a", evm: "secp256k1:b", sol: "ed25519:c" },
    btc_address: `tb1q-${id}`,
    evm_address: `0x${id.padStart(40, "0")}`,
    sol_address: `Sol${id}`,
    paths: { btc: "", evm: "", sol: "" },
    custody: [],
    created_at_ns: "0",
    name: null,
    finish: "obsidian",
    ...over,
  };
}

const opened = (id: string, over: Partial<VaultView> = {}) => vault(id, { state: { kind: "opened", at_ns: "1", by: "bob.testnet" }, signatures_requested: 4, withdrawal_count: 3, ...over });

describe("Bitcoin's sweep", () => {
  it("spends every confirmed coin, largest first, with withdraw_btc's own fee and no change", () => {
    const s = btcSweep([coin(50_000), coin(250_000), coin(10_000)], 3, 4);
    expect(s.inputs.map((u) => u.value)).toEqual([250_000, 50_000, 10_000]);
    expect(s.fee).toBe(BigInt(3 * btcVsize(3)));
    expect(s.amount).toBe(310_000n - s.fee);
    expect(s.status).toBe("moves");
    expect(s.note).toBeNull();
  });

  it("spends at most the contract's inputs per withdrawal, and says the rest stay", () => {
    const s = btcSweep([1, 2, 3, 4, 5, 6].map((k) => coin(k * 10_000)), 2, 4);
    expect(s.inputs).toHaveLength(4);
    expect(s.total).toBe(180_000n);
    expect(s.note).toMatch(/^2 smaller coins stay: one withdrawal spends at most 4\. Reseal again/);
  });

  it("leaves unconfirmed coins alone, and says so", () => {
    const s = btcSweep([coin(40_000), coin(7_000, false)], 2, 4);
    expect(s.total).toBe(40_000n);
    expect(s.note).toBe("7000 sats still unconfirmed stay until they confirm.");
  });

  it("refuses before signing when the fee leaves less than Bitcoin's dust minimum", () => {
    const fee = 2 * btcVsize(1);
    const s = btcSweep([coin(fee + 293)], 2, 4);
    expect(s.status).toBe("too_small");
    expect(s.amount).toBe(0n);
    expect(s.note).toMatch(/can't pay the \d+-sat network fee and still send Bitcoin's 294-sat minimum/);
    expect(btcSweep([coin(fee + 294)], 2, 4).status).toBe("moves");
  });

  it("is empty when there's nothing confirmed", () => {
    expect(btcSweep([], 2, 4)).toMatchObject({ status: "empty", amount: 0n });
  });
});

describe("Base's sweep", () => {
  it("sends everything but the most the transfer can cost: gas at the max fee, and Base's L1 data fee", () => {
    const s = evmSweep(10n ** 15n, 2_000_000n, 49_810_011n);
    expect(s.fee).toBe(21_000n * 2_000_000n + 49_810_011n);
    expect(s.amount).toBe(10n ** 15n - s.fee);
    expect(s.status).toBe("moves");
    expect(s.note).toMatch(/L1 data fee included/);
  });

  it("leaves enough for the node's own check, which refused a sweep that reserved only the gas (No. 0001, 5 Dec 2026)", () => {
    // The live case: a node wanted value + 21000 × 11,000,000 + 27,810,761 wei of L1 fee.
    const balance = 399_747_999_999_810n;
    const withoutL1 = evmSweep(balance, 11_000_000n);
    expect(withoutL1.amount + 21_000n * 11_000_000n + 27_810_761n).toBeGreaterThan(balance);
    const withL1 = evmSweep(balance, 11_000_000n, 49_810_011n);
    expect(withL1.amount + 21_000n * 11_000_000n + 27_810_761n).toBeLessThanOrEqual(balance);
  });

  it("refuses a balance the fee would eat, and calls zero empty", () => {
    expect(evmSweep(21_000n * 5n, 5n).status).toBe("too_small");
    expect(evmSweep(0n, 5n).status).toBe("empty");
  });
});

describe("Solana's sweep", () => {
  it("sends everything but the fee, leaving the old address at zero", () => {
    expect(solSweep(500_000_000n, 0n, 890_880n)).toMatchObject({ amount: 499_995_000n, fee: 5000n, status: "moves" });
  });

  it("refuses less than the rent-exempt minimum into an empty address, but not into a funded one", () => {
    const s = solSweep(800_000n, 0n, 890_880n);
    expect(s.status).toBe("too_small");
    expect(s.note).toMatch(/at least 890880 lamports to open the new vault's address/);
    expect(solSweep(800_000n, 1_000_000n, 890_880n).status).toBe("moves");
  });

  it("refuses a balance the fee would eat", () => {
    expect(solSweep(5000n, 0n, 890_880n).status).toBe("too_small");
  });
});

describe("the new vault must be a clean seal", () => {
  it("accepts a sealed vault the holder holds, never signed for, with its addresses", () => {
    expect(targetProblem(vault("62"), "bob.testnet", "6")).toBeNull();
  });

  it("names what's wrong with anything else", () => {
    expect(targetProblem(null, "bob.testnet", "6")).toBe("There's no such vault.");
    expect(targetProblem(vault("6"), "bob.testnet", "6")).toBe("That's the vault the coins are leaving.");
    expect(targetProblem(vault("62", { owner_id: "carol.testnet" }), "bob.testnet", "6")).toBe("You don't hold it.");
    expect(targetProblem(opened("62", { signatures_requested: 0 }), "bob.testnet", "6")).toBe("It's opened, so it isn't a new seal.");
    expect(targetProblem(vault("62", { signatures_requested: 1 }), "bob.testnet", "6")).toBe("A withdrawal was signed for it.");
    expect(targetProblem(vault("62", { keys: null, btc_address: null, evm_address: null, sol_address: null }), "bob.testnet", "6")).toMatch(/aren't derived yet/);
  });
});

describe("planning and the one transaction", () => {
  afterEach(() => vi.unstubAllGlobals());

  function chains(o: { utxos: Utxo[]; wei: bigint; solFrom: number; solTo: number }) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const json = (b: unknown) => new Response(JSON.stringify(b));
        if (url.startsWith(EP.esplora)) {
          if (url.endsWith("/utxo")) return json(o.utxos.map((u) => ({ txid: u.txid, vout: u.vout, value: u.value, status: { confirmed: u.confirmed } })));
          return json({ "1": 2.4, "6": 1 });
        }
        const { method, params } = JSON.parse(String(init?.body));
        const r = (result: unknown) => json({ result });
        if (method === "eth_getBalance") return r(`0x${o.wei.toString(16)}`);
        if (method === "eth_getBlockByNumber") return r({ baseFeePerGas: "0x3e8" });
        if (method === "eth_maxPriorityFeePerGas") return r("0x64");
        if (method === "eth_getTransactionCount") return r("0x7");
        if (method === "eth_call") return r("0x2f80a5b");
        if (method === "getBalance") return r({ value: params[0] === "Sol6" ? o.solFrom : o.solTo });
        if (method === "getMinimumBalanceForRentExemption") return r(890_880);
        if (method === "getLatestBlockhash") return r({ value: { blockhash: "FreshHash111" } });
        throw new Error(`unexpected ${method}`);
      }),
    );
  }

  const config: ContractConfig = { evm_chain_ids: [84532], max_btc_inputs: 4, create_deposit: "50000000000000000000000", withdraw_deposit: "10000000000000000000000", mpc_sign_deposit: "1" };

  it("plans each chain to the new vault's own address, and builds one transaction that fits", async () => {
    chains({ utxos: [coin(100_000), coin(60_000), coin(30_000), coin(20_000), coin(9_000)], wei: 4n * 10n ** 14n, solFrom: 500_000_000, solTo: 0 });
    const from = opened("6");
    const to = vault("62");
    const legs = await planReseal(from, to, 4, EP);
    expect(legs.map((l) => [l.chain, l.status, l.to])).toEqual([
      ["btc", "moves", "tb1q-62"],
      ["evm", "moves", to.evm_address],
      ["sol", "moves", "Sol62"],
    ]);
    // The Bitcoin fee rate is Esplora's fastest, rounded up, as btcParams reads it.
    expect(legs[0].fee).toBe(String(3 * btcVsize(4)));
    expect(legs[0].note).toMatch(/1 smaller coin stays/);
    expect(legs[1].fee).toBe(String(21_000 * (2 * 1000 + 100) + 0x2f80a5b));

    const calls = await resealCalls(from, legs, config, EP);
    expect(calls.map((c) => c.methodName)).toEqual(["withdraw_btc", "withdraw_evm", "withdraw_sol"]);
    expect(calls.reduce((g, c) => g + c.gas, 0n)).toBeLessThanOrEqual(300n * 10n ** 12n);
    const each = 10n ** 22n + 1n;
    expect(calls.map((c) => c.deposit)).toEqual([each * 4n, each, each]);
    expect(calls[1].args.params).toMatchObject({ nonce: "7", chain_id: "84532", gas_limit: "21000" });
    expect(calls[2].args.params).toMatchObject({ recent_blockhash: "FreshHash111", lamports: "499995000", to: "Sol62" });
  });

  it("leaves out the chains that can't move", async () => {
    chains({ utxos: [], wei: 0n, solFrom: 600_000, solTo: 0 });
    const legs = await planReseal(opened("6"), vault("62"), 4, EP);
    expect(legs.map((l) => l.status)).toEqual(["empty", "empty", "too_small"]);
    expect(await resealCalls(opened("6"), legs, config, EP)).toEqual([]);
  });
});
