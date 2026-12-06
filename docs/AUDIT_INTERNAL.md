# Internal audit

**Status:** done on 6 Dec 2026, against `next` at `ddb4edf` · **For:** anyone deciding whether to trust
Bearer with value, the firm that does the independent audit, and the next build.

This is Bearer reviewing itself. It doesn't replace the independent audit
([AUDIT_SCOPE.md](AUDIT_SCOPE.md)): the reviewers were AI agents (Claude Code), and the team checked
their findings. It did find real problems. Three are proven with tests against the code as it is
deployed today.

## Summary

| | Findings | Proven by a test | Fixed or mitigated outside the contracts |
|---|---|---|---|
| High | 3 | 1 | 3 |
| Medium | 6 | 1 | 3 |
| Low | 18 | 1 | 10 |
| Informational | 12 | 0 | 2 |

What holds: **nobody found a way to break the seal.** On every path that can change a vault's
owner, rules 1, 2, 4 and 5 of the [spec](SPEC.md) held. Every `sign` request comes after the holder
and opened checks. The counters are honest. Each returned signature is checked against the vault's
key. The Bitcoin, EVM and Solana encodings are correct.

What doesn't hold, in short:

- **Standing payments' Bitcoin fee cap can be beaten (C1).** Segwit v0 signatures commit only to
  their own input's value, so a payee can splice signatures from several collects into one
  transaction with a far larger fee. New plans no longer pay in Bitcoin.
- **A loan request can outlive its vault (D1).** A race can leave a request whose vault the lending
  contract no longer holds, and a lender who funds it pays for nothing.
- **An unregistered schedule recipient can be claimed by anyone (E1).** Whoever registers the name
  first gets the vault. The threat model said this was handled; it wasn't.
- **Several smaller things:** NEAR locked for good when a vault is opened inside standing payments
  (F1), a draining attack on the names contract (F2), and a site Cancel button that could forget the
  only key to a vault (G1, now fixed).

Every contract is locked, so no fix can go into a deployed contract. Fixes went where they can: the
site, the SDK, the MCP server and the docs. The rest are requirements for the next build, listed at
the end.

## How it was done

1. **Seven reviewers in parallel**, one per area of [AUDIT_SCOPE.md](AUDIT_SCOPE.md):
   - the core contract's custody and seal;
   - its signing and payloads;
   - standing payments;
   - market and lending;
   - schedule and switch;
   - names and earnings;
   - the off-chain code that handles link keys, plus the site's server routes.

   Each read the code and the library sources it relies on, read-only, and reported each finding
   with its location, a scenario, a confidence and a test that would prove it.
2. **Every finding checked against the code** by the team before it counted. Where a reviewer's
   "checked and sound" note was wrong, it's corrected here: the signing reviewer said a misstated
   Bitcoin input value "hurts only the caller", and C1 proves otherwise.
3. **Proven where a deterministic test can show it:** three sandbox tests, under "internal audit:
   known weaknesses of the locked build" in `contracts/tests/vault.test.ts` and `standing.test.ts`.
   They run against contracts built from the locked sources, and assert today's behaviour. A fixed
   build's tests should turn them around.
4. **Live exposure on testnet,** read-only: of 2 schedules, 1 switch, 7 loans and 12 listings, none
   names a missing account or a vault its contract doesn't hold.
5. **Dependencies:**
   - `pnpm audit` against npm's advisories;
   - the 281 Rust crates in `contracts/Cargo.lock` against RustSec, through OSV;
   - `cargo tree` to see which flagged crates end up in a deployed wasm.

The sources audited are byte-identical to each contract's locked commit:

| Contract | Locked commit |
|---|---|
| bearer | `71f194e` |
| market | `579df21` |
| lend | `883873d` |
| schedule | `47b5d25` |
| switch | `c74b2c8` |
| standing | `f4420f1` |
| names | `adfc12a` |
| earn | `b96ec26` |

`contracts/res/bearer.wasm` matches `SHA256SUMS`.

## Findings

Severity is the team's call after checking. Status:
- **Proven:** a test shows it.
- **Confirmed:** traced end to end in the code.
- **Likely:** traced, but it depends on receipt timing that wasn't reproduced.

