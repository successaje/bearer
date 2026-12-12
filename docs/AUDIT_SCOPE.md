# Audit scope

**Status:** scoped; no auditor engaged · **For:** a security firm quoting the work, a grant reviewer
weighing it, and anyone checking what an audit of Bearer would and wouldn't cover.

An independent audit comes before any launch beyond small amounts ([roadmap](ROADMAP.md)): Bitcoin
on mainnet, and sales on the site above their 10 USDC cap. This page says what to audit, in what
order, what to look at hardest, and what the auditor gets to start with.

## What changes after an audit, and what can't

Every Bearer contract on testnet is locked: no access keys, no upgrade method. A finding can't be
patched into a locked contract. It's fixed in a new, versioned build, which is reproducibly built,
deployed beside the old one and locked in turn ([spec, versioning](SPEC.md#versioning)). The mainnet
contracts would be those new builds. The testnet builds stay as they are, with the report saying
which findings apply to them.

## Phase 1: the core contract

| | |
|---|---|
| Source | [`contracts/bearer/src`](../contracts/bearer/src), 12 files, about 2,100 lines of Rust before inline tests |
| Commit | `71f194ec6a5ade7fd8f3bc37b30b11c47981652d` (CI fails if the source ever differs from it) |
| Deployed | `bearer.testnet`, locked; code hash `PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S`, cargo-near 0.22.0's reproducible build |
| Libraries | near-sdk 5.30.1, near-contract-standards 5.30.1 |
| What it must do | The [spec](SPEC.md): eight rules, invariants I1 to I5 and threats T1 to T19 in the [threat model](THREAT_MODEL.md) |

Everything else builds on this contract, and a flaw in it reaches every vault, so it comes first and
alone.

**Where to look hardest:**

1. **The seal gate on every change of holder.** `transfer.rs` is meant to be the only code that
   changes an owner, including a token returned through `nft_transfer_call` and
   `nft_resolve_transfer`. A unit test greps the other files for owner writes; an auditor should
   confirm there's no path the test can't see.
2. **Signature requests and their count.** Every `sign` call must come from a `withdraw_*` method
   that saw an opened vault and its holder (I3), and `signatures_requested` must be 0 while sealed
   and exact after it (I4). This includes retries, failed signatures, and callbacks, which must never
   panic (T9). Each returned signature is checked against the vault's derived key before it's stored
   (T17).
3. **What the contract signs.** It builds every payload itself (T7), and a mistake here signs bytes
   that move coins some other way than the holder asked:
   - Bitcoin: BIP-143 P2WPKH, `SIGHASH_ALL`, change only to the vault's own address, at most 4
     inputs, testnet4 addresses only;
   - Base: an EIP-1559 type-2 native transfer, on allowlisted chain ids only;
   - Solana: one SystemProgram transfer with a recent blockhash, so no durable nonce.
4. **Derivation paths.** Built only from the token ID and a fixed chain tag, and unique per token and
   chain (I5, T8): a collision would let one vault sign for another's addresses.
5. **Storage and gas.** Every call that grows state must pay for it (T12, marked "partly" in the
   threat model). The minimum gas for creating a vault and for each withdrawal must be enough that
   the three key requests and their callbacks can't run short.
6. **No privileged surface.** No owner, admin, pause, upgrade or raw-sign method (T11). A sandbox
   test checks that the wasm exports exactly the expected methods.

## Phase 2: the modules

Seven contracts built on the core, each holding vaults for a purpose. Each is locked on testnet with
its own reproducible build ([`/proof`](https://bearervault.xyz/proof) lists their hashes and
commits).

| Contract | Account | What it does | Lines | Unit tests | Sandbox tests | Threats |
|---|---|---|---|---|---|---|
| [`standing`](../contracts/standing) | `bearer-standing.testnet` | Pays a fixed amount from a vault every period | about 1,070 | 41 | 16 | P1 to P12 |
| [`market`](../contracts/market) | `bearer-market.testnet` | Holds a listed vault in escrow until it sells | about 520 | 14 | 15 | M1 to M10 |
| [`lend`](../contracts/lend) | `bearer-lend.testnet` | Holds a pledged vault until the loan is repaid or due | about 660 | 22 | 16 | L1 to L11 |
| [`schedule`](../contracts/schedule) | `bearer-schedule.testnet` | Hands a vault on, sealed, on a set date | about 550 | 14 | 13 | S1 to S10 |
| [`switch`](../contracts/switch) | `bearer-switch.testnet` | Hands a vault on if its holder stops checking in | about 620 | 18 | 13 | D1 to D11 |
| [`names`](../contracts/names) | `bearer-names.testnet` | Holds the lease on a vault's NEAR account name | about 480 | 23 | 5 | N1 to N10 |
| [`earn`](../contracts/earn) | `bearer-earn.testnet` | Streams NEAR to a vault; whoever holds it claims | about 470 | 26 | 6 | E1 to E12 |

**In this order:**

1. **Standing payments first.** It's the only module that breaks a vault's seal and requests
   withdrawals through the core, so its key holder, if it had one, could withdraw from opened vaults
   (P12). Settlement reads the core's withdrawal record at the index it expected (P4), and that's
   where a mistake would pay twice or not at all.
2. **Then market and lending,** which hold sealed vaults and NEAR at the same time.
3. **Then schedule and switch,** which hand a vault on without its holder present.
4. **Then names and earnings,** which hold no vaults: a lease and a balance per vault.

**For every module:**
- `nft_on_transfer` must accept only the core contract (no faked listings or plans);
- the vault must go back to the right account on every path, including refusals and failed
  callbacks;
- NEAR must add up: deposits, refunds and payouts;
- time must be handled right: due dates, periods and check-ins;
- there must be no admin.

## Out of scope

- **NEAR itself and its MPC network.** Bearer trusts both ([what you are trusting](THREAT_MODEL.md#what-you-are-trusting)).
- **Other teams' contracts:**
  - House of Stake's TLA and wallet code, which vault names run on, pinned by hash;
  - `intents.near`, the NEAR Intents Verifier.
- **The web app, the SDK and the MCP server,** apart from optional phases 3 and 4 below. None can
  move a vault without its holder's key.
- **The risk note** (A1 to A8), an off-chain model's answer.
- **The sandbox mocks** (`mock-signer`, `mock-receiver`, `mock-ft`).

**Optional phase 3: key handling in client code.** A Bearer link is a key, so the code that makes,
stores and signs with one deserves its own review:
- `@bearervault/sdk/link`;
- the site's link and pass-on storage (`apps/web/src/lib/vault/bearer-link.ts`, `send-link.ts`);
- the MCP server's `writer.ts`.

**Optional phase 4: the mainnet sale flow.** Since 10 December the site sells and buys sealed vaults
on mainnet through NEAR Intents, capped at 10 USDC per offer until this audit
([INTENTS_SALE.md](INTENTS_SALE.md)). The flow holds no key: every message and transaction is signed
in the person's own wallet. But it builds what they sign, so a mistake could have a seller sign the
wrong terms or send a vault somewhere the buyer didn't ask. About 2,000 lines of TypeScript:
- `@bearervault/sdk/offers` and `@bearervault/sdk/intents` (`packages/sdk/src/offers.ts`,
  `intents.ts`);
- the site's Sell and Buy: `apps/web/src/lib/mainnet/` and
  `apps/web/src/components/mainnet/mainnet-trade.tsx`.

What to confirm: a seller's signed offer names exactly the vault, price and expiry the page shows; a
buyer's half pays only that price for that vault, which is withdrawn to the buyer; a cancelled offer
can never settle; and the site refuses any offer over the cap, which is the site's own check, since
the Verifier has none. The tests are `packages/sdk/src/offers.test.ts` (26) and the 23 Intents
sandbox tests in `contracts/tests/intents.test.ts`, run against the code deployed at `intents.near`
and, for the site's buttons, at `social.near`.

## Known limits, stated up front

- **Storage:** T12 is only partly covered.
- **Bitcoin:** the core shows and accepts only testnet4 (`tb1`) addresses, on purpose, but its
  signatures aren't tied to a network, so that check guards against typos, not mainnet coins
  ([internal audit](AUDIT_INTERNAL.md), B3). Mainnet Bitcoin needs a new build anyway.
- **History:** each vault keeps its last 16 holders on-chain; older ones live in events.
- **Retries:** after a retry, two signatures can exist for one withdrawal. Both pay the same holder
  from the same coins or nonce, so at most one confirms (T10).
- **Lending:** there's no price oracle and no liquidation before the due date (L11).
- **Names:** a vault name has to be renewed, and none can be after 2126. House of Stake can change
  the shared wallet code (N8, N10).
- **Fees:** there's no protocol fee in any contract ([spec, fees](SPEC.md#fees)).

## What the auditor gets

- **The rules:** the [spec](SPEC.md), the [threat model](THREAT_MODEL.md) with the test behind each
  threat, and the [decisions](DECISIONS.md) and [spikes](SPIKES.md) behind the design.
- **Tests,** run on every push:
  - `pnpm test:contracts` runs the unit tests (180 across the eight contracts) and the sandbox tests
    (140 in 10 files, against the locked wasm);
  - the core's seal fuzzer ([FUZZING.md](FUZZING.md)): 2,000 random call sequences per push, and one
    5-million-step run;
  - `scripts/seal-mutants.sh`, which plants 9 bugs; the tests catch all 9.
- **Builds:** CI rebuilds every locked contract from its commit and compares the hash with the
  deployed code.
- **Live claims:** `pnpm verify` re-checks 74 claims against the chains.
- **Real attempts on testnet,** each refused: [`/v/1#attack-lab`](https://bearervault.xyz/v/1#attack-lab)
  and `contracts/tests/spike/reports`.

## Already done

An internal review, by AI agents and checked by the team, covered phases 1 to 3:
[AUDIT_INTERNAL.md](AUDIT_INTERNAL.md). It found three high-severity problems in the modules (none
breaks the seal), proved three findings with tests against the locked code, and lists what the next
build must change. It doesn't replace this audit.

## Not decided yet

- **Who and when.** No firm is named here until one is engaged.
- **Funding.** The roadmap plans to fund the audit with a NEAR ecosystem grant.
- **Publishing the report.** Proposed: in this repository, findings and fixes included, with each
  fixed build's commit and code hash.
