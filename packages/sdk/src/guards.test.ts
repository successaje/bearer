import { afterEach, describe, expect, it, vi } from "vitest";
import { TestnetBearerClient } from "./testnet/client";

/**
 * The client-side guards the internal audit added (docs/AUDIT_INTERNAL.md): checks the locked
 * contracts don't make, done before anything is signed.
 */

const ME = "alice.testnet";
const near = "https://rpc.example";

function client() {
  const sent: string[] = [];
  const c = new TestnetBearerClient({
    contractId: "bearer.testnet",
    marketId: "bearer-market.testnet",
    scheduleId: "bearer-schedule.testnet",
    lendId: "bearer-lend.testnet",
    switchId: "bearer-switch.testnet",
    standingId: "bearer-standing.testnet",
    wallet: {
      accountId: () => ME,
      send: async (receiverId, calls) => {
        sent.push(`${receiverId}.${calls.map((x) => x.methodName).join("+")}`);
        return { txHash: "T", returnValue: null };
      },
    },
    endpoints: { near },
  });
  return { c, sent };
}

/** NEAR answers: these accounts exist, and vault 7 is held by `holder`. */
function chain(o: { exists: string[]; holder: string }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const { params } = JSON.parse(String(init?.body));
      const json = (body: unknown) => new Response(JSON.stringify(body));
      if (params.request_type === "view_account") {
        return o.exists.includes(params.account_id)
          ? json({ result: { amount: "1", storage_usage: 1 } })
          : json({ error: { name: "HANDLER_ERROR", cause: { name: "UNKNOWN_ACCOUNT" } } });
      }
      if (params.request_type === "call_function" && params.method_name === "vault") {
        const v = { token_id: "7", owner_id: o.holder, state: { kind: "sealed" }, signatures_requested: 0, withdrawal_count: 0 };
        return json({ result: { result: Array.from(new TextEncoder().encode(JSON.stringify(v))) } });
      }
      throw new Error(`unexpected ${JSON.stringify(params)}`);
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("handing a vault over", () => {
  it("refuses a named account nobody has registered, before anything is signed (E1, E2)", async () => {
    chain({ exists: [ME], holder: ME });
    const { c, sent } = client();
    await expect(c.transfer("7", "ghost.testnet", ME)).rejects.toThrow(/doesn't exist on NEAR\. Whoever registered that name later would get the vault/);
    await expect(c.scheduleHandover("7", "ghost.testnet", Date.now() + 86_400_000, false, ME)).rejects.toThrow(/doesn't exist on NEAR/);
    await expect(c.armSwitch("7", "ghost.testnet", 86_400_000, ME)).rejects.toThrow(/doesn't exist on NEAR/);
    expect(sent).toEqual([]);
  });

  it("refuses Bearer's own contracts as the receiver (E3, A7)", async () => {
    chain({ exists: [ME, "bearer.testnet", "bearer-switch.testnet"], holder: ME });
    const { c, sent } = client();
    await expect(c.transfer("7", "bearer.testnet", ME)).rejects.toThrow(/one of Bearer's own contracts/);
    await expect(c.scheduleHandover("7", "bearer-switch.testnet", Date.now() + 86_400_000, false, ME)).rejects.toThrow(/one of Bearer's own contracts/);
    expect(sent).toEqual([]);
  });

  it("lets an implicit account through unregistered: only its key's holder can ever use it", async () => {
    chain({ exists: [ME], holder: ME });
    const { c, sent } = client();
    await c.transfer("7", "ab".repeat(32), ME);
    expect(sent).toEqual(["bearer.testnet.nft_transfer"]);
  });
});

describe("funding a loan (D1)", () => {
  const loan = { token_id: "7", borrower: "bob.testnet", principal: "1", repayment: "2", term_ns: "1" } as never;

  it("refuses when the lending contract no longer holds the vault", async () => {
    chain({ exists: [ME], holder: "bob.testnet" });
    const { c, sent } = client();
    await expect(c.fundLoan(loan, ME)).rejects.toThrow(/doesn't hold this vault any more/);
    expect(sent).toEqual([]);
  });
});

describe("standing payments (C1)", () => {
  it("makes no new plan that pays in Bitcoin, before anything is signed", async () => {
    chain({ exists: [ME], holder: ME });
    const { c, sent } = client();
    const terms = { payee: "bob.testnet", chain: "btc", to: "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", amount: "10000", maxFee: "1000", intervalMs: 86_400_000, firstDueMs: Date.now(), maxPayments: 3, cancellable: true } as never;
    await expect(c.planPayments("7", terms, ME)).rejects.toThrow(/in Bitcoin aren't offered/);
    expect(sent).toEqual([]);
  });
});

describe("a vault's name as shown (A4)", () => {
  it("loses control characters and direction overrides, keeps emoji joiners", async () => {
    const { cleanName } = await import("./text");
    const c = (...codes: number[]) => String.fromCodePoint(...codes);
    // RIGHT-TO-LEFT OVERRIDE, LEFT-TO-RIGHT ISOLATE and POP DIRECTIONAL ISOLATE, and a newline.
    expect(cleanName(`${c(0x202e)}adb.${c(0x2066)}ok${c(0x2069)}${c(0x0a)}`)).toBe("adb.ok");
    // A family emoji is three people joined by ZERO WIDTH JOINERs, which must stay.
    const family = c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
    expect(cleanName(`${family} Family fund`)).toBe(`${family} Family fund`);
    expect(cleanName(c(0x200b, 0x200f))).toBeNull();
    expect(cleanName(null)).toBeNull();
  });
});
