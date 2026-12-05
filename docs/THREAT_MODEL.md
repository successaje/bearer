# Bearer threat model

**For:** anyone deciding whether to accept, hold or build on a Bearer vault, and the judges checking our claims.
**After reading** you'll know every way we know of that someone could try to keep or take a vault's coins, what stops each one, and which test proves it.

The short version, the ways a seller could try to keep the money and why each fails, is [THREAT_MODEL.md](../THREAT_MODEL.md) at the root.

Status: 2026-11-09. Rows are marked ✅ once their test passes (`contracts/tests`, `cargo test`). "Partly" means only part of the defence is tested; "policy" rows are handled by design or wording, not by a test. "Base, Bitcoin, Solana" means proven for each chain's `withdraw_*` in the sandbox.

## The rule everything rests on

> A vault can change hands only while it is **sealed**. Breaking the seal is the only way to get a signature, and it can never be undone.

| | Sealed | Opened |
|---|---|---|
| Can be transferred (any path) | Yes | Never |
| Can request a withdrawal signature | Never | Yes, by the owner, repeatedly |
| Signatures ever requested | Always 0 | 0 or more |

### Invariants

- **I1.** `state` only ever changes `Sealed → Opened`.
- **I2.** Every successful transfer, on every path, observed `state == Sealed`.
- **I3.** Every MPC `sign` call is made by a `withdraw_*` method that observed `state == Opened` and `predecessor == owner`.
- **I4.** `signatures_requested == 0` whenever `state == Sealed`.
- **I5.** Derivation paths are built only by the contract and are unique per token and chain.

I1 to I4 are also fuzzed: `contracts/bearer/tests/seal_fuzz.rs` checks them after every step of
random sequences of every action and callback, on every push, and catches each of nine broken
copies of the contract ([FUZZING.md](FUZZING.md)).

### Why this answers "can the old owner keep the money?"

The classic attack: Alice gets a withdrawal signed, keeps the signed transaction, transfers the vault to Bob, then broadcasts it. Checking ownership at transfer time can't cancel a signature that already exists.

Under the rule, Alice can't get a signature without breaking the seal, and once she breaks it she can't transfer the vault. So any vault Bob receives has never had a signature requested on any chain (I2 + I4). The coins at its addresses can only move through a future signature, and only the current owner can ever ask for one.

### Why retries and late signatures are safe

An opened vault's owner is fixed forever. Every signature the contract requests for it pays where that owner chose. If a timed-out request is retried and both signatures end up existing, they spend the same Bitcoin coins or the same EVM nonce, so the chain accepts at most one, and either way it's the owner's own withdrawal. Fee bumps are just another withdrawal.