| ID | Severity | Area | Finding | Status | Done about it |
|---|---|---|---|---|---|
| C1 | High | Standing | A payee can beat the Bitcoin fee cap and burn the vault's Bitcoin | Proven | The site and SDK no longer make Bitcoin plans; existing ones still pay; next build |
| D1 | High | Lending | A stale return can leave a loan request without its vault; a lender who funds it loses the principal | Likely | Site and SDK refuse to fund unless the contract holds the vault; none affected on testnet |
| E1 | High | Schedule | An unregistered recipient's name goes to whoever registers it | Confirmed | Site and SDK refuse recipients that don't exist; S5 corrected; none affected |
| A1 | Medium | Core | During `nft_transfer_call` the receiver shows as holder for a block or two, even if the vault goes back | Confirmed | Spec's receiver's check corrected; seal API cache cut to 5 s |
| C2 | Medium | Standing | An irrevocable plan stops binding the giver when its last payment is signed, so the giver can replace that payment before it confirms | Proven | P5 corrected; next build |
| F1 | Medium | Earnings, names | NEAR streamed or paid to a vault opened inside standing payments is locked for good | Confirmed | SDK refuses new streams to such a vault; E8 and earn.md corrected |
| F2 | Medium | Names | Refunds are paid from money that belongs to others, so the contract can be drained and a holder's naming blocked for good | Likely | Documented; next build |
| G1 | Medium | Site | Cancel could forget a link's only key while the vault was landing in it | Confirmed | Fixed |
| B1 | Medium | Core | The signer's gas, deposit and answer format are frozen into a contract nobody can change | Confirmed | Documented; next build |
| A2 | Low | Core | An unusual answer from the signer can leave a vault unable to sign on Solana, or a withdrawal pending | Confirmed | Next build |
| A3 | Low | Core | The test meant to stop new owner-changing code misses four files and multi-line writes | Confirmed | T2 corrected; next build |
| A4 | Low | Core | Vault names can carry control characters and direction overrides | Confirmed | Fixed for display (SDK and site) |
| B3 | Low | Core | The `tb1` check is about address format, not a network: signatures work on Bitcoin mainnet too | Proven | Seven docs, /proof and the mainnet script corrected |
| C3 | Low | Standing | Planning accepts terms Bearer will always refuse | Confirmed | Documented; the SDK can't produce the chain-id case |
| D2 | Low | Market | D1's race can leave a listing that can never be bought, delisted or listed again | Likely | Documented |
| E2 | Low | Switch | A beneficiary missing at release can be registered by someone else while the owner is silent | Confirmed | Site and SDK require an existing account; D7 and site copy corrected |
| E3 | Low | Schedule, switch | Naming another Bearer contract as recipient makes the vault bounce forever | Confirmed | SDK refuses Bearer's own contracts |
| E4 | Low | Schedule, switch | D1's race leaves a schedule or switch for a vault the contract no longer holds | Likely | Documented |
| F3 | Low | Earnings | A claim closing many streams from different funders runs out of gas at 100 Tgas | Likely | SDK claims with 300 Tgas |
| F4 | Low | Names | A second naming of the same label can be credited with the first one's lease | Confirmed | Documented |
| F5 | Low | Names | An overpayment to `name_vault` stays in the contract | Confirmed | Documented |
| F6 | Low | Names | `vault-NNNN` labels are reserved only inside Bearer | Confirmed | Documented |
| G2 | Low | Site | The paid NEAR AI routes had no rate limit, and junk requests used up the relay's | Confirmed | Fixed |
| G3 | Low | Site | No CSP, `nosniff` or framing policy on an origin that keeps keys in web storage | Confirmed | `nosniff`, Referrer-Policy and a sandbox CSP on SVGs added; `/claim` and the holders pages can't be framed; the rest waits on wallets (see decisions) |
| G4 | Low | Site | A link's key outlives the tab, despite the copy | Confirmed | Copy and doc corrected |
| G5 | Low | MCP | `send_as_link` put the link in its result three times | Confirmed | Fixed: once |
| G6 | Low | Site | Passing a vault on swept the NEAR other vaults in the same link needed | Confirmed | Fixed |
| A5 | Info | Core | The storage reserve leaves out one enumeration record; the deposit covers it | Confirmed | Next build |
| A6 | Info | Core | A deposit above 0.05 NEAR to `create_vault` is kept | Confirmed | Next build |
| A7 | Info | Core | Sending a vault to the core contract itself locks it forever | Confirmed | SDK refuses |
| B4 | Info | Core | "Failed" means no signature reached the contract, not that none exists; T10 relies on clients | Confirmed | T10 corrected |
| B5 | Info | Core | Hex parsing accepts a leading `+`; records can echo non-canonical strings | Confirmed | Next build |
| B7 | Info | Core | Excess withdraw deposits are kept; 330 sats is under dust for 40-byte witness programs | Confirmed | Next build |
| D3 | Info | Market, lending | A 1-yoctoNEAR leftover deposit keeps a record the contract pays for | Confirmed | Next build |
| E5 | Info | Switch | Repeated `release` calls on a due switch with a missing beneficiary keep the owner out | Likely | Next build |
| E6 | Info | Schedule, switch | Same as D3 | Confirmed | Next build |
| G7 | Info | Site | `/claim` removes the key from the address bar before Next's router has patched history | Likely | Open; no trigger today |
| G8 | Info | Site | Pending-link storage keys share a prefix a wallet's sandbox could be given | Speculative | Open |
| G9 | Info | MCP | The testnet guard checked the contract's name, not the RPC's network | Confirmed | Fixed |

