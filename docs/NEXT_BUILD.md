# The next build

**Status:** design draft, 6 Dec 2026. Nothing here is built. · **For:** the team, and the firm that
does the independent audit, which reviews this build before it ships.

Every Bearer contract is locked, so nothing found by the [internal audit](AUDIT_INTERNAL.md) can be
fixed where it is deployed. This document designs the build that fixes it: new contracts, deployed
beside the old ones, audited independently, then locked in turn.

## What it is

- **Eight new contracts** with the same jobs as today's: the core, market, lending, schedule,
  switch, standing payments, names and earnings.
- **The same rules.** The eight rules of the [spec](SPEC.md) don't change. A vault still changes
  hands only while sealed, and still gets no signature until it's opened.
- **Every contract finding from the internal audit closed,** or named below as one a contract can't
  close.
- **Ready for mainnet Bitcoin,** which the locked build was never meant for.

## What it isn't

- **Not an upgrade.** The locked contracts keep running, and vaults in them stay where they are.
  A holder who wants the new build opens the old vault and moves its coins into a new one, which
  [Reseal](features/reseal.md) already does.
- **Not a place for new features.** Staking and holdings, on the `v2` branch, stay out. Each change
  here answers a finding, the spec's `reference` field, or mainnet.
- **Not shipped before the independent audit** ([scope](AUDIT_SCOPE.md)). Testnet deployments for
  testing keep their keys until then, and are marked as unaudited wherever they appear.

## Where the code goes

`contracts/<name>/src` is pinned to each locked commit, and CI rebuilds the core from it. The new
sources go in `contracts/v2/<name>/`, in the same Cargo workspace, so the locked sources stay
byte-identical and both builds are tested together.

Shared code moves into one library crate, `contracts/v2/common`:

- the vault view's types, which all seven modules copy by hand today;
- the stray-return logic, which five modules repeat;
- address and dust checks, so standing payments refuses at planning what the core would refuse
  later (C3).

All eight are built without near-sdk's `wee_alloc` feature, the one flagged dependency that reaches
a deployed contract.

## The core

### Bitcoin values (C1)

A segwit v0 signature commits to its own input's value, not to the others'. A caller who misstates
the other inputs in several requests can join the honest signatures into a transaction with a fee
far above anything the contract checked.

The contract can't see Bitcoin, so it can't check a stated value. Three ways to close this:

| Option | What it does | Cost |
|---|---|---|
| One input per request, where someone else pays | A one-input signature commits to its coin, its value and every output, so nothing can be joined | A payment and its fee must fit in one coin |
| Pin each coin's first stated value | The core refuses a later request that states the same coin differently | Whoever picks the coins can state one wrongly and lock it for good |
| Taproot (BIP-341) | Every signature commits to every input's value | Needs BIP-340 signatures from the signer |

**Proposed: one input per request, in standing payments.** It closes C1 there with no new state and
no way to lock a coin. A misstated value then yields a signature Bitcoin rejects, and the payee has
used up a payment for nothing.

The holder's own withdrawals keep up to `max_btc_inputs` inputs: only the holder pays their fee.
The spec gains a line for integrators: a contract that lets anyone but the party paying the fee
choose Bitcoin inputs MUST allow one input per request.

Taproot is the better answer for a token standard, because it puts the guarantee in the core.
Bearer uses the signer's ECDSA and Ed25519 keys today and hasn't confirmed that it signs BIP-340.
That is the first thing to check. If it does, the core moves to Taproot addresses and the one-input
rule becomes a second line of defence.

### The view (A1)

`nft_transfer_call` makes the receiver the holder before the receiver has accepted. A buyer who
checks in that gap sees a sealed vault that is theirs, and may lose it two receipts later.

- The vault record gains `settling_from: Option<AccountId>`, set by `nft_transfer_call` and cleared
  by `nft_resolve_transfer`.
- The view shows it. The receiver's check gains a fourth condition: `settling_from` is empty.
- The new modules read it too. Earnings and names refuse a claim while it's set, so a contract
  can't claim a vault's NEAR during a transfer it then declines.

### The signer (B1, A2, B5)

The locked build fixes the signer's gas, deposit and answer format for good.

