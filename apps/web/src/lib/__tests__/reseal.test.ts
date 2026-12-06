import type { VaultView, Withdrawal } from "@bearervault/sdk";
import { describe, expect, it } from "vitest";
import { findReseal, resealName, withdrawalTo } from "@/lib/vault/reseal";

const vault = (id: string, n: string): VaultView =>
  ({ token_id: id, owner_id: "bob.testnet", btc_address: `tb1q${n}`, evm_address: `0xAbC${n}`, sol_address: `Sol${n}` }) as VaultView;

const w = (index: number, params: Withdrawal["params"]): Withdrawal =>
  ({ index, params, path: "", payload_hashes: [], signed_raw_tx: null, status: "signed", error: null, requested_at_ns: "0" }) as Withdrawal;

describe("finding a reseal from the chain", () => {
  const from = vault("6", "old");
  const withdrawals = [
    w(0, { chain: "evm", to: "0xsomeoneelse", chain_id: "84532", nonce: "0", amount_wei: "1", gas_limit: "21000", max_fee_per_gas: "1", max_priority_fee_per_gas: "1" }),
    w(1, { chain: "btc", to_address: "tb1qnew", inputs: [], amount_sat: "1", fee_sat: "1" }),
    w(2, { chain: "evm", to: "0xabcnew", chain_id: "84532", nonce: "1", amount_wei: "1", gas_limit: "21000", max_fee_per_gas: "1", max_priority_fee_per_gas: "1" }),
    w(3, { chain: "sol", to: "Solnew", recent_blockhash: "h", lamports: "1" }),
  ];

  it("finds the vault the withdrawals paid, and only those legs", () => {
    const found = findReseal(from, withdrawals, [vault("40", "x"), vault("62", "new"), from]);
    expect(found?.target.token_id).toBe("62");
    expect(found?.legs.map((l) => l.index)).toEqual([1, 2, 3]);
  });

  it("matches Base addresses whatever their case, and finds nothing when no held vault was paid", () => {
    expect(withdrawalTo(withdrawals[2])).toBe("0xabcnew");
    expect(findReseal(from, withdrawals, [vault("40", "x")])).toBeNull();
  });

  it("names a vault made for a reseal after the one the coins left", () => {
    expect(resealName("6")).toBe("From No. 0006");
  });
});