## The ones that matter most

### C1. A payee can beat standing payments' Bitcoin fee cap

Standing payments lets a payee pick the coins for each payment, with a fee capped by the plan. The
core contract signs Bitcoin with segwit v0 (BIP-143), where each input's signature commits to that
input's value but not to the others'. So does every input's signature in every request:

1. The payee waits until several payments are owed.
2. It collects them one after another, listing the same coins each time and stating a different one
   truthfully each time, the rest at a tiny value. Each request claims the same total, so the
   outputs, and so the digests' output hash, are identical.
3. The contract signs each request.
4. The payee takes, from each request, the signature of the input it stated truthfully, and joins
   them into one valid transaction.

That transaction's real fee is everything the misstated values hid, sent to miners. On testnet4
anyone can mine, so the payee can keep it.

- **Proof:** `C1: a Bitcoin signature commits only to its own input's value…` signs two requests over
  two 250,000-sat coins, each stating a 1,000-sat fee. The spliced transaction verifies with
  bitcoinjs-lib and noble against the true values, and pays 250,000 sats in fees.
- **Not affected:** a holder's own withdrawals, where only the holder pays; Base and Solana, whose
  signatures commit to everything.
- **Done:** the site and SDK no longer make standing plans that pay in Bitcoin. Plans already paying
  in Bitcoin still pay; none existed on testnet when this was decided.
- **The core contract's comment is wrong** (`bitcoin.rs`, `BtcWithdrawParams.inputs`: "Their values
  are committed to by every signature"). It can't be edited: the source is pinned to the locked build.
- **Next build:** one input per standing payment, or pin each coin's first stated value, or Taproot
  (BIP-341), whose signatures commit to every input's value.

### D1. A loan request can outlive its vault

`return_unrequested` sends a stray vault back to whoever sent it. It reads the holder one block and
sends the next. If a borrower times a second return so it lands just after they've sent the vault
back in with a loan request, the vault leaves again. The request remains, `Requested`. `fund` pays
the borrower without checking the contract still holds the vault.

- **Status:** likely. Every check involved was traced, but the timing wasn't reproduced. The same
  pattern is in the market (D2), the schedule and the switch (E4).
- **Done:** the SDK's `fundLoan` and the site's Lend button refuse unless the lending contract holds
  the vault right now, sealed with 0 signatures.
- **On testnet:** all 7 loans and 12 listings have their vaults.

### E1. An unregistered recipient's name goes to whoever registers it

The schedule's guard (S5) sends 1 yoctoNEAR to the recipient before releasing. If the account
doesn't exist, the schedule waits. But anyone can call `release` again, so the first person to
register the name receives the vault. After the date, the giver can't cancel. The site said "That's
fine: the vault waits for it on the date". The existing sandbox test shows a third party creating
the name and receiving the vault.

