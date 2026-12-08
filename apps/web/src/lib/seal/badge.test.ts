import type { SealCheck } from "@bearervault/sdk/seal";
import { describe, expect, it } from "vitest";
import { badgeText, sealBadge, textWidth } from "./badge";

const base: SealCheck = {
  version: 1,
  vault: "46",
  contract: "bearer.testnet",
  network: "testnet",
  chains: ["btc", "evm", "sol"],
  verdict: "pass",
  summary: "",
  reasons: [],
  exists: true,
  sealed: true,
  signaturesRequested: 0,
  withdrawals: 0,
  holder: null,
  holdersSoFar: 1,
  contractLocked: true,
  addresses: null,
  contents: null,
  checkedAt: "",
  sources: { near: "" },
  pageUrl: null,
};

describe("seal badge", () => {
  it("says what the check found, in a colour to match", () => {
    expect(badgeText(base, "46")).toEqual({ label: "Bearer No. 0046", message: "sealed · 0 signatures", color: "#2f7a4f" });
    expect(badgeText({ ...base, verdict: "caution" }, "46").message).toBe("sealed · 0 signatures · look first");
    expect(badgeText({ ...base, verdict: "fail", sealed: false }, "46").message).toBe("opened · can't change hands");
    expect(badgeText({ ...base, verdict: "fail", contractLocked: false }, "46").message).toBe("don't accept");
    expect(badgeText({ ...base, verdict: "fail", exists: false }, "999")).toMatchObject({ label: "Bearer", message: "no such vault" });
    expect(badgeText({ ...base, verdict: "caution", exists: null }, "7").message).toBe("couldn't read");
    expect(badgeText(null, "46").message).toBe("not on a chain");
  });

  it("draws an SVG that names itself, sized to its text, with nothing unescaped", () => {
    const svg = sealBadge(base, "46");
    expect(svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\"")).toBe(true);
    expect(svg).toContain('aria-label="Bearer No. 0046: sealed · 0 signatures"');
    const width = Number(svg.match(/width="(\d+)"/)?.[1]);
    expect(width).toBe(24 + textWidth("Bearer No. 0046") + 8 + 8 + textWidth("sealed · 0 signatures") + 8);
    expect(sealBadge({ ...base, verdict: "fail", sealed: false }, "46")).toContain("can&apos;t change hands");
    expect(sealBadge({ ...base, verdict: "fail", sealed: false }, "46")).not.toMatch(/can't/);
  });
});
