/**
 * Sandbox tests for vault earnings against the Bearer contract as deployed and locked
 * (contracts/res/bearer.wasm) and the mock MPC signer. Test names match docs/THREAT_MODEL.md
 * (E1–E12). The sandbox's clock runs in real time, so streams here last a minute.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Account, actions } from "near-api-js";
import { DEFAULT_PRIVATE_KEY, DEFAULT_PUBLIC_KEY, Sandbox } from "near-sandbox";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CONTRACTS = join(import.meta.dirname, "..");
const NEAR = 10n ** 24n;
const MILLI = 10n ** 21n;
const CREATE_DEPOSIT = 50n * MILLI;
const STREAM_STORAGE = 10n * MILLI;
const ONE_YOCTO = 1n;
const TGAS = 10n ** 12n;
const SECOND = 1_000_000_000n;

let sandbox: Sandbox;
let root: Account;
let bearer: Account;
let signer: Account;
let earn: Account;
let alice: Account;
let bob: Account;
let carol: Account;
let eve: Account;

type StreamView = {
  id: string;
  token_id: string;
  funder: string;
  total: string;
  start_ns: string;
  end_ns: string;
  stoppable: boolean;
  stopped_at_ns: string | null;
  claimed: string;
  accrued: string;
  claimable: string;
  memo: string | null;
};
type Outcome = {
  status: { SuccessValue?: string; Failure?: unknown };
  receipts_outcome: { outcome: { executor_id: string; gas_burnt: number; logs: string[] } }[];
};

async function subAccount(prefix: string, near: bigint) {
  await root.createSubAccount({ accountOrPrefix: prefix, publicKey: DEFAULT_PUBLIC_KEY, nearToTransfer: near * NEAR });
  return new Account(`${prefix}.${root.accountId}`, sandbox.rpcUrl, DEFAULT_PRIVATE_KEY);
}

const view = async <T>(contractId: string, method: string, args: Record<string, unknown> = {}) =>
  (await root.provider.callFunction({ contractId, method, args })) as T;
const streamsOf = (id: string) => view<StreamView[]>(earn.accountId, "streams_of", { token_id: id });
const vault = (id: string) => view<{ owner_id: string; state: { kind: string }; signatures_requested: number }>(bearer.accountId, "vault", { token_id: id });

/** Sends one call and returns the whole outcome, so events and gas can be read. */
async function send(who: Account, method: string, args: object, deposit = 0n, gas = 100n * TGAS) {
  return (await who.signAndSendTransaction({
    receiverId: earn.accountId,
    actions: [actions.functionCall(method, args, gas, deposit)],
    waitUntil: "FINAL",
  })) as unknown as Outcome;
}

function events(o: Outcome, event: string) {
  return o.receipts_outcome
    .flatMap((r) => r.outcome.logs)
    .filter((l) => l.startsWith("EVENT_JSON:"))
    .map((l) => JSON.parse(l.slice("EVENT_JSON:".length)))
    .filter((e) => e.standard === "bearer_earn" && e.event === event)
    .map((e) => e.data[0]);
}

async function expectPanic(p: Promise<unknown>, code: string) {
  let err: unknown;
  try {
    await p;
  } catch (e) {
    err = e;
  }
  expect(err, `expected ${code}`).toBeDefined();
  expect(`${String(err)} ${JSON.stringify(err, Object.getOwnPropertyNames(err as object))}`).toContain(code);
}

async function chainNow() {
  const b = (await root.provider.viewBlock({ finality: "final" })) as unknown as { header: { timestamp_nanosec: string } };
  return BigInt(b.header.timestamp_nanosec);
}

async function waitUntil(t: bigint) {
  for (let i = 0; i < 300 && (await chainNow()) < t; i++) await new Promise((r) => setTimeout(r, 500));
}

const createVault = (who: Account) =>
  who.callFunction<string>({ contractId: bearer.accountId, methodName: "create_vault", args: { name: null, finish: "sage" }, deposit: CREATE_DEPOSIT, gas: 100n * TGAS });

const fund = (who: Account, id: string, near: bigint, secs: number, stoppable: boolean, memo: string | null = null) =>
  send(who, "fund", { token_id: id, term_secs: String(secs), stoppable, memo }, near + STREAM_STORAGE, 60n * TGAS);