- **Gas and deposit:** each `withdraw_*` takes `sign_gas` and `sign_deposit` from the caller, with
  today's values as the floor. If NEAR raises either, callers pass more.
- **Answers:** parsing ignores fields it doesn't know and accepts the recovery id as a number or a
  string. Every signature is still checked against the vault's key, so lenient parsing can't
  accept a wrong one.
- **Guards:**
  - a recovery id above 1 is refused before it's used;
  - hex is digits and `a`–`f` only, with no sign;
  - the Solana key is checked as a 32-byte Ed25519 key before it's stored, as the other two keys
    already are.

What stays frozen: the signer's account, the method name and the request's shape. A contract in
between that could be changed would break rule 8, so this risk is stated, not removed.

### Smaller changes

| Finding | Change |
|---|---|
| A3 | The owner-write test reads every file under `src/` from disk, with whitespace removed, so a new file or a split line can't slip past |
| A4 | Names refuse control characters, direction overrides and invisible characters: the list the SDK strips today |
| A5 | The storage reserve counts the enumeration record |
| A6, B7 | Deposits are exact. `create_vault` and `withdraw_*` refuse more as well as less |
| B7 | The dust limit follows the output's script: 294 sats for a 20-byte program, 330 for 32 bytes, and the general formula for anything else |
| A7 | A transfer to the contract's own account is refused |
| B3 | The Bitcoin network is set at `new` and shown in the config view. A testnet build refuses `bc1`, a mainnet build refuses `tb1` |
| Spec | Each token's `reference` and `reference_hash`, built by the contract at mint, as the [spec](SPEC.md#future-possibilities) describes |

## Standing payments

- **One Bitcoin input per payment (C1),** as above. The giver funds the vault with coins large
  enough to pay from, and the page says so.
- **A grace period after the last payment (C2).** An irrevocable plan binds the giver until the
  last payment was signed and a set time has passed. Proposed: 72 hours on Bitcoin, 1 hour on Base
  and Solana. Without it the giver can replace the last payment before it confirms.
- **Planning refuses what the core would refuse (C3).** It uses the shared address and dust checks,
  and reads the chain ids the core signs for when the plan is made.
- **Relays for NEAR (F1).** A vault that has paid never leaves this contract, so nobody can claim
  its earnings or its name's NEAR. Two new methods, for the giver only:
  - `claim_earnings` claims from the earnings contract and passes the NEAR to the giver;
  - `withdraw_name` asks the names contract to send the name's NEAR where the giver says.

  The payee's rights don't change: they are owed the plan's payments and nothing else.

## The escrows: market, lending, schedule, switch

### One return at a time (D1, D2, E4)

Each module can send back a vault that arrived without instructions. It reads the holder in one
block and sends the vault in the next. A second return, timed well, can send away a vault that has
since come back with a real request, leaving a record without its vault.

The rule for the new build: **from the moment a module decides to send a stray vault away until
that send has resolved, it accepts no deposit of that vault and starts no second return.**

- A `returning` set holds the vault's id from the decision to the send's callback.
- `nft_on_transfer` refuses a vault in that set, so the core hands it straight back.
- The return method refuses a vault in that set.
- Lending's `fund` reads the core first and pays the borrower only if the contract holds the vault,
  sealed, with nothing settling. Otherwise the lender's NEAR comes back. That costs one more
  receipt, and it means a lender is safe even if the marker has a gap nobody has found.

The logic lives once, in the shared crate, with one test suite.

### Recipients that exist (E1, E2, E5)

- **At scheduling and arming:** the module probes the recipient before it accepts the vault. A
  missing account sends the vault back. An implicit account passes, since only its key's holder can
  use it.
- **At release:** an account can still be deleted later. If the probe fails then, the record
  becomes `Undeliverable`. Nobody can call `release` on it again. Only the giver, or the switch's
  owner, can leave that state: by taking the vault back or by naming a new recipient.

This gives up one case on purpose. A recipient who deletes their account and makes it again can't
collect without the giver. The alternative is today's behaviour, where the vault goes to whoever
registers the name first.

### Smaller changes

- **Blocked receivers (E3):** each module takes, at `new`, the accounts of the other Bearer
  contracts, and refuses them as a recipient or beneficiary.