## Threats

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| T1 | Former owner withdraws after transferring (any chain) | `withdraw_*` and `break_seal` require `predecessor == owner` | `alice_cannot_break_seal_after_transfer and alice_cannot_withdraw_after_transfer`, `alice_cannot_withdraw_btc_after_transfer`, `alice_cannot_withdraw_sol_after_transfer` (sandbox) | ✅ Base, Bitcoin, Solana |
| T2 | Transfer an opened vault, by any path | `internal_transfer` requires `Sealed`; it is the only owner-changing path | `opened_vault_rejects_nft_transfer and nft_transfer_call` (sandbox) | ✅ |
| T3 | Keep a signature for a sealed vault | No signature can be requested while sealed (I3); `withdraw_*` on a sealed vault fails `ERR_VAULT_SEALED` | `sealed_vault_cannot_request_signature`, `sealed_vault_cannot_request_btc_signature`, `sealed_vault_cannot_request_sol_signature` (sandbox; also assert the signer saw no call and `signatures_requested == 0`) | ✅ |
| T4 | Race `break_seal` against `nft_transfer` | The contract's receipts run one at a time; whichever runs first wins and the other fails cleanly | `race_break_then_transfer and race_transfer_then_break` (sandbox) | ✅ |
| T5 | Transfer while a withdrawal signature is in flight ("sale in the middle of a payout") | A signature in flight implies `Opened`, which refuses transfers | `transfer_rejected_during_pending_signature` (sandbox) | ✅ |
| T6 | Bypass the gate: NEP-178 approvals, `nft_resolve_transfer` returning an opened vault, a forgotten path | No approvals extension; resolve uses the gate (a vault that is no longer sealed stays with the receiver); a test fails if any other code changes the owner | `nft_approve_not_exposed and approvals refused` (sandbox), `single_owner_write_path` (unit), `resolve_keeps_opened_vault_with_receiver` (sandbox, against the locked wasm: a receiver contract breaks the seal inside `nft_on_transfer`, then asks for the vault back; it stays with the receiver, opened). The same attack on `bearer.testnet` 2026-11-29 (`spike:testnet return-path`): vault No. 0039, opened by `receiver.bearer-1108-ffb3.testnet` inside its callback and asked back, stayed with it, opened ([tx](https://testnet.nearblocks.io/txns/FVmwkdVv66RkuR1Npv2GKaaaWwkiYfJNf19qSUKDos7G)); alice, who sent it, was refused `break_seal` (`ERR_NOT_OWNER`) and `nft_transfer` (`ERR_VAULT_OPENED`); vault No. 0040, asked back while sealed, came back to her sealed ([tx](https://testnet.nearblocks.io/txns/GBHhduzCUCdnBBEJDVghbszydG8Y7KaVDUpXkmUEXYnE)) | ✅ |
| T7 | Make the contract sign arbitrary bytes | Only typed `withdraw_*`; payloads built in-contract; EVM native transfer only (empty data, type-2); Bitcoin `SIGHASH_ALL` only, change to the same address; Solana one system transfer | `rejects_calldata_shapes`, `rejects_bad_spends`, `bip143_native_p2wpkh_vector` (unit); `rejects unsupported chains and bad params`, `rejects bad Bitcoin spends before asking for a signature`, `signs a P2WPKH spend: payment out, change back to the vault` (sandbox, checked with bitcoinjs-lib); `sol_single_transfer_only`, `compact_u16_vectors` (unit), `rejects bad Solana params before asking for a signature`, `signs one SystemProgram transfer from the vault` (sandbox, checked with @solana/web3.js). No durable nonce can be built: the message always carries a recent blockhash | ✅ Base, Bitcoin, Solana |
| T8 | Collide derivation paths to sign for another vault | Paths built only by the contract from sequential IDs and fixed chain tags | `paths_unique_per_vault_and_chain` (unit) | ✅ |
| T9 | MPC timeout or error leaves the vault in a bad state | Callback never panics; record `Failed`; vault stays `Opened`; retry allowed | `failed_signature_stays_opened and failed_signature_can_retry`, `a failed Bitcoin signature fails the whole withdrawal, which can be retried`, `a failed or wrong-key Ed25519 signature fails the withdrawal` (sandbox) | ✅ Base, Bitcoin, Solana |
| T10 | Two signatures exist after a retry | Both pay the same owner and spend the same coins or nonce; at most one confirms | `spike:testnet same-nonce` on `bearer.testnet` 2026-11-09: two signed Base withdrawals from vault No. 0001 for nonce 0, broadcast together; Base Sepolia confirmed one ([0xcda9…ed00](https://sepolia.basescan.org/tx/0xcda94fc2657424ccc34d972c4015e517f12a75bfaca0aeeeea52d7b89ffded00)) and refused the other (`0xec7e…8b60`), which got "nonce too low" when sent again. `spike:testnet same-coin` on `bearer.testnet` 2026-11-29: two signed Bitcoin spends of one testnet4 coin from vault No. 0011, with 220 and 330 sats of fee, broadcast together; Esplora accepted both, the network kept the higher-fee one, and testnet4 block 163,878 confirmed it ([ae23…f4a6](https://mempool.space/testnet4/tx/ae233d909b96a97e2da0fc0a5458404fe8472640d4cf1503a1fed611b154f4a6)); the other (`a502…bb7d`) never confirmed. `pnpm demo:dry` step 7 shows the same on a simulated ledger | ✅ Base and Bitcoin (real chains) |
| T11 | Admin or upgrade powers | No admin, owner, pause, upgrade or raw-sign methods; full-access keys deleted; code hash published | `no_privileged_methods` (sandbox: the wasm exports exactly the expected methods), `spike:testnet lock` (deletes every key; refuses unless the deployed code is the given build). Run on `bearer.testnet` 2026-11-09: 0 keys left, code hash `PEsHBVDK…Vq1S` = the reproducible build ([tx](https://testnet.nearblocks.io/txns/J87dPH7D1LG7PLwvyzqwFbBKMsQ7pAd7Nxfn1DrvsaVT)) | ✅ |
| T12 | Storage drain | Every state-growing call pays for its storage; custody log capped at 16 | `create_deposit_covers_max_vault` (sandbox); withdrawals enforce `ERR_WITHDRAW_DEPOSIT_BELOW_STORAGE` in-contract | ✅ partly |
| T13 | A stale copy of a Bearer link takes the vault after it was passed on | A link is the key of the NEAR account that holds the vault. Passing it on or sending it moves the vault to another account, so an old copy controls an empty account. No contract change: the locked contract only sees an owner | testnet 2026-11-10: vault No. 0010 passed through three links and on to an account; each earlier link then read "This link is empty" (docs/features/bearer-links.md) | ✅ |
| T14 | Off-chain payment risk (seller takes payment and never transfers) | Out of scope for v1: Bearer guarantees what you *receive* is sealed and yours, not that a counterparty pays | README and How page copy | policy |
| T15 | Wrong display data (indexer lies or lags) | Balances labelled observed with source and time; the contract never relies on them | UI review checklist | policy |
| T16 | Wrong-network deposits (e.g. ETH on Ethereum Sepolia to the vault's 0x address) | UI warnings; `evm_chain_ids` allowlist; documented as unsupported in v1 | Copy review | policy |
| T17 | Signer returns a signature for the wrong key | Callback verifies each signature against the vault's stored derived key before storing a transaction | `rejects_signature_from_wrong_key`, `a failed Bitcoin signature fails the whole withdrawal, which can be retried`, `a failed or wrong-key Ed25519 signature fails the withdrawal` (sandbox; Ed25519 checked with `env::ed25519_verify`) | ✅ Base, Bitcoin, Solana |
| T18 | Someone who sees a Bearer link takes the vault first | By design: a link is a bearer instrument, like cash. The page says so and offers two ways to move the vault out (a new link, or a NEAR account). The key stays after `#`, which browsers never send to a server, and in the tab's sessionStorage | UI review | policy |
| T19 | Passing a vault on, or making links, stops halfway and loses the new key, and the vault with it | The page stores the new link in the browser and has it saved before anything moves; every step checks what already happened, so it resumes after a reload or a closed tab. Minting writes each key to disk before any transaction and finishes halfway links on the next run | testnet 2026-11-10: a pass-on reloaded mid-move (new link funded, vault not moved) resumed and finished; a mint stopped after creating its vault was finished by a rerun (docs/features/bearer-links.md) | ✅ |

On 2026-11-09 the attack lab's five attacks (T1 twice, T2, T3, T11) were also sent to the locked
`bearer.testnet` as real transactions, and each was refused with the expected error without
reaching the signer (`pnpm spike:testnet attacks`; docs/SPIKES.md).

## Market threats

The market (`contracts/market`) is a separate contract: it holds a listed vault in escrow and
sells it for an exact NEAR price. It can't change Bearer's rules: a vault reaches it only through
Bearer's sealed-only transfer gate, and nothing in it can break a seal. Tests: `cargo test -p
market` (unit) and `contracts/tests/market.test.ts` (sandbox, against the locked Bearer wasm).

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| M1 | Fake a listing by calling `nft_on_transfer` directly | Only the Bearer contract may call it | `only_bearer_can_list` (unit and sandbox) | ✅ |
| M2 | List or sell an opened vault, or one the seller no longer holds | The vault arrives through Bearer's gate (sealed only) and stays in escrow; at settlement Bearer's gate checks again, in the same receipt that moves it | `opened_vault_cannot_be_listed`, `a_signature_in_flight_blocks_the_sale` (sandbox) | ✅ |
| M3 | Buyer pays and gets nothing, pays a different price, or races another buyer | Exact price only; a sale in flight locks the listing; the vault moves before any money; a vault that didn't move refunds the buyer and the listing stands | `buy_needs_the_exact_price`, `double_buy_race`, `failed_move_refunds_the_buyer`, `sold_vault_moves_first_then_seller_is_paid`, `a_deposit_during_a_pending_sale_belongs_to_the_buyer` (sandbox: a payment that lands while the vault is listed can be spent only by the buyer, after they break the seal); `settle_every_branch`, `second_buyer_is_refused_while_a_sale_is_pending` (unit) | ✅ |
| M4 | A payout bounces (the seller's account is gone) and the money is lost | The callback keeps it as a claimable balance; `claim` pays it to whoever holds the name | `bounced_payout_becomes_claimable` (sandbox and unit) | ✅ |
| M5 | Settlement stops halfway | `buy` and `delist` refuse under 60 Tgas; callbacks never panic | `buy_needs_gas_for_the_whole_settlement`, `failed_move_restores_the_listing` (unit) | ✅ |
| M6 | Fill the market's storage for free | Each listing holds a 0.01 NEAR deposit, checked against the storage it uses and paid back on sale or delisting; without one the vault goes straight back | `listing_holds_the_deposit_and_covers_its_storage` (unit), `listing_without_deposit_returns_the_vault` (sandbox) | ✅ |
| M7 | Someone else delists, or a delisted vault is bought | Only the seller delists; delisting removes the listing | `only_the_seller_can_delist`, `buy_after_delist` (sandbox) | ✅ |
| M8 | A vault sent with plain `nft_transfer` is stuck in the market | `return_unlisted` sends it to the holder before the market, read from Bearer's custody log; it refuses listed vaults | `return_unlisted` tests (sandbox) | ✅ |
| M9 | Admin or upgrade powers over the market, including its key holder acting as the owner of a listed vault (breaking its seal) | No admin, owner or upgrade methods; every key deleted (`spike:market lock`, same guards as Bearer's). The site shows the market's key count and code hash live | `spike:market lock` run on `bearer-market.testnet` 2026-11-09: 0 keys left, code hash `7joKh4WS…qt7P` = the reproducible build ([tx](https://testnet.nearblocks.io/txns/G8t9cc9xKa7ymc84hCtk8xeRG2JKBao8auFLKLg1SHVK)) | ✅ |
| M10 | A buyer reads an observed balance as a guaranteed value | Listings show balances as observations, with source, time and confirmation status | UI review | policy |

## Scheduled handover threats

The schedule (`contracts/schedule`) holds a sealed vault until a chosen date, then hands it to a
chosen recipient. Like the market it can't change Bearer's rules: a vault reaches it only through
Bearer's sealed-only gate, and nothing in it breaks a seal. Tests: `cargo test -p schedule` (unit)
and `contracts/tests/schedule.test.ts` (sandbox, against the locked Bearer wasm).

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| S1 | Fake a schedule by calling `nft_on_transfer` directly | Only the Bearer contract may call it | `only_bearer_can_schedule` (unit and sandbox) | ✅ |
| S2 | Release before the date | `release` refuses until the block time reaches it | `release_waits_for_the_date` (unit and sandbox) | ✅ |
| S3 | Release to someone other than the recipient | The recipient is fixed when scheduling; `release` takes no recipient, so anyone may call it | `anyone_can_release_on_the_date` | ✅ |
| S4 | Cancel what was promised | Only the giver, only if they chose a cancellable schedule, only before the date | `irrevocable_schedule_cannot_be_cancelled`, `only_the_giver_can_cancel`, `no_cancelling_after_the_date` | ✅ |
| S5 | The recipient's name isn't registered, so whoever registers it later gets the vault | `release` sends 1 yoctoNEAR first; if the account doesn't exist, the vault stays and the schedule waits | `missing_recipient_keeps_the_vault` (unit and sandbox) | ✅ |
| S6 | The giver withdraws while the vault is scheduled | The schedule holds the vault and never breaks seals; only sealed vaults can be scheduled | `giver_cannot_withdraw_while_scheduled`, `opened_vault_cannot_be_scheduled` | ✅ |
| S7 | Fill the schedule's storage for free | Each schedule holds a 0.01 NEAR deposit, checked against its storage and paid back with the release or the cancellation | `schedule_holds_the_deposit_and_covers_its_storage`, `scheduling_without_deposit_returns_the_vault` | ✅ |
| S8 | A handover stops halfway | `release` and `cancel` refuse too little gas; callbacks never panic and put the schedule back to waiting | `failed_move_keeps_the_schedule` (unit) | ✅ |
| S9 | A vault sent without a schedule is stuck | `return_unscheduled` sends it to the holder before the schedule; never a scheduled vault | `return_unscheduled` tests (sandbox) | ✅ |
| S10 | Admin or upgrade powers over the schedule, including its key holder acting as the owner of a scheduled vault (breaking its seal) | No admin, owner or upgrade methods; every key deleted (`spike:schedule lock`, same guards as Bearer's). The site shows the schedule's lock state live | `spike:schedule lock` run on `bearer-schedule.testnet` 2026-11-09: 0 keys left, code hash `9sLo27AU…JSkE` = the reproducible build ([tx](https://testnet.nearblocks.io/txns/6wAyfjD218s7DvCwuzK7nEtAdLDQK5eZujY3caDJRekx)) | ✅ |

## Lending threats

The lending contract (`contracts/lend`) holds a pledged vault while a loan runs: the borrower
gets NEAR from a lender, and the vault goes back when they repay, or to the lender if they don't
by the due date. Like the market and the schedule it can't change Bearer's rules: a vault reaches
it only through Bearer's sealed-only gate, and nothing in it breaks a seal. Tests: `cargo test -p
lend` (unit) and `contracts/tests/lend.test.ts` (sandbox, against the locked Bearer wasm).

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| L1 | Fake a loan request by calling `nft_on_transfer` directly | Only the Bearer contract may call it | `only_bearer_can_request` (unit and sandbox) | ✅ |
| L2 | Pledge an opened vault, or drain one while it's pledged | The vault arrives through Bearer's gate (sealed only) and stays in escrow; nothing here calls `break_seal`, so the borrower can't open it; Bearer's gate checks again in the receipt that moves it out | `opened_vault_cannot_be_pledged`, `borrower_cannot_open_a_pledged_vault` (sandbox); on testnet the borrower's `break_seal` was refused (`ERR_NOT_OWNER`) | ✅ |
| L3 | A lender pays and the borrower gets nothing, or a borrower repays and the vault doesn't come back | Funding passes the exact principal straight to the borrower; repaying moves the vault first and pays the lender only once it has; a vault that didn't move refunds the borrower and the loan stands | `fund_pays_the_borrower`, `repaid_vault_moves_first_then_lender_is_paid`, `foreclosed_vault_goes_to_the_lender_sealed` (sandbox); `settle_every_branch`, `failed_repay_restores_the_loan` (unit) | ✅ |
| L4 | A payout bounces (the account is gone) and the money is lost | The callback keeps it as a claimable balance; `claim` pays it to whoever holds the name | `bounced_payout_becomes_claimable` (unit) | ✅ |
| L5 | Settlement stops halfway | `repay`, `foreclose` and `cancel_request` refuse under 70 Tgas; callbacks never panic and put the loan back as it was | `repay_needs_gas_for_the_whole_settlement`, `failed_foreclosure_keeps_the_loan_for_another_try` (unit) | ✅ |
| L6 | Fill the contract's storage for free, or pledge on terms nobody could meet | Each loan holds a 0.01 NEAR deposit, checked against its storage as it will be once funded, and paid back to the borrower however the loan ends. Terms are checked on arrival: at least 0.001 NEAR, a repayment no smaller than the loan, a term from a minute to ten years. Otherwise the vault goes straight back | `request_holds_the_deposit_and_covers_its_storage`, `funding_fits_in_the_bytes_the_deposit_reserved`, `request_terms_are_checked` (unit); `request_without_deposit_returns_the_vault`, `bad_terms_return_the_vault` (sandbox) | ✅ |
| L7 | The borrower swaps the terms under a lender (takes the request back and asks again for more, or for longer) | `fund` names the repayment and term the lender saw and is refused if either differs; the principal must match exactly | `fund_refuses_changed_terms` (unit and sandbox); refused on testnet (`ERR_TERMS_CHANGED`) | ✅ |
| L8 | Someone else repays, forecloses or cancels; the lender takes the vault early; the borrower repays late; a funded loan is cancelled | Only the borrower repays, and only before the due date; only the lender forecloses, and only from it; only the borrower cancels, and only before anyone lends | `only_the_borrower_can_repay`, `no_repaying_on_or_after_the_due_date`, `only_the_lender_can_foreclose`, `foreclose_waits_for_the_due_date`, `only_the_borrower_can_cancel` (unit); the same in the sandbox; on testnet `ERR_NOT_DUE` and `ERR_PAST_DUE` | ✅ |
| L9 | A vault sent with plain `nft_transfer` is stuck in the contract | `return_unrequested` sends it to the holder before it, read from Bearer's custody log; never a pledged vault | `return_unrequested` tests (sandbox) | ✅ |
| L10 | Admin or upgrade powers over the lending contract, including its key holder acting as the owner of a pledged vault (breaking its seal) | No admin, owner or upgrade methods; every key deleted (`spike:lend lock`, same guards as the market's). The site shows the lending contract's lock state live | `spike:lend lock` run on `bearer-lend.testnet` 2026-11-11: 0 keys left, code hash `9CP3cAHg…GmyU` = the reproducible build ([tx](https://testnet.nearblocks.io/txns/Cia5mDdMobJJCPWUx6kgcAhuNDiYhBxBPukb1XW4ZFuX)) | ✅ |
| L11 | A lender reads an observed balance as a guaranteed value, or the coins fall below the loan | Requests show balances as observations, with source, time and confirmation status. There is no price feed and no early liquidation: the lend review says the borrower may let the lender keep the vault instead of repaying | UI review | policy |

## Dead man's switch threats

The switch (`contracts/switch`) holds a sealed vault while its owner keeps checking in, and hands
it to the beneficiary they named once a whole interval passes without one. Like the other escrow
contracts it can't change Bearer's rules: a vault reaches it only through Bearer's sealed-only
gate, and nothing in it breaks a seal. Tests: `cargo test -p switch` (unit) and
`contracts/tests/switch.test.ts` (sandbox, against the locked Bearer wasm).

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| D1 | Fake arming by calling `nft_on_transfer` directly | Only the Bearer contract may call it | `only_bearer_can_arm` (unit and sandbox) | ✅ |
| D2 | Put an opened vault in a switch, or drain one while it's held | The vault arrives through Bearer's gate (sealed only) and stays in escrow; nothing here calls `break_seal`, so the owner can't open it while it's held; Bearer's gate checks again in the receipt that moves it out | `opened_vault_cannot_be_armed`, `owner_cannot_open_an_armed_vault` (sandbox) | ✅ |
| D3 | Someone else checks in, changes the beneficiary or takes the vault back | Only the owner, and only while it's armed | `only_the_owner_checks_in_updates_or_takes_back` (unit), `only_the_owner_checks_in, updates or takes back` (sandbox) | ✅ |
| D4 | The vault is handed over early, or to someone other than the beneficiary | `release` works only once a whole interval has passed since the last check-in, and only moves the vault to the beneficiary the owner named; anyone may trigger it, so the beneficiary needn't wait for anyone | `nobody_can_release_before_a_whole_interval_of_silence`, `a_check_in_stops_a_release_that_would_have_been_due` (unit), `released_vault_goes_to_the_beneficiary_only` (sandbox) | ✅ |
| D5 | A hand-over or take-back stops halfway | `release` refuses under 80 Tgas and `take_back` under 50; callbacks never panic; a vault that didn't move leaves the switch armed as it was | `release_needs_gas_for_the_whole_hand_over`, `a_failed_take_back_keeps_the_switch_armed` (unit) | ✅ |
| D6 | Fill the contract's storage for free | Each switch holds a 0.01 NEAR deposit, checked against its storage including room for the longest beneficiary an update could name, and paid back to the owner however the switch ends. Bad terms send the vault straight back | `arming_needs_a_deposit`, `a_longer_beneficiary_fits_in_the_bytes_the_deposit_reserved` (unit), `arming_without_deposit_returns_the_vault` (sandbox) | ✅ |
| D7 | The vault goes nowhere: the beneficiary is mistyped (an account nobody has), or is the owner, the switch or Bearer | Those three are refused at arming and on update. `release` sends the beneficiary 1 yoctoNEAR first and, if their account doesn't exist, puts the switch back as it was. The site checks the account exists before arming, and the owner can name someone else at any time | `arming_terms_are_checked`, `a_missing_beneficiary_puts_the_switch_back` (unit), `missing_beneficiary_keeps_the_vault armed` (sandbox) | ✅ |
| D8 | A vault sent with plain `nft_transfer` is stuck in the contract | `return_unarmed` sends it to the holder before it, read from Bearer's custody log; never an armed vault | `return_unarmed` tests (sandbox) | ✅ |
| D9 | Admin or upgrade powers over the switch, including its key holder acting as the owner of a vault in it (breaking its seal) | No admin, owner or upgrade methods; every key deleted (`spike:switch lock`, same guards as the market's). The site shows the switch's lock state live | `spike:switch lock` run on `bearer-switch.testnet` 2026-11-12: 0 keys left, code hash `8UD16nKp…nFhh` = the reproducible build ([tx](https://testnet.nearblocks.io/txns/GyLmqGMPoCNf83WzN7BWvsy9EtK3KLxsDeQpvdtUfbnZ)) | ✅ |
| D10 | The owner comes back after the interval ran out, racing someone handing the vault over | A check-in counts until the vault has actually been handed over; whichever lands first wins. Once a hand-over is in flight, check-ins are refused until it settles | `the_owner_can_still_check_in_after_the_due_date_until_it_is_released`, `anyone_can_release_once_it_is_due_and_it_locks_the_switch` (unit), `a_late_check_in_still_counts` (sandbox) | ✅ |
| D11 | The owner loses their key or forgets to check in, and the vault goes before they meant it to | That's what a switch does; the interval is theirs to choose, up to ten years. The vault page and My vaults show the clock; there is no reminder service. Who the beneficiary is and when the owner last checked in are public | by design | documented |

## Standing payments threats

Standing payments (`contracts/standing`) hold a vault and pay a fixed amount from it to a named
payee every period. Unlike the other escrow contracts, this one breaks the seal: the first payment
opens the vault, so it never leaves the contract again (Bearer's I2), and the giver acts through it.
Tests: `cargo test -p standing` (unit) and `contracts/tests/standing.test.ts` (sandbox, against the
locked Bearer wasm), plus `spike:standing` on testnet.

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| P1 | Fake a plan by calling `nft_on_transfer` directly | Only the Bearer contract may call it | `only_bearer_can_plan` (unit and sandbox) | ✅ |
| P2 | Someone other than the payee collects, or the payee collects more than once a period | `collect` is the payee's only, and only while a payment has fallen due and not been collected: one per period from the first due date, never more than the plan's number | `only_the_payee_collects`, `one_payment_per_period`, `payments_fall_due_once_a_period_from_the_first_date` (unit), `one_payment_per_period`, `only_the_payee_collects` (sandbox); refused on testnet (`ERR_NOT_PAYEE`, `ERR_NOT_DUE`) | ✅ |
| P3 | The payee sends a payment elsewhere, changes its amount or burns the vault's coins in fees | The address, the amount and the EVM chain come from the plan, never from the payee; the payee picks only coins, nonce, gas or blockhash, and the fee (Bitcoin `fee_sat`, EVM `gas_limit × max_fee_per_gas`) is capped by the plan. Bearer builds and verifies the transaction itself | `a_payment_uses_the_plans_address_amount_and_fee_cap` (unit), `first_payment_opens_the_vault_and_pays_exactly_the_plan`, `pays_exactly_the_plan` for Base and Solana (sandbox, each signed transaction decoded); refused on testnet (`ERR_FEE_TOO_HIGH`) | ✅ |
| P4 | A payment counts without being signed (the payee loses it), or a signed one isn't counted (the payee is paid twice) | Settlement reads Bearer's own withdrawal record at the index the contract expected: signed counts; recorded but unsigned uses the index and counts nothing; no record means Bearer refused, and the deposit goes back. One request per vault at a time. If the record can't be read, the plan stays locked (`unsettled`) until `recheck`, which works only then, when Bearer's answer is final | `settlement_reads_bearers_record_at_the_expected_index`, `a_signed_payment_counts_and_opens_the_vault`, `an_unsigned_payment_counts_nothing_but_uses_the_index`, `a_refused_payment_counts_nothing_and_leaves_the_seal`, `an_unreadable_record_leaves_the_plan_locked_until_rechecked`, `recheck_cannot_race_a_request_in_flight`, `one_request_at_a_time` (unit), `a_refused_first_payment_leaves_the_vault_sealed`, `an_unsigned_payment_counts_nothing_and_the_payee_can_try_again` (sandbox, with the mock signer failing) | ✅ |
| P5 | The giver drains a vault they promised not to, or the payee or anyone else withdraws | `withdraw` is the giver's only, and only once the plan doesn't bind them: cancellable, or over. `stop` is the giver's only, and only on a cancellable plan | `an_irrevocable_plan_binds_withdrawals_too`, `the_payee_cannot_withdraw`, `an_irrevocable_plan_cannot_be_stopped`, `only_the_giver_stops` (unit), `the_giver_withdraws_through_the_plan_and_the_payee_cannot`, `pays_exactly_the_plan_and_binds_the_giver` (sandbox); refused on testnet (`ERR_NOT_GIVER`) | ✅ |
| P6 | The vault leaves the contract when it shouldn't, or can't leave when it should | An opened vault never moves (Bearer refuses it, whoever asks). A sealed one goes back only to the giver, and only when the plan doesn't bind them; the move is Bearer's own `nft_transfer`, which checks the seal in the same receipt | `a_sealed_vault_goes_back_to_the_giver_with_the_deposit`, `an_opened_vault_cannot_be_taken_back`, `an_irrevocable_plan_keeps_the_vault_until_it_ends`, `an_irrevocable_plan_that_paid_nothing_gives_the_vault_back_once_over` (unit), `a_cancellable_sealed_vault_goes_back_with_its_deposit`, `an_opened_vault_stays_and_stop_ends_the_payments` (sandbox); refused on testnet (`ERR_VAULT_OPENED`, twice) | ✅ |
| P7 | A payment stops halfway: the seal broken but nothing paid, or Bearer signed but nothing settled | The seal and the first withdrawal go to Bearer as one batch receipt, so a refused withdrawal leaves the seal unbroken. `collect` and `withdraw` refuse unless the whole chain fits in the gas: this contract, the seal, Bearer's own floor, the read-back and settlement. Callbacks never panic | `a_payment_needs_gas_for_its_whole_settlement` (unit), `a_refused_first_payment_leaves_the_vault_sealed` (sandbox) | ✅ |
| P8 | A plan that can never pay or never end: the payee is the giver, the contract or Bearer; a bad address; an irrevocable plan with no end; a period under a minute | Refused at planning, which sends the vault straight back. Bearer checks the address fully at every payment | `the_payee_cannot_be_the_giver`, `a_period_is_at_least_a_minute`, `an_irrevocable_plan_needs_a_number_of_payments`, `an_evm_plan_names_its_chain`, `a_solana_plan_has_no_fee_cap_to_set`, `a_bad_address_is_refused_at_planning`, `addresses_are_checked_for_their_chain` (unit), `bad_terms_return_the_vault` (sandbox) | ✅ |
| P9 | Fill the contract's storage for free | Each plan holds a 0.01 NEAR deposit, checked against its storage including the largest in-flight state; paid back if the vault goes back. Planning without it sends the vault back | `planning_needs_a_deposit` (unit), `planning_without_deposit_returns_the_vault` (sandbox) | ✅ |
| P10 | A vault sent with plain `nft_transfer` is stuck in the contract | `return_unplanned` sends it to the holder before it, read from Bearer's custody log; never a planned vault | `sends_a_vault_that_arrived_without_a_plan_back` (sandbox) | ✅ |
| P11 | The vault runs dry, or the payee stops collecting | That's the plan's nature: the contract can't see other chains' balances. A payment the vault can't cover is refused by Bearer or fails on its chain, and counts nothing unless signed. A payment not collected within a period after the last one falls due lapses. The page shows what's held and what's due | by design | documented |
| P12 | Admin or upgrade powers over the contract, including its key holder acting as the owner of every vault in it: unlike the other escrows, that owner could withdraw from opened vaults | No admin, owner or upgrade methods; every key deleted (`spike:standing lock`, same guards as the switch's: it refuses unless the deployed code hash is `contracts/res/standing.wasm`'s). The site shows the lock state live beside every plan | `spike:standing lock` run on `bearer-standing.testnet` 2026-11-18: 0 keys left on three RPCs, code hash `BRHTRhTM…LNck` = the reproducible build of `f4420f1` ([tx](https://testnet.nearblocks.io/txns/AomwgGxHemBz2St6vCoRooPnSje7ZnGr2cYsfUkrrviX)); `pnpm verify` checks both | ✅ |

## Risk note threats

The risk note (`apps/web/src/lib/nearai`, docs/features/risk-note.md) asks an open model in NEAR AI
Cloud's confidential enclaves for advice on a loan request. It can't move anything; these rows are
about whether the note shown is what it claims to be. Tests: `pnpm --filter web check:nearai` (live,
with tamper tests).

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| A1 | Show a note that didn't come from the attested model (a proxy, a cache, an edited reply) | The reply's signature must recover (EIP-191) to the key the Intel quotes bind, over the SHA-256 of the exact request and reply bytes, signed by the model's enclave (`provider_tee`), not the gateway. Otherwise the note isn't shown | Signatures over other hashes, by another key or by the gateway are refused (check:nearai) | ✅ |
| A2 | Replay an old attestation, or one for another request | A nonce made for each request must be in every Intel quote's report data and in NVIDIA's signed verdict | A report checked with another nonce: not fresh, not bound, GPUs refused (check:nearai) | ✅ |
| A3 | A fake or altered Intel quote, or a debuggable enclave | Each quote is verified with DCAP against Intel's certification service and must be `UpToDate`; the debug bit must be off | The debug bit flipped: caught, and Intel rejects the quote's signature (check:nearai) | ✅ |
| A4 | The enclave runs other code than it claims | The quote's `mr_config_id` must bind the docker compose's hash, the event log's `compose-hash` must agree, and the event log must replay to RTMR3. The compose pins images by digest; the model weights loaded by NEAR AI's compose-manager aren't re-verified here | A changed compose fails (check:nearai) | ✅, compose level |
| A5 | GPUs outside the enclave, or a forged NVIDIA verdict | NVIDIA's attestation service checks the GPU evidence; its ES384 JWT is verified against NVIDIA's published keys, overall result `true`, our nonce | Live check: 24 Hopper GPUs passed (check:nearai) | ✅ |
| A6 | A visitor feeds the model false facts, or instructions | The server reads the facts itself from NEAR testnet and public chain data for the vault number given; the request carries nothing else. The vault's name, chosen by its owner, isn't sent | by construction (`loanFacts`) | ✅ |
| A7 | Run up the NEAR AI bill | Only existing loans can be asked about; each note is kept ten minutes per loan state and an enclave check one minute; the key is a server-only variable | by construction | partly: a determined caller can still make one paid call per loan every ten minutes per server instance |
| A8 | Treat the note as a guarantee | The page says it's advice, the rating is "risk to the lender", the model is told there's no NEAR price, and the lending contract alone decides | by design | documented |

## Vault names threats

Vault names (`contracts/names`, docs/features/names.md) rent a NEAR account for a vault under a TLA,
through House of Stake's TLA contracts, with the names contract as the lease's owner. Anyone can pay
NEAR into it; only the holder of the opened vault can take it out. Unlike the escrow contracts, a
name also depends on House of Stake's contracts (N8, N10). Tests: `cargo test -p names` (unit)
and `spike:names` on testnet. There are no sandbox tests: the sandbox has no House of Stake fleet.

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| N1 | The name ends up with a person, to be sold or kept apart from the vault | The contract rents with itself as the owner (`owner_account: null`, so the payer owns the lease), counts a name only if the registry then records it as owner, and has no method that transfers or approves the lease | `the_holder_names_a_vault_for_good`, `a_name_someone_else_owns_isnt_taken_for_this_vault` (unit); on testnet both names' lease tokens are owned by `bearer-names.testnet`, and the accounts have 0 keys | ✅ |
| N2 | Someone who doesn't hold the vault names it, or names a vault that doesn't exist | The callback re-reads Bearer's `vault` view; the caller must be its `owner_id`, otherwise the whole deposit goes back | `someone_who_doesnt_hold_the_vault_gets_their_deposit_back`, `a_vault_that_isnt_there_names_nothing` (unit); refused and refunded on testnet (vault No. 0002) | ✅ |
| N3 | A former holder, or the holder of a sealed vault, takes the NEAR out, so the old owner keeps the money | `withdraw` re-reads the vault in its callback and sends only if the caller holds it and it's opened. An opened vault never changes hands (I2), so nothing can change between the check and the send | `only_the_holder_names_and_only_the_holder_of_an_opened_vault_withdraws`, `the_holder_of_an_opened_vault_withdraws`, `a_sealed_vault_keeps_its_near`, `a_former_holder_cant_withdraw` (unit); on testnet, refused for a non-holder, for the holder while sealed, and for the former holder after a hand-over | ✅ |
| N4 | A naming counts that the registry didn't make, or a rent is paid with nothing to show | `on_rented` counts a name only if `get_sub_account` now records this contract as the owner of exactly `label.tla`; anything else, an unreadable answer included, refunds the caller | `a_rent_the_registry_refused_counts_nothing_and_refunds`, `an_unreadable_lease_counts_nothing` (unit) | ✅ |
| N5 | Two namings race, or a vault is renamed and NEAR sent to its old name is lost | One naming per vault at a time (`ERR_IN_PROGRESS`); a vault is named once (`ERR_ALREADY_NAMED`); a name maps to one vault | `one_naming_at_a_time`, `a_vault_is_named_once` (unit); refused on testnet (`ERR_ALREADY_NAMED`) | ✅ |
| N6 | A label that looks like another vault's (`vault-0042` on vault No. 0007), or breaks the account rules | Labels are 3–32 lower-case letters, digits or hyphens, with no hyphen at either end; `vault-NNNN` is reserved for vault NNNN (`ERR_LABEL_RESERVED`). The page shows a vault's name only from `name_of`, never from the label | `labels_are_lower_case_letters_digits_and_inner_hyphens`, `a_vaults_own_label_is_reserved_for_it`, `another_vaults_label_is_refused`, `a_bad_label_is_refused_before_anything_happens` (unit); refused on testnet (`ERR_LABEL_RESERVED`) | ✅ for Bearer's own labels; any other label can still look like something a payer trusts |
| N7 | Refunds go missing: the registry keeps them, or the contract can't pay one and leaves a vault stuck mid-naming | The registry records refunds for `claim_refund` rather than sending them: the quote's 5.27% padding on every rent, and the whole price when an account can't be created. The contract refunds its caller at once from its own balance; `reclaim` (anyone) brings the registry's refunds back; a refund the balance can't cover is kept for `claim`, so the callback never fails | `a_refused_rent_is_refunded_now`, `a_refund_the_contract_cant_cover_yet_is_kept_for_claim`, `anyone_can_bring_back_what_the_registry_holds_for_the_contract` (unit); `spike:names reclaim` brought back 0.0000316 NEAR on testnet | ✅; the padding goes to the contract, not back to whoever named the vault (0.0000158 NEAR a name) |
| N8 | The name's lease, or the TLA's, runs out: anyone sweeps the name's NEAR into the names contract, where it's no longer the vault's, and a week later takes the name, which anyone can then rent | Anyone can renew a name any number of years ahead (`renew_sub_account` adds a year to the current end, with no cap). The page warns 60 days before a lease ends and checks the registry's owner, showing a lost name as no longer the vault's. The TLA was renewed to 25 Oct 2127 and its council then lost its keys: renewals price rent at the registry's NEAR/USD rate, which goes stale on 25 Oct 2126 and only the council could refresh, so nothing can be renewed after that, and the TLA outlasts the last year any name can get | `spike:tla renew` (100 renewals, 0.02 NEAR) and `lock` on testnet, 2026-11-18; `pnpm verify` checks the TLA's end and the fleet's keys; the page's checks (simulated demo) | ⚠️ open: names have to be renewed, and none can be after 2126 |
| N9 | Admin or upgrade powers over the names contract | None: no owner, admin or upgrade methods, and its settings are fixed at `new`. Every key deleted (`spike:names lock`, which refuses unless the deployed code is `contracts/res/names.wasm`'s) | `spike:names lock` run on `bearer-names.testnet` 2026-11-18: 0 keys, code hash `8DGCVLJV…zMxc` = the reproducible build of `adfc12a` ([tx](https://testnet.nearblocks.io/txns/7TBFWa5Wo8xCb3AFRPU56ERs5fWkKTjUyzJpNbYfzwT9)); `pnpm verify` checks both | ✅ |
| N10 | The TLA's governance moves or drains a name | In House of Stake's design the TLA's council can add a recovery authority, which can give any name a new owner (`recover_sub_account`), and the council and admins can upgrade the registry and extension. On Bearer's testnet fleet every account's key is deleted, the council's last, after checking it was the registry's only admin and price oracle, its only recovery authority was `rec.` (whose watchers' keys were thrown away) and no upgrade was approved: none of that can happen now. Not defended: every name runs the shared wallet published by `impl.hosdemo.testnet`, whose account has two full-access keys, House of Stake's, so they can change what every name runs. The page says this beside every name: keep small amounts | `spike:tla lock` on testnet, 2026-11-18; `pnpm verify` checks the fleet's keys and roles | ✅ for Bearer's fleet; ⚠️ trusted: House of Stake's wallet code |

## Vault earnings threats

Vault earnings (`contracts/earn`, docs/features/earn.md) stream NEAR to a vault: it accrues every
second over a term, and whoever holds the vault when they claim takes what has accrued and not yet
been claimed, sealed or not, like a bearer bond's coupons. The contract reads Bearer's `vault` view;
it never holds or moves a vault. Tests: `cargo test -p earn` (unit) and `contracts/tests/earn.test.ts`
(sandbox, against the locked Bearer wasm), plus `spike:earn` on testnet.

| # | Attack | Defence | Test | Status |
|---|---|---|---|---|
| E1 | A former holder claims after handing the vault on | Each claim asks Bearer who holds the vault, in a callback, and pays only that account. A claim racing a transfer pays whoever Bearer named when it answered; unclaimed earnings then wait for the next holder | `a_former_holder_cant_claim_after_handing_the_vault_on` (unit); the whole-life sandbox test; on testnet 2026-11-29, alice handed vault No. 0041 to bob sealed and her next claim was refused, "not the vault's holder" ([tx](https://testnet.nearblocks.io/txns/9TFSGKhPGTKKeCnxgwTHW17tKVApgQicJE7t5wddN8ZV)), while bob's was paid | ✅ |
| E2 | Someone who doesn't hold the vault claims | Refused in the callback (`claim_refused`), nothing paid | `someone_who_doesnt_hold_the_vault_gets_nothing` (unit); sandbox; on testnet, bob's claim before he held No. 0041 ([tx](https://testnet.nearblocks.io/txns/8Qc7K1y7jtoyx5bQSA4XQfTSXjvEAaMmAwcWqa6kZSRw)) | ✅ |
| E3 | The funder takes back what has already accrued | `stop` freezes accrual at that moment and returns only what hadn't accrued; what had stays claimable by the vault's holder | `stopping_keeps_what_accrued_for_the_vault_and_returns_the_rest` (unit and sandbox); on testnet, carol stopped a 0.2 NEAR stream: 0.007037 NEAR stayed with the vault and was paid to its holder, 0.192963 went back ([tx](https://testnet.nearblocks.io/txns/FL321ZdeU2WP5EDji3D1GMw4EhwX9fZ9Q1EUrVaC8BLY)) | ✅ |
| E4 | A stream promised to run is stopped, or someone other than its funder stops one | `stop` is the funder's only, on a stoppable stream, once, before its end | `an_unstoppable_stream_cant_be_stopped`, `only_the_funder_can_stop`, `a_stream_stops_once`, `a_finished_stream_cant_be_stopped` (unit); sandbox; on testnet, `ERR_NOT_FUNDER` for bob and `ERR_NOT_STOPPABLE` for carol on her unstoppable stream | ✅ |
| E5 | NEAR streamed to a vault that doesn't exist is stuck | Funding asks Bearer first: no such vault, an unreadable answer or a vault with 32 streams refunds everything | `funding_a_vault_that_isnt_there_is_refunded`, `funding_when_bearer_cant_be_read_is_refunded` (unit); sandbox; on testnet, "no such vault" ([tx](https://testnet.nearblocks.io/txns/9pPVpbDuNekV2SyLFt6bGkNB6k8q7ihm7rQ4Jmymc4B)) | ✅ |
| E6 | Rounding or overflow pays out more than a stream holds, or less | Accrual is the exact floor of total·elapsed/term, computed as (total/term)·elapsed + (total mod term)·elapsed/term so it can't overflow u128: it never goes down, never exceeds the total, and is exactly the total at the end. Claims add up to the stream | `accrual_is_linear_and_exact`, `accrual_never_overflows_or_overpays` (a million NEAR over ten years), `claims_add_up_to_the_stream_and_close_it_with_the_deposit_back` (unit); the sandbox test's three claims sum to exactly 1 NEAR; on testnet, a 0.3 NEAR stream paid exactly 0.3 NEAR over three claims; `pnpm verify` re-checks it | ✅ |
| E7 | Fill a vault's stream slots so nobody else can fund it | At least 0.1 NEAR a stream and at most 32 per vault; a finished, claimed stream frees its slot. A claim over all 32 burns 10.3 Tgas of the 60 its callback has | `a_vault_takes_at_most_32_streams` (unit); sandbox, which measures the gas | ⚠️ open: 3.2 NEAR of unstoppable ten-year streams keeps new streams away from a vault for ten years, though they pay its holders all along |
| E8 | A buyer counts on earnings the seller then claims, or earnings go to an escrow contract that can't pass them on | By design: the holder claims at any time, sealed or not, so what passes with a vault is the stream still to come plus whatever is unclaimed at the hand-over. The page says so, and the market settles payment and vault together (the seller isn't the holder while a vault is listed). Only the holder can claim, and the escrow contracts never call `claim`, so while a vault is in one, its earnings wait for its next holder | `the_holder_claims_what_has_accrued_sealed_or_not` (unit); sandbox | ⚠️ by design |
| E9 | A funder's note disguises itself (reversed text, line breaks) | At most 80 characters, with no control or bidi-override characters; shown as plain text, as the funder's note | `memos_are_short_and_plain`, `a_memo_with_a_bidi_override_is_refused` (unit) | ✅ |
| E10 | Admin or upgrade powers over the contract | None: no owner, admin or upgrade methods; the Bearer contract it reads is fixed at `new`. Every key deleted (`spike:earn lock`, which refuses unless the deployed code is `contracts/res/earn.wasm`, the reproducible build of `b96ec26`; [tx](https://testnet.nearblocks.io/txns/ECHEujFh6BraPRt2mYRjhbqZiwWvGPRMMnzQoXAvSQKo)) | `pnpm verify` and `/proof` check 0 keys and the code hash; the Locked contracts workflow rebuilds it | ✅ |
| E11 | A payout bounces and the NEAR is lost | A payout that comes back is kept for its account and sent again by `claim_held` | `a_payout_that_bounces_is_held_for_its_owner` (unit) | ✅ |
| E12 | Streams fill the contract's storage for free, or their deposits are never returned | Each stream holds 0.01 NEAR for its record; it goes back to the funder when the stream is finished and fully claimed, or at once if stopped with nothing unclaimed | `claims_add_up_to_the_stream_and_close_it_with_the_deposit_back`, `stopping_a_fully_claimed_stream_closes_it_at_once` (unit); sandbox | ✅ |

## What you are trusting

- **NEAR's MPC network** to sign only what the Bearer contract requests, and to keep its key shares safe.
- **The Bearer contract code**, which is open source, reproducibly built and locked (no full-access keys, no upgrade path).
- **Each chain's normal operation** for deposits and withdrawals to confirm.
- **For vault names only, House of Stake's TLA contracts** (N8, N10): the lease has to be renewed,
  and none can be after 2126; the shared wallet every name runs can be changed by House of Stake.
  Bearer's own TLA fleet is locked.
- **Display data sources** (mempool.space testnet4, Base Sepolia and Solana devnet RPCs) for the balances the UI shows. The contract never uses them.

## Out of scope

- Payment between people who trade a vault (T14).
- Price risk on a loan (L11): no oracle, no liquidation before the due date.
- Mainnet. This is a testnet prototype and has not been audited.