const claim = (who: Account, id: string) => send(who, "claim", { token_id: id }, ONE_YOCTO, 120n * TGAS);

const sum = (xs: { amount: string }[]) => xs.reduce((n, x) => n + BigInt(x.amount), 0n);

beforeAll(async () => {
  sandbox = await Sandbox.start({});
  root = new Account("sandbox", sandbox.rpcUrl, DEFAULT_PRIVATE_KEY);
  signer = await subAccount("signer", 20n);
  bearer = await subAccount("bearer", 50n);
  earn = await subAccount("earn", 20n);
  alice = await subAccount("alice", 50n);
  bob = await subAccount("bob", 20n);
  carol = await subAccount("carol", 50n);
  eve = await subAccount("eve", 20n);

  await signer.deployContract(readFileSync(join(CONTRACTS, "out", "mock_signer.wasm")));
  await signer.callFunction({ contractId: signer.accountId, methodName: "new", args: { seed: "earn" } });
  // The Bearer contract exactly as locked on testnet.
  await bearer.deployContract(readFileSync(join(CONTRACTS, "res", "bearer.wasm")));
  await bearer.callFunction({
    contractId: bearer.accountId,
    methodName: "new",
    args: {
      signer_id: signer.accountId,
      config: { evm_chain_ids: [84532], max_btc_inputs: 4, create_deposit: CREATE_DEPOSIT.toString(), withdraw_deposit: (10n * MILLI).toString(), mpc_sign_deposit: "1" },
      base_uri: null,
    },
  });
  await earn.deployContract(readFileSync(join(CONTRACTS, "out", "earn.wasm")));
  await earn.callFunction({ contractId: earn.accountId, methodName: "new", args: { nft_contract: bearer.accountId } });
}, 120_000);

afterAll(async () => {
  await sandbox?.tearDown();
});

describe("a stream's whole life (E1, E2, E6, E8, E12)", () => {
  it("pays whoever holds the vault, never a former holder, and closes when done", async () => {
    const id = await createVault(alice);
    const funded = await fund(carol, id, 1n * NEAR, 60, false, "Coupon from carol");
    const [f] = events(funded, "funded");
    expect(f).toMatchObject({ token_id: id, by: carol.accountId, total: (1n * NEAR).toString(), stoppable: false });

    // alice claims while the vault is sealed; the seal is untouched (E8).
    await new Promise((r) => setTimeout(r, 4000));
    const first = await claim(alice, id);
    const [c1] = events(first, "claimed");
    expect(c1.by).toBe(alice.accountId);
    expect(BigInt(c1.amount)).toBeGreaterThan(0n);
    expect(await vault(id)).toMatchObject({ owner_id: alice.accountId, state: { kind: "sealed" }, signatures_requested: 0 });

    // A stranger gets nothing (E2).
    const stranger = await claim(eve, id);
    expect(events(stranger, "claim_refused")[0]).toMatchObject({ by: eve.accountId, reason: "not the vault's holder" });
    expect(events(stranger, "claimed")).toEqual([]);

    // alice hands the vault to bob, sealed; she can't claim any more (E1).
    await alice.callFunction({ contractId: bearer.accountId, methodName: "nft_transfer", args: { receiver_id: bob.accountId, token_id: id }, deposit: ONE_YOCTO, gas: 30n * TGAS });
    const former = await claim(alice, id);
    expect(events(former, "claim_refused")[0]).toMatchObject({ by: alice.accountId, reason: "not the vault's holder" });

    // bob gets what accrued since alice's claim, including while it was hers and unclaimed.
    const second = await claim(bob, id);
    const [c2] = events(second, "claimed");
    expect(c2.by).toBe(bob.accountId);
    expect(BigInt(c2.amount)).toBeGreaterThan(0n);

    // At the end, bob claims the rest: the claims add up to the stream exactly (E6), the stream
    // closes, and carol gets the record's deposit back (E12).
    const [s] = await streamsOf(id);
    await waitUntil(BigInt(s.end_ns) + SECOND);
    const last = await claim(bob, id);
    const [c3] = events(last, "claimed");
    expect(BigInt(c1.amount) + BigInt(c2.amount) + BigInt(c3.amount)).toBe(1n * NEAR);
    expect(events(last, "closed")).toHaveLength(1);
    expect(await streamsOf(id)).toEqual([]);
    const refund = last.receipts_outcome.some((r) => r.outcome.executor_id === carol.accountId);
    expect(refund, "the storage deposit went back to carol").toBe(true);
  }, 180_000);
});