- **Done:** the site and SDK refuse a recipient that doesn't exist (an implicit account is fine:
  only its key's holder can use it), and S5 now says the contract doesn't prevent this.
- **On testnet:** both live schedules name existing accounts.

### A1. The receiver's check can pass during a transfer that's about to be undone

`nft_transfer_call` makes the receiver the owner before calling it. If the receiver doesn't accept,
the vault goes back two receipts later. A buyer who checks in between sees sealed, 0 signatures,
theirs.

- **Done:** the spec's receiver's check now says to confirm the transfer's transaction has fully
  executed, or to ask for a plain `nft_transfer`. `/api/seal` caches for 5 seconds, not 30–90.
- **Next build:** expose a pending return in the view.

### C2. The last irrevocable payment can be clawed back before it confirms

A plan is over when its last payment is signed. The giver may then withdraw at once and sign a
spend of the same coin with a higher fee. Both signal replace-by-fee, so miners take the giver's.

- **Proof:** `C2: an irrevocable plan stops binding the giver…` shows both transactions spending the
  same coin, Alice's at ten times Bob's fee, with the plan counting Bob's payment as made.
- **Next build:** keep the plan binding for a grace period after the last payment.

### F1. NEAR sent to a vault opened inside standing payments is locked for good

Earnings and a name's NEAR go only to the vault's holder. A vault opened inside standing payments
never leaves it, and that contract never claims. The threat model (E8) and earn.md said such NEAR
"waits for the next holder"; for this case there is none.

- **Done:** the SDK refuses to start a stream to such a vault, and the docs say so.
- **Not covered:** NEAR paid straight to such a vault's name.

### F2. The names contract can be drained, blocking someone else's naming for good

The names contract pays a refund from its whole free balance, which includes deposits still on
their way to House of Stake's registry and refunds held for `claim`. Naming a vault with a label
whose account already exists under the TLA (`council`, say) makes the registry owe the deposit back
later, while the names contract refunds the caller at once. That empties the balance. The next
holder's naming then fails partway, and leaves a `pending` record nothing can clear.

- **Status:** likely: traced through Bearer's code and House of Stake's source at the pinned
  commit, not run. Anyone can call `reclaim` to restore the balance.

### G1. Cancel could forget the only key to a vault

After a send or pass-on reported an error, Cancel decided from a cached read that nothing had
moved. It then swept the new link's NEAR and deleted its key. If the transfer was still landing,
the vault arrived in a link nobody could open.

- **Fixed:** Cancel, and closing the send sheet, now keep the key unless the chain says, at the
  newest and the final block, twice a few seconds apart, that the vault is still with the sender.

### B1. The signer interface is frozen

The core contract calls NEAR's MPC signer with fixed gas (15 Tgas), a fixed deposit and a fixed
answer format. If NEAR changes any of them, every withdrawal from every vault fails, for good: the
contract can't be changed, and Reseal needs a signature too. The one-vault mainnet proof deploys
these same bytes. It's meant for small amounts, and this is one more reason to keep them small.

## Checked and sound

- **The seal (A):**
  - Rule 1: the only write of `Opened` is `break_seal`, and every vault write reads fresh state.
  - Rule 2: holds on `nft_transfer`, `nft_transfer_call` and every branch of `nft_resolve_transfer`
    (receiver opened it, passed it on, passed it back, failed, or answered garbage).
  - Rule 5: approvals are off and refused.
  - Paths: built from the token id and a fixed tag, and unique.
  - Storage: a vault's worst case is about 2.7 KB, against 5 KB of deposit.
- **Signing (B):**
  - Every `sign` follows the owner and opened checks.
  - The counters move once, in the same receipt as the sign requests.
  - Low-s and recovery-id handling are correct.
  - The BIP-143 preimage, the segwit serialisation, strict DER, the EIP-1559 RLP with the chain id
    inside, and the Solana message layout are all correct, and none of them can produce a durable
    nonce.
- **Standing (C):**
  - Settlement (P4) can't pay twice or count an unsigned payment.
  - Exactly one request is in flight per vault.
  - A refused first payment leaves the seal unbroken.
  - Time math is in nanoseconds and saturating.
