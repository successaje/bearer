import { describe, expect, it } from "vitest";
import { LOCKED_CODE_HASH, MAINNET_CONTRACT, formatAmount, nearblocksAccount } from "@/lib/mainnet/hooks";

describe("the mainnet pages' helpers", () => {
  it("reads bearervault.near, whose locked build is bearer.testnet's", () => {
    expect(MAINNET_CONTRACT).toBe("bearervault.near");
    expect(LOCKED_CODE_HASH).toBe("PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S");
    expect(nearblocksAccount("bearervault.near")).toBe("https://nearblocks.io/address/bearervault.near");
  });

  it("shows USDC amounts without trailing zeros", () => {
    expect(formatAmount("100000", 6)).toBe("0.1");
    expect(formatAmount("2500000", 6)).toBe("2.5");
    expect(formatAmount(1_000_000n, 6)).toBe("1");
    expect(formatAmount("1", 6)).toBe("0.000001");
  });
});