- **No leftover deposits (D3, E6):** a prepaid balance is a whole number of record deposits, so a
  1-yoctoNEAR remainder can't keep a record alive.

## Names and earnings

- **Money owed is tracked (F2).** The names contract counts what it owes: deposits on their way to
  the registry, and refunds held for `claim`. A refund is paid only from what is left after that.
  When the registry holds the money, the refund waits for `reclaim` and isn't fronted.
- **One naming per label at a time (F4).** A label being rented is locked until its rent settles,
  and the rent's own result is checked as well as the registry's record.
- **Exact price (F5).** `name_vault` returns anything above the registry's quote.
- **Funders pull (F3).** A claim that closes streams credits each funder's record deposit to a
  balance they collect themselves. The claim's cost no longer grows with the number of funders.

## What a contract can't fix

- **F6:** `vault-NNNN` labels are reserved only inside Bearer. The registry is House of Stake's.
- **B4:** a withdrawal marked failed means no signature reached the contract. One may still exist.
- **The frozen parts of the signer interface,** above.
- **A recipient's own account.** The contract can check that it exists, not who controls it.

Each stays in the [threat model](THREAT_MODEL.md) as a stated limit.

## The spec

Proposed version: **1.1.0**. The rules don't change, `settling_from` and `reference` are
additions, and a receiver written for 1.0.0 still reads the view. The receiver's check and the
one-input line are new text. Events keep `standard: "bearer"`, with the new version.

## How it's tested

- **The three "known weaknesses" tests turn around.** C1, B3 and C2 assert today's behaviour
  against the locked build. Against the new build they assert the opposite, and both sets run.
- **The races get reproduced.** A helper contract that sends receipts in a chosen order across
  blocks proves D1, D2 and E4 against the locked modules, then fails against the new ones.
- **F2 runs** through House of Stake's registry in the sandbox.
- **The modules get fuzzed.** Today only the core's seal is ([fuzzing](FUZZING.md)). The escrows'
  rule is: a record exists only while the contract holds its vault.
- **The missing gas measurement:** `nft_resolve_transfer` with a full custody log.
- **Everything the locked build passes,** unit and sandbox, passes on the new one.

## Order of work

1. Confirm what the signer can sign for Bitcoin. It decides between Taproot and one input.
2. The shared crate and the core, with the spec at 1.1.0.
3. The four escrows, with the race tests.
4. Standing payments, then names and earnings.
5. Testnet deployment with keys kept, the SDK and site pointed at it behind a setting.
6. Freeze the sources and hand them to the independent auditor.
7. Fix what they find, build reproducibly, deploy, lock.
8. Mainnet, after the one-vault proof on the locked build has run.

## Decisions for the team

| Decision | Proposed |
|---|---|
| How to close C1 | One input per standing payment now; Taproot if the signer supports it |
| Grace period after the last payment | 72 hours on Bitcoin, 1 hour on Base and Solana |
| Who can leave `Undeliverable` | The giver or the switch's owner only |
| Spec version | 1.1.0 |
| Mainnet Bitcoin in this build | Yes, set at `new` |
| Staking and holdings from the `v2` branch | Not in this build |
| Testnet account names | Open. `bearer.testnet` has no keys, so the new contracts can't be its sub-accounts |

## Every finding, and where it's answered

| Findings | Section |
|---|---|
| C1 | [Bitcoin values](#bitcoin-values-c1) |
| A1 | [The view](#the-view-a1) |
| B1, A2, B5 | [The signer](#the-signer-b1-a2-b5) |
| A3, A4, A5, A6, A7, B3, B7 | [Smaller changes](#smaller-changes) |
| C2, C3, F1 | [Standing payments](#standing-payments) |
| D1, D2, E4 | [One return at a time](#one-return-at-a-time-d1-d2-e4) |
| E1, E2, E5 | [Recipients that exist](#recipients-that-exist-e1-e2-e5) |
| E3, D3, E6 | [The escrows' smaller changes](#smaller-changes-1) |
| F2, F3, F4, F5 | [Names and earnings](#names-and-earnings) |
| F6, B4 | [What a contract can't fix](#what-a-contract-cant-fix) |

The G findings are in the site, the SDK and the MCP server, and were fixed there.