- **Market and lending (D):**
  - Exact prices.
  - Buys and delists are serialised.
  - The seller is paid only after the vault moves; a failed move refunds the buyer and restores
    the listing.
  - Repay and foreclose can't both pass at the deadline.
- **Schedule and switch (E):**
  - Release and cancel never overlap.
  - Records are removed only after a successful move.
  - All callbacks are private and can't panic.
- **Names and earnings (F):**
  - Accrual is an exact floor with no overflow.
  - Claims plus the stop refund add up to the total.
  - On the locked fleet, only the names contract can move a live name's NEAR.
- **Off-chain (G):**
  - No path for a link key to reach Bearer's servers, and no XSS sink: every on-chain string is
    rendered as text or escaped in SVG.
  - `link.ts` signing can't double-send.
  - Sealed notes use HKDF and AES-256-GCM with random IVs.
  - NEP-413 verification checks the nonce window, the recipient and a full-access key.

## Dependencies

- **Rust, in a deployed contract:** only `wee_alloc` 0.4.5, the allocator near-sdk 5.30.1 compiles
  into all eight contracts (RUSTSEC-2022-0054, unmaintained). Each receipt starts with fresh memory,
  so the known leak patterns matter little here. The next build should drop it.
- **Rust, tests and tooling only:** the other RustSec hits (`chrono`, `crypto-bigint`,
  `curve25519-dalek`, `unsafe-libyaml`).
- **JavaScript:** 34 of the 35 advisories are in development and test tooling (eslint, near-sandbox,
  and the test scripts' `@solana/web3.js` and `viem`). One, `elliptic` (low, no patched version),
  reaches the server through `@phala/dcap-qvl`, which verifies NEAR AI attestations.

## What this audit didn't do

- **Races not reproduced:** D1, D2 and E4 need a contract that times receipts across blocks.
- **Not run:** F2's chain through House of Stake's registry.
- **No fuzzing of the modules:** only the core's seal is fuzzed ([FUZZING.md](FUZZING.md)).
- **One gas measurement missing:** `nft_resolve_transfer` with a full custody log.
- **No formal verification.**
- **No independent auditor.** That remains the gate to mainnet.

## Decisions left to the team

- **Framing the rest of the site (G3):** `/claim` and `/v/<id>/holders`, where link keys are used,
  now refuse to be framed (`frame-ancestors 'none'` and `X-Frame-Options: DENY`). They never need a
  wallet. The rest of the site stays embeddable, because some wallets open apps in a built-in
  browser inside a frame. Which wallets do so for bearervault.xyz decides whether to block it
  everywhere or allow a list.
- **Publishing:** publish this report as is, or wait for the independent audit to cover the same
  ground.

## For the next build

Each finding above points here. [NEXT_BUILD.md](NEXT_BUILD.md) designs these changes; it's a draft,
and nothing in it is built. The contract changes, by contract:

- **Core:**
  - a pending-return field in the view (A1);
  - Solana key validation, a recovery-id guard and strict hex (A2, B5);
  - an owner-write test that reads every source file (A3);
  - name character rules (A4);
  - a reserve that covers enumeration (A5);
  - exact deposits (A6, B7);
  - refusing transfers to itself (A7);
  - caller-chosen signer gas and deposit, and lenient answer parsing (B1);
  - Taproot, or values committed per coin (C1);
  - NEP-177 `reference` ([spec](SPEC.md#future-possibilities)).
- **Standing:** a grace period after the last payment (C2); Bearer's own address and dust checks at
  planning (C3); relays so a giver can claim earnings and name NEAR (F1).
- **Escrows:**
  - a return-in-flight marker in every module's stray return (D1, D2, E4);
  - an existence check when a vault is scheduled or a switch armed (E1, E2), with a state only the
    owner can leave after a failed release (E5);
  - a list of blocked receivers (E3);
  - leftover deposits refunded (D3, E6).
- **Names and earnings:**
  - accounting for money owed in names (F2), with a lock per label and the rent's own result checked
    (F4), and deposits capped (F5);
  - claim payouts that funders pull instead of being pushed (F3).
