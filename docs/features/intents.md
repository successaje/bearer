# Selling a vault through NEAR Intents

**Code:** `packages/sdk/src/intents.ts` (`@bearervault/sdk/intents`) and `packages/sdk/src/offers.ts`
(`@bearervault/sdk/offers`), their tests, `contracts/tests/spike/intents-mainnet.ts`
(`pnpm spike:intents`), the sandbox test `contracts/tests/intents.test.ts`, and the site's
`/mainnet` pages (`apps/web/src/components/mainnet`) · **Status:** the first real trade ran on
mainnet from a script: a sealed vault sold for 0.10 USDC through `intents.near` (see "A real trade on
mainnet"). Sell and Buy are on the site since 10 Dec, capped at 10 USDC per offer; no trade has run
through them yet

**For:** anyone who wants to know how a sealed vault trades on NEAR Intents, what's proven, and
what's still to run.

## What it is

A sealed vault, sold for USDC through NEAR Intents' Verifier contract (`intents.near`), in one
atomic settlement: the buyer gets the vault and the seller gets the USDC, or neither happens. The
coins inside the vault don't move; only who holds it changes. The buyer can pay with USDC that
arrived in Intents from any chain Intents supports.

It's an over-the-counter trade of a basket of native coins with no custodian and no bridge, built
from two NEAR pieces: Chain Signatures, which give the vault its own addresses, and Intents, which
settles the trade.

## Why it needs no new contract

- **A vault is a standard NEP-171 token,** and the Verifier takes NEP-171 deposits through
  `nft_transfer_call`. It credits the depositor's Intents account with
  `nep171:<Bearer contract>:<vault number>`.
- **Only sealed vaults can enter.** Bearer's transfer gate (`contracts/bearer/src/transfer.rs`)
  refuses to move an opened vault, so the Verifier can only ever hold sealed ones. While one is
  inside, Bearer names `intents.near` as its holder, and the Verifier never calls `break_seal`. A
  buyer checks the same live facts as anywhere else: sealed, no signature ever requested.
- **The trade is two signed `token_diff` intents.** The seller's gives the vault and takes the price;
  the buyer's takes the vault and gives the price plus the Verifier's fee. Anyone can submit both in
  one `execute_intents` call. The Verifier runs both and reverts everything unless each token
  balances.

## A sale, step by step

1. **List.** The seller deposits the sealed vault into their Intents account (`depositVaultCall`).
2. **Fund.** The buyer deposits USDC into theirs (`depositFtCall`), or already has it there.
3. **Sign.** Each signs their `token_diff` as a NEP-413 message to `intents.near`, the same
   `signMessage` NEAR wallets offer (`vaultSaleIntents`, `intentMessage`, `signedNep413`). A named
   account adds its key to the Verifier once (`addPublicKeyCall`); an implicit account, such as a
   Bearer link's, is accepted with its own key, so a link holder could sell with no wallet.
4. **Settle.** Either side, or anyone, submits both in one `execute_intents` (`executeIntentsCall`),
   after checking it with the Verifier's `simulate_intents`.
5. **Take.** The buyer withdraws the vault to their own NEAR account (`withdrawVaultCall`), or
   leaves it in Intents to sell again. It's still sealed; they open it like any vault.

## Fees

The Verifier charges its fee only on what's given, and never on NFTs. On mainnet it's 1 pip
(0.0001%). For the seller to receive exactly the price P, the buyer gives
ceil(P × 1,000,000 / (1,000,000 − fee)): 1.000002 USDC for a 1 USDC sale. `buyerDebit` and
`sellerCredit` compute it, and the tests check them against the Verifier's own `closure_delta`
formulas over 2,000 cases.

## What's proven

- **Unit tests** (`pnpm --filter @bearervault/sdk test`, in CI): the NEP-413 hash verifies the Verifier's
  own test vector from `crates/signatures/nep413`; a signed intent round-trips; the fee math matches
  the Verifier's; a sale's two intents balance with the fee on the payment only.
- **Against the real Verifier on mainnet, read-only** (`pnpm spike:intents check`: no keys, no
  funds). Two throwaway keys signed both halves of a 1 USDC sale of a vault neither holds, and
  `intents.near` simulated it:
  - the signed sale passed every signature, key, nonce, deadline and format check and stopped at
    "insufficient balance or overflow", as it should with empty accounts;
  - the same sale with one bit of a signature flipped was refused: "invalid signature";
  - a named account with no registered key was refused: "public key … doesn't exist".

  Report: `contracts/tests/spike/reports/intents-check-2026-12-05T07-56-49.509Z.json`.
- **The whole sale, in a sandbox, against the Verifier's own code** (`contracts/tests/intents.test.ts`,
  run in CI with the other sandbox tests). `contracts/tests/fixtures/intents_verifier.wasm` is the
  exact wasm deployed at `intents.near` (near/intents 0.4.5), read from mainnet; the test checks
  that it hashes to `intents.near`'s code hash. It runs beside the locked Bearer contract, with a
  sandbox token standing in for USDC and a fee of 100 pips, and twenty-three tests pass:
  - a sealed vault goes in with `nft_transfer_call` and the payment with `ft_transfer_call`; inside,
    the Verifier holds the vault and it stays sealed with 0 signatures;
  - two signed `token_diff` intents, sent by a third account, settle in one `execute_intents`;
  - the buyer's `nft_withdraw` brings the vault out through Bearer's own transfer gate, sealed with
    0 signatures, and the seller's `ft_withdraw` brings out exactly the price;
  - the fee collector gets exactly what the SDK's `buyerDebit` says;
  - a replayed sale, half a sale, a tampered intent, a key the account never added and a signature
    made for another Verifier are each refused, and nothing moves;
  - an opened vault is refused at the door (`ERR_VAULT_OPENED`), and a seller can't move or open a
    vault while the Verifier holds it;
  - an unsold vault withdrawn by its seller comes back sealed;
  - a seller can cancel an open offer by burning its nonce: a signed message with the offer's nonce
    and no intents, executed, leaves the offer unable to settle, even after the vault is withdrawn
    and deposited again. An offer that isn't cancelled does settle after that round trip, which is
    why selling from the site needs the cancel ([INTENTS_SALE.md](../INTENTS_SALE.md));
  - the SDK's offers (`@bearervault/sdk/offers`), as a site would use them: an offer found from
    the vaults the Verifier holds, checked as buyable, simulated and settled; then reported spent;
    a cancelled offer refused by the check and the simulation; a tampered price caught before the
    buyer signs;
  - the site's buttons, each batch sent the way a wallet sends it, beside `social.near`'s own wasm
    (`fixtures/social_db.wasm`, checked against its mainnet code hash): a first-time seller and buyer
    list (key, deposit, publish with SocialDB's 0.02 NEAR first-write minimum), fund only the
    shortfall, settle and take the vault out in one transaction, and cash out; a cancel spends the
    nonce, brings the vault back sealed and removes the offer; a cancel after the sale reverts whole;
    a vault left in Intents by an unpublished offer comes back; a vault the seller doesn't hold is
    refused before anything is sent.

  This is the step the mainnet check couldn't take: the trade itself, both withdrawals, and Bearer's
  transfer gate called by the Verifier. What it can't show is mainnet's own state: real USDC, the
  real fee, and Bearer deployed on mainnet.

- **A real trade on mainnet** (6 Dec 2026, UTC). Vault No. 2 on `bearervault.near`, the locked
  build's exact bytes, locked before its first vault ([mainnet.md](mainnet.md#the-run)), was sold by
  `bakeoff.near` to `agent.bakeoff.near` for 0.10 USDC. Both accounts are the project owner's, and
  the owner ran every step:

  | Step | What happened | NEAR transaction |
  |---|---|---|
  | create | Vault No. 2, "Sold through NEAR Intents", for the seller, sealed; its keys checked against `v1.signer` | [GkWZhFgA…](https://nearblocks.io/txns/GkWZhFgAjUre5m5hAUZ4hejkRWGpFt7kGRZqdSV8exnE) |
  | register | Both accounts' keys added to `intents.near` | [CVAzaQt5…](https://nearblocks.io/txns/CVAzaQt5t7dMTohvC1v1P6yXYR8fQHnWZf9kGCnYMq7t), [3h1jSGsm…](https://nearblocks.io/txns/3h1jSGsmhTyFZQEujzx5wv2K2XEknpg3LxGJg1uJGcNz) |
  | list | The seller's `nft_transfer_call`: Bearer named `intents.near` as the holder, sealed, 0 signatures | [5PA16W3e…](https://nearblocks.io/txns/5PA16W3ex6JWrU2PgQPJXiJPsQUyddbjquGFKNfzhGcH) |
  | fund | The buyer deposited 0.100001 USDC (the price and the 1-pip fee) | [ArBKopcU…](https://nearblocks.io/txns/ArBKopcUZGtBJm4T544LWgG7JDEjSaC14E7jMrfEA1Bo) |
  | swap | Both intents signed, simulated by `intents.near`, then settled in one `execute_intents`. Its `token_diff` events: the seller vault −1, USDC +0.100000; the buyer USDC −0.100001, vault +1 | [DAxnSqp5…](https://nearblocks.io/txns/DAxnSqp52fm4qeoRgEmBU7zCsAHWbiWwuBqfRnFgtWBC) |
  | take | The buyer's `nft_withdraw`: Bearer names `agent.bakeoff.near` as the holder, still sealed, 0 signatures | [ipfg9udj…](https://nearblocks.io/txns/ipfg9udjXy53NXL65GZ1p8JmYTbVc8RhE4eMptiMVnA) |
  | cashout | The seller's `ft_withdraw`: 0.10 USDC back on NEAR | [6XNjRgLy…](https://nearblocks.io/txns/6XNjRgLyzFTcGxcRSY341ppLPjKbaJCQbXbVVhjDpABE) |

  Afterwards the vault's custody log reads `bakeoff.near → intents.near → agent.bakeoff.near`: it
  never left Bearer's transfer gate and was never opened. The seller's USDC went up by exactly
  0.100000 and the buyer's down by 0.100001, and nothing was left inside `intents.near`. The vault was
  empty: this trade proves the settlement, not a price. Reports:
  `contracts/tests/spike/reports/intents-*-2026-12-06T23-*.json`.

  The steps, each refusing to run unless `CONFIRM_MAINNET` names it:

  ```bash
  pnpm spike:intents plan                           # read-only: the vault, keys and balances
  CONFIRM_MAINNET=register pnpm spike:intents register
  CONFIRM_MAINNET=list     pnpm spike:intents list  # the vault into Intents
  CONFIRM_MAINNET=fund     pnpm spike:intents fund  # the buyer's USDC into Intents
  CONFIRM_MAINNET=swap     pnpm spike:intents swap  # simulated, then settled in one call
  CONFIRM_MAINNET=take     pnpm spike:intents take  # the vault to the buyer's account
  CONFIRM_MAINNET=cashout  pnpm spike:intents cashout
  ```

- **The site's buttons, read-only against mainnet** (`pnpm spike:buttons`, 10 Dec 2026): every batch
  Sell, Buy, Cancel and Cash out would ask a wallet to approve, planned by `@bearervault/sdk/offers`
  from mainnet's real state for vault No. 2, with throwaway keys. Selling it would take three
  transactions (register the key, deposit, publish with 0.02 NEAR for SocialDB); the real Verifier
  refused to simulate the throwaway key. Report:
  `contracts/tests/spike/reports/intents-buttons-2026-12-10T19-27-22.826Z.json`.

## What's not done yet

- **A trade through the site.** Sell and Buy are on the site's `/mainnet` pages since 10 Dec, capped
  at 10 USDC per offer until the independent audit ([INTENTS_SALE.md](../INTENTS_SALE.md)). The
  first real trade through them, with small amounts, is the next step.

## Limits

- **Mainnet only.** NEAR Intents has no testnet deployment. The sandbox test is the free rehearsal:
  the Verifier's own code, but not mainnet's state.
- **No native Bitcoin on mainnet yet.** The Bearer build locked on testnet shows and accepts only
  testnet4 addresses (it was made for testnet4), so a mainnet vault holds ETH on Base or SOL. Native
  Bitcoin on mainnet needs a new build.
- **First of its kind.** The Verifier's code allows an NFT in a `token_diff`, with no fee, but its
  own tests run only fungible tokens through a swap end to end. The first real trade on mainnet
  confirmed it: the vault moved in a `token_diff`, with the fee taken from the payment.
- **Withdrawing is a second step.** The buyer owns the vault inside Intents as soon as the trade
  settles; taking it out to their account is a separate transaction.
- **Unaudited.** Bearer's contracts haven't had an independent audit, so the mainnet trade used 0.10
  USDC and an empty vault.