describe("stopping (E3, E4)", () => {
  it("keeps what accrued for the vault and returns the rest to the funder", async () => {
    const id = await createVault(alice);
    await fund(carol, id, 1n * NEAR, 600, true);
    const [s] = await streamsOf(id);
    await new Promise((r) => setTimeout(r, 3000));
    await expectPanic(send(eve, "stop", { stream_id: s.id }, ONE_YOCTO), "ERR_NOT_FUNDER");
    const stopped = await send(carol, "stop", { stream_id: s.id }, ONE_YOCTO);
    const [e] = events(stopped, "stopped");
    expect(BigInt(e.accrued) + BigInt(e.returned)).toBe(1n * NEAR);
    expect(BigInt(e.accrued)).toBeGreaterThan(0n);

    // Nothing more accrues; alice claims exactly what had, and the stream closes.
    await new Promise((r) => setTimeout(r, 2000));
    const [after] = await streamsOf(id);
    expect(after.accrued).toBe(e.accrued);
    const c = await claim(alice, id);
    expect(events(c, "claimed")[0].amount).toBe(e.accrued);
    expect(events(c, "closed")).toHaveLength(1);
    expect(await streamsOf(id)).toEqual([]);
  }, 60_000);

  it("refuses to stop an unstoppable stream", async () => {
    const id = await createVault(alice);
    await fund(carol, id, 200n * MILLI, 600, false);
    const [s] = await streamsOf(id);
    await expectPanic(send(carol, "stop", { stream_id: s.id }, ONE_YOCTO), "ERR_NOT_STOPPABLE");
  }, 60_000);
});

describe("funding (E5, E7)", () => {
  it("refunds a stream to a vault that doesn't exist", async () => {
    const before = (await carol.getState()).balance.total;
    const o = await fund(carol, "999999", 1n * NEAR, 60, false);
    expect(events(o, "funding_refused")[0]).toMatchObject({ token_id: "999999", reason: "no such vault" });
    expect(await streamsOf("999999")).toEqual([]);
    const after = (await carol.getState()).balance.total;
    expect(before - after < 10n * MILLI, "only gas was spent").toBe(true);
  }, 60_000);

  it("takes at most 32 streams per vault, and a claim over all 32 fits its gas", async () => {
    const id = await createVault(alice);
    for (let i = 0; i < 32; i++) await fund(carol, id, 100n * MILLI, 600, false);
    const o = await fund(eve, id, 100n * MILLI, 600, false);
    expect(events(o, "funding_refused")[0]).toMatchObject({ reason: "the vault has 32 streams" });
    expect(await streamsOf(id)).toHaveLength(32);

    const c = await claim(alice, id);
    const [ev] = events(c, "claimed");
    expect(ev.streams).toHaveLength(32);
    expect(sum(ev.streams)).toBe(BigInt(ev.amount));
    const callbackGas = c.receipts_outcome
      .filter((r) => r.outcome.executor_id === earn.accountId && r.outcome.logs.some((l) => l.includes('"claimed"')))
      .map((r) => r.outcome.gas_burnt)[0];
    // The callback is given 60 Tgas; the worst case must fit with room to spare.
    expect(callbackGas).toBeLessThan(40 * 1e12);
    console.log(`claim over 32 streams: callback ${(callbackGas / 1e12).toFixed(1)} Tgas`);
  }, 300_000);

  it("refuses a stream below 0.1 NEAR", async () => {
    const id = await createVault(alice);
    await expectPanic(send(carol, "fund", { token_id: id, term_secs: "60", stoppable: false, memo: null }, 100n * MILLI, 60n * TGAS), "ERR_DEPOSIT");
  }, 60_000);
});
