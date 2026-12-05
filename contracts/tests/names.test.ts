/**
 * Vault names, in a sandbox: the locked names contract (contracts/res/names.wasm) renting real NEAR
 * accounts for vaults on the locked Bearer contract, from House of Stake's TLA fleet running its
 * exact code. `fixtures/tla_*.wasm` are the bytes Bearer's fleet runs on testnet (bearer-tla.testnet),
 * and the shared wallet every rented name runs, which House of Stake publishes as a global contract;
 * each is checked against its pinned code hash. The fleet is wired as spike/tla-testnet.ts wires it.
 * Deterministic: no testnet, no keys. Threats N1–N10 in docs/THREAT_MODEL.md.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Account, KeyPair, actions } from "near-api-js";
import { DEFAULT_PRIVATE_KEY, DEFAULT_PUBLIC_KEY, Sandbox } from "near-sandbox";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TLA_CODE, codeHash } from "./fixtures/fetch-tla.mjs";

const CONTRACTS = join(import.meta.dirname, "..");
const FIXTURES = join(import.meta.dirname, "fixtures");
const NEAR = 10n ** 24n;
const MILLI = 10n ** 21n;
const CREATE_DEPOSIT = 50n * MILLI;
const ONE_YOCTO = 1n;
const TGAS = 10n ** 12n;
const DAY = 86_400n * 1_000_000_000n;

let sandbox: Sandbox;
let root: Account;
let bearer: Account;
let names: Account;
let tla: Account;
let council: Account;
let alice: Account;
let bob: Account;
let carol: Account;
let registry: string;

type VaultView = { owner_id: string; state: { kind: string }; signatures_requested: number };
type Outcome = { status: { Failure?: unknown }; receipts_outcome: { outcome: { logs: string[]; status: { Failure?: unknown } } }[] };
type NamesEvent = { event: string; data: Record<string, unknown>[] };

const fixture = (file: keyof typeof TLA_CODE) => readFileSync(join(FIXTURES, file));

async function subAccount(parent: Account, prefix: string, near: bigint) {
  await parent.createSubAccount({ accountOrPrefix: prefix, publicKey: DEFAULT_PUBLIC_KEY, nearToTransfer: near * NEAR });
  return new Account(`${prefix}.${parent.accountId}`, sandbox.rpcUrl, DEFAULT_PRIVATE_KEY);
}

const view = async <T>(contractId: string, method: string, args: Record<string, unknown> = {}) =>
  (await root.provider.callFunction({ contractId, method, args })) as T;
const vault = (id: string) => view<VaultView>(bearer.accountId, "vault", { token_id: id });
const nameOf = (id: string) => view<string | null>(names.accountId, "name_of", { token_id: id });

async function rpc<T>(method: string, params: unknown): Promise<T> {
  const res = await fetch(sandbox.rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = (await res.json()) as { result: T; error?: unknown };
  if (body.error) throw new Error(JSON.stringify(body.error));
  return body.result;
}
const viewAccount = (id: string) =>
  rpc<{ amount: string; code_hash: string; global_contract_account_id?: string }>("query", { request_type: "view_account", finality: "final", account_id: id });
const keysOf = async (id: string) => (await rpc<{ keys: unknown[] }>("query", { request_type: "view_access_key_list", finality: "final", account_id: id })).keys.length;
const balance = async (id: string) => BigInt((await viewAccount(id)).amount);

/** A call that must succeed; returns its events from every receipt, the callbacks' included. */
async function call(who: Account, contractId: string, methodName: string, args: object, deposit: bigint, gas = 300n * TGAS) {
  const o = (await who.signAndSendTransaction({ receiverId: contractId, actions: [actions.functionCall(methodName, args, gas, deposit)], waitUntil: "FINAL" })) as unknown as Outcome;
  const failures = [o.status.Failure, ...o.receipts_outcome.map((r) => r.outcome.status.Failure)].filter(Boolean);
  return {
    failures,
    events: o.receipts_outcome
      .flatMap((r) => r.outcome.logs)
      .filter((l) => l.startsWith("EVENT_JSON:"))
      .map((l) => JSON.parse(l.slice("EVENT_JSON:".length)) as NamesEvent & { standard: string })
      .filter((e) => e.standard === "bearer_names"),
  };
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

async function createVault(owner: Account) {
  return owner.callFunction<string>({ contractId: bearer.accountId, methodName: "create_vault", args: { name: null, finish: "ivory" }, deposit: CREATE_DEPOSIT, gas: 100n * TGAS });
}
const breakSeal = (who: Account, id: string) =>
  who.callFunction({ contractId: bearer.accountId, methodName: "break_seal", args: { token_id: id }, deposit: ONE_YOCTO, gas: 30n * TGAS });
const label = (id: string) => `vault-${id.padStart(4, "0")}`;
const price = async (l: string) => BigInt((await view<{ total_yocto: string }>(registry, "get_rent_price", { tla_id: tla.accountId, name: l })).total_yocto);

async function nameVault(who: Account, id: string, l = label(id)) {
  return call(who, names.accountId, "name_vault", { token_id: id, label: l }, await price(l), 240n * TGAS);
}
const withdraw = (who: Account, id: string, amount: bigint) =>
  call(who, names.accountId, "withdraw", { token_id: id, receiver_id: who.accountId, amount: amount.toString() }, ONE_YOCTO, 100n * TGAS);

beforeAll(async () => {
  sandbox = await Sandbox.start({});
  root = new Account("sandbox", sandbox.rpcUrl, DEFAULT_PRIVATE_KEY);

  // Bearer, as deployed and locked.
  const signer = await subAccount(root, "signer", 20n);
  bearer = await subAccount(root, "bearer", 50n);
  await signer.deployContract(readFileSync(join(CONTRACTS, "out", "mock_signer.wasm")));
  await signer.callFunction({ contractId: signer.accountId, methodName: "new", args: { seed: "names" } });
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

  // House of Stake's shared wallet, published as a global contract by account id, as on impl.hosdemo.testnet.
  const impl = await subAccount(root, "impl", 200n);
  await impl.deployGlobalContract(fixture("tla_wallet.wasm"), "accountId");

  // The TLA and its fleet, as spike/tla-testnet.ts sets up bearer-tla.testnet.
  tla = await subAccount(root, "tla", 100n);
  council = await subAccount(tla, "council", 20n);
  const reg = await subAccount(tla, "registry", 30n);
  const ext = await subAccount(tla, "ext", 20n);
  const rec = await subAccount(tla, "rec", 20n);
  registry = reg.accountId;
  await tla.deployContract(fixture("tla_registrar.wasm"));
  await reg.deployContract(fixture("tla_registry.wasm"));
  await ext.deployContract(fixture("tla_extension.wasm"));
  await rec.deployContract(fixture("tla_recovery.wasm"));

  await call(tla, tla.accountId, "new", {
    config: {
      registry: reg.accountId,
      council: council.accountId,
      wallet_impl: impl.accountId,
      hos_extension: ext.accountId,
      recovery: rec.accountId,
      chain_id: "testnet",
      min_balance: (7n * MILLI).toString(),
      min_label_len: 3,
      wallet_timeout_secs: 3600,
    },
  }, 0n);
  await call(ext, ext.accountId, "new", { admin: council.accountId, registry: reg.accountId, recovery: rec.accountId, treasury: council.accountId, council: council.accountId }, 0n);
  // Recovery's watchers are throwaway keys, as on testnet: recovery can never run here.
  const watchers = [KeyPair.fromRandom("ed25519"), KeyPair.fromRandom("ed25519")].map((k) => k.getPublicKey().toString());
  await call(rec, rec.accountId, "new", { owner: council.accountId, signer: signer.accountId, transfer_authority: ext.accountId, watchers, threshold: 2 }, 0n);
  await call(reg, reg.accountId, "new", { admin: council.accountId, hos_extension: ext.accountId, grace_period_ns: (7n * DAY).toString(), treasury: council.accountId, council: council.accountId }, 0n);

  await call(council, reg.accountId, "admin_set_initial_rate", { rate: "5000000" }, 0n);
  const fees = await view<Record<string, string>>(reg.accountId, "get_fee_config");
  const tiers = ["rent_tier_5_usd_micro", "rent_tier_8_usd_micro", "rent_tier_10_usd_micro", "rent_tier_12plus_usd_micro", "sub_fee_per_account_usd_micro"];
  await call(council, reg.accountId, "update_fee_config", { config: { ...fees, max_rate_age_ns: (100n * 365n * DAY).toString(), ...Object.fromEntries(tiers.map((t) => [t, "1000"])) } }, ONE_YOCTO);
  await call(council, reg.accountId, "register_tla", { tla_id: tla.accountId, tla_type: "Open", premium_category: "Standard", licensee: null }, ONE_YOCTO);
  await call(council, reg.accountId, "activate_open_tla", { tla_id: tla.accountId }, 0n);
  await call(council, rec.accountId, "set_registry", { registry: reg.accountId }, ONE_YOCTO);
  await call(council, reg.accountId, "add_recovery_authority", { account_id: rec.accountId }, ONE_YOCTO);

  // The names contract, as deployed and locked.
  names = await subAccount(root, "names", 10n);
  await names.deployContract(readFileSync(join(CONTRACTS, "res", "names.wasm")));
  await names.callFunction({ contractId: names.accountId, methodName: "new", args: { nft_contract: bearer.accountId, registry: reg.accountId, tla: tla.accountId } });

  alice = await subAccount(root, "alice", 50n);
  bob = await subAccount(root, "bob", 50n);
  carol = await subAccount(root, "carol", 20n);
}, 600_000);

afterAll(async () => {
  await sandbox?.tearDown();
});

describe("vault names, on House of Stake's TLA contracts, in a sandbox", () => {
  it("runs the exact code: every fixture matches its pinned hash, and so does every account", async () => {
    for (const [file, c] of Object.entries(TLA_CODE)) expect(codeHash(fixture(file as keyof typeof TLA_CODE)), file).toBe(c.hash);
    expect((await viewAccount(tla.accountId)).code_hash).toBe(TLA_CODE["tla_registrar.wasm"].hash);
    expect((await viewAccount(registry)).code_hash).toBe(TLA_CODE["tla_registry.wasm"].hash);
    expect(await price("vault-0001")).toBeGreaterThan(0n);
  });

  it("names an opened vault: a keyless account on the shared wallet, and only its holder takes the NEAR out (N1, N3)", async () => {
    const id = await createVault(bob);
    await breakSeal(bob, id);
    const named = await nameVault(bob, id);
    expect(named.events.map((e) => e.event)).toContain("named");
    const name = await nameOf(id);
    expect(name).toBe(`${label(id)}.${tla.accountId}`);
    expect(await view<string>(names.accountId, "vault_of", { account_id: name })).toBe(id);

    // The name is a real account with no keys, running House of Stake's wallet, which only the names contract can drive.
    expect((await viewAccount(name!)).global_contract_account_id).toBe(`impl.${root.accountId}`);
    expect(await keysOf(name!)).toBe(0);
    expect(await view<string[]>(name!, "w_extensions")).toContain(names.accountId);

    // Anyone can pay it by name.
    await root.transfer({ receiverId: name!, amount: 50n * MILLI });

    // Named once, for good; a stranger can't take the NEAR; the holder of the opened vault can.
    await expectPanic(
      carol.callFunction({ contractId: names.accountId, methodName: "name_vault", args: { token_id: id, label: "someone-else" }, deposit: 11n * MILLI, gas: 30n * TGAS }),
      "ERR_ALREADY_NAMED",
    );
    const before = await balance(name!);
    const refused = await withdraw(alice, id, 10n * MILLI);
    expect(refused.events.map((e) => e.event)).toEqual(["withdrawal_refused"]);
    expect(refused.events[0].data[0].reason).toBe("not the vault's holder");
    expect(await balance(name!)).toBeGreaterThanOrEqual(before);

    const taken = await withdraw(bob, id, 20n * MILLI);
    expect(taken.events.map((e) => e.event)).toEqual(["withdrawn"]);
    const after = await balance(name!);
    // Exactly 0.02 NEAR left; the account's own gas rewards can only add a little back.
    expect(before - after).toBeLessThanOrEqual(20n * MILLI);
    expect(before - after).toBeGreaterThan(19n * MILLI);
  });

  it("a sealed vault's name goes with it, untouched, until its new holder opens it (N3)", async () => {
    const id = await createVault(alice);
    await nameVault(alice, id);
    const name = (await nameOf(id))!;
    await root.transfer({ receiverId: name, amount: 30n * MILLI });

    // Sealed: nobody takes the NEAR out, the holder included.
    const sealed = await withdraw(alice, id, 10n * MILLI);
    expect(sealed.events[0]).toMatchObject({ event: "withdrawal_refused", data: [{ reason: "the vault is still sealed" }] });

    // Handed on, sealed: the name goes with it, and the former holder is refused.
    await alice.callFunction({ contractId: bearer.accountId, methodName: "nft_transfer", args: { receiver_id: bob.accountId, token_id: id }, deposit: ONE_YOCTO, gas: 30n * TGAS });
    expect(await nameOf(id)).toBe(name);
    expect((await withdraw(alice, id, 10n * MILLI)).events[0].data[0].reason).toBe("not the vault's holder");
    expect((await withdraw(bob, id, 10n * MILLI)).events[0].data[0].reason).toBe("the vault is still sealed");
    const before = await balance(name);

    // Opened by its new holder: now it's theirs to take.
    await breakSeal(bob, id);
    expect((await withdraw(bob, id, 20n * MILLI)).events.map((e) => e.event)).toEqual(["withdrawn"]);
    expect(before - (await balance(name))).toBeGreaterThan(19n * MILLI);
    expect(await vault(id)).toMatchObject({ owner_id: bob.accountId, state: { kind: "opened" } });
  });

  it("refuses to name a vault for someone who doesn't hold it, and refunds them (N2, N7)", async () => {
    const id = await createVault(bob);
    const attached = await price(label(id));
    const before = await balance(alice.accountId);
    const r = await nameVault(alice, id);
    expect(r.events[0]).toMatchObject({ event: "naming_refused", data: [{ reason: "not the vault's holder" }] });
    expect(await nameOf(id)).toBeNull();
    expect(await view(names.accountId, "pending_of", { token_id: id })).toBeNull();
    // Refunded: alice is out only her gas, not the rent.
    expect(before - (await balance(alice.accountId))).toBeLessThan(attached);
  });

  it("keeps each vault's own label for that vault, and refuses labels the registry wouldn't rent (N6)", async () => {
    const id = await createVault(alice);
    await expectPanic(
      alice.callFunction({ contractId: names.accountId, methodName: "name_vault", args: { token_id: id, label: "vault-0042" }, deposit: 11n * MILLI, gas: 240n * TGAS }),
      "ERR_LABEL_RESERVED",
    );
    for (const bad of ["Bad_Label", "-edge", "ab"])
      await expectPanic(
        alice.callFunction({ contractId: names.accountId, methodName: "name_vault", args: { token_id: id, label: bad }, deposit: 11n * MILLI, gas: 240n * TGAS }),
        "ERR_BAD_LABEL",
      );
    expect(await nameOf(id)).toBeNull();
  });
});
