# Fuzzing the seal

**For:** anyone deciding how far to trust Bearer's core rule, an auditor first.
**Code:** [`contracts/bearer/tests/seal_fuzz.rs`](../contracts/bearer/tests/seal_fuzz.rs),
[`scripts/seal-mutants.sh`](../scripts/seal-mutants.sh) · **Runs:** in CI on every push

Bearer's whole promise is one rule: a sealed vault can change hands but can't be signed for, and
breaking the seal is final. The sandbox tests and the testnet attacks check that rule on the paths
we thought of. The fuzzer checks it on paths nobody chose.

## What it does

It drives the Bearer contract's own Rust code through random sequences of everything anyone can
do to it, by owners and by strangers, with right and wrong deposits and gas:

- create vaults, fetch their keys, transfer them, transfer-and-call them to a receiving contract;
- break seals, and withdraw on Bitcoin, Base and Solana, with valid and invalid parameters;
- and every callback the contract asks for (the derived keys, the signatures, the receiver's
  answer) arrives later, in a random order, with a random result: success, failure, nonsense, or
  a well-formed signature that isn't the vault's.

The receiving contract can act while a transfer-and-call is in flight: pass the vault on, or break
its seal before deciding whether to hand it back. A call that panics is rolled back, as on chain.

After every step it checks, from the contract's own views and the receipts it created:

| | Property |
|---|---|
| **I1** | A vault's state only ever changes from sealed to opened, and the opened record (when, by whom) never changes |
| **I2** | A vault changes hands only while sealed, so an opened vault never moves, on any path, including a receiver handing one back |
| **I3** | A `sign` request reaches the signer only from a withdrawal by the owner of an opened vault, and the vault's count goes up by exactly the number of requests |
| **I4** | A sealed vault has 0 signatures requested, 0 withdrawals and no withdrawal records |
| P1 | Only the owner opens a vault, only a sealed one, and only with `break_seal` |
| P2 | The signature count never goes down |
| P3 | Callbacks never panic, whatever the signer or the receiver answers (threat T9) |
| P4 | The custody log ends with the current owner |

I1 to I4 are the invariants in the [threat model](THREAT_MODEL.md). Each run also has to have
done the things that matter (broken seals, hand-overs, refused moves of opened vaults, refused
withdrawals from sealed ones, signature requests, vaults handed back by a receiver), or it fails:
a fuzzer that never reaches the interesting states would pass for the wrong reason.

## It tests the locked code

The fuzzer runs on `contracts/bearer/src`, and CI checks that this folder is identical to the
commit `bearer.testnet` was built from, `71f194e`. The locked contract's wasm is built from that
source; the fuzzer adds a test beside it and changes none of it.

What it can't reach are the checks NEAR adds at a contract's entry points (`#[private]` on
callbacks, `#[payable]`), which aren't part of the Rust methods it calls. The sandbox tests run the
real wasm and cover those.

## It notices a broken seal

A fuzzer that passes proves little unless it would fail on a broken contract. `seal-mutants.sh`
copies the contracts, removes one guard, and runs the fuzzer against the broken copy, nine times.
All nine are caught, most within the first random sequence:

| The broken copy | Caught by |
|---|---|
| An opened vault can be transferred | I2, at step 66 |
| A sealed vault can withdraw ETH | I4, at step 8 |
| A sealed vault can withdraw BTC | I4, at step 17 |
| A sealed vault can withdraw SOL | I4, at step 10 |
| Anyone can act as the owner | I3, in the second sequence |
| An opened vault can be opened again | I1, at step 64 |
| A receiver that opened the vault can still hand it back | I2, in the 17th sequence |
| A withdrawal isn't counted | I3, at step 62 |
| A hand-over isn't logged | P4, at step 61 |

CI runs the mutants on every push too, so the fuzzer can't quietly stop catching them.

## Results

No property has broken.

| | Every push (CI) | One long run |
|---|---|---|
| Sequences × steps | 2,000 × 80 | 50,000 × 100 |
| Steps in all | 160,000 | 5,000,000 |
| First seed | 12,493,538 | 1,000,000 |
| Vaults created | 11,242 | 292,546 |
| Seals broken | 4,142 | 127,184 |
| Hand-overs | 11,915 | 370,474 |
| Moves of opened vaults, refused | 10,644 | 365,086 |
| Withdrawals from sealed vaults, refused | 43,063 | 1,327,790 |
| Signature requests | 7,476 | 268,492 |
| Callbacks delivered | 23,708 | 716,979 |
| Vaults handed back by a receiver | 1,936 | 63,223 |

The CI column is the same fixed seeds every time, counted on a local run of the same 2,000
sequences; the long run (5 December 2026, a release build, 405 seconds) used seeds CI never runs.

## Run it

```bash
cargo test --manifest-path contracts/Cargo.toml -p bearer --test seal_fuzz -- --nocapture
BEARER_FUZZ_CASES=50000 BEARER_FUZZ_STEPS=100 BEARER_FUZZ_SEED=1000000 \
  cargo test --release --manifest-path contracts/Cargo.toml -p bearer --test seal_fuzz -- --nocapture
./scripts/seal-mutants.sh
```

A failure prints its seed and every step that led to it, so it can be replayed exactly.

## What it doesn't do

- **Not an audit.** It checks the properties above, as written. A property nobody wrote down isn't
  checked, and an audit asks different questions.
- **Not the chains.** Signatures here are never valid ones, so it doesn't check that a signed
  withdrawal is right; the sandbox tests verify each signed transaction with independent libraries.
- **Random, not exhaustive.** Many sequences, but not every one.
