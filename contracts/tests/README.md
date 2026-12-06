# Sandbox tests

**For:** auditors, and anyone integrating with Bearer who wants to run its contracts, cross-contract
calls included, on their own machine with no testnet and no money.

Each file starts a local NEAR node with [`near-sandbox`](https://www.npmjs.com/package/near-sandbox)
(the same node near-workspaces runs), deploys real wasm into it and drives it with `near-api-js`.
Every run is deterministic, and CI runs them all on every push (`Sandbox tests and demo:dry`).

```bash
pnpm --filter @bearervault/contract-tests test                 # all of them; builds contracts/out first
pnpm --filter @bearervault/contract-tests exec vitest run intents.test.ts   # one file
```

Needs Rust with the `wasm32-unknown-unknown` target for the build step.

## What runs, and against which bytes

Bearer, every escrow contract and the names contract run as their **locked builds** from
`contracts/res`, the same bytes as on testnet (`contracts/res/SHA256SUMS`, checked by CI against the
chain), except `vault.test.ts`, which builds Bearer from source. The MPC signer is a sandbox stand-in (`mock-signer`) that signs
with real keys, and the tests verify each signed transaction with independent libraries.

| File | Tests | Contracts deployed | What it covers |
|---|---|---|---|
| `vault.test.ts` | 28 | Bearer (from source), mock signer | The seal, transfers, withdrawals on three chains, T1–T10 |
| `market.test.ts` | 15 | Bearer, market | `nft_transfer_call` into escrow, buying, delisting, a signature in flight blocking a sale (M1–M9) |
| `schedule.test.ts` | 13 | Bearer, schedule | Hand-over on a date, cancelling, a recipient that doesn't exist yet |
| `lend.test.ts` | 16 | Bearer, lending | Borrowing against a vault, repaying, foreclosing |
| `switch.test.ts` | 13 | Bearer, switch | Check-ins, hand-over to a beneficiary, taking it back |
| `standing.test.ts` | 15 | Bearer, standing payments | Payments from an opened vault, the fee cap, stopping |
| `earn.test.ts` | 6 | Bearer, earnings | Streams that follow the holder, claims, stopping |
| `names.test.ts` | 5 | Bearer, vault names, **House of Stake's TLA fleet and wallet** | Renting a vault a keyless NEAR account, paying it by name, and who can take the NEAR out, sealed and opened (N1–N7) ([docs/features/names.md](../../docs/features/names.md)) |
| `transfer-call.test.ts` | 3 | Bearer, mock receiver | A receiver that breaks the seal inside `nft_on_transfer`, then asks for the vault back (T6) |
| `intents.test.ts` | 9 | Bearer, **NEAR Intents' own Verifier**, a sandbox token | A whole vault sale through Intents: deposits, two signed `token_diff` intents, settlement, both withdrawals, and the refusals ([docs/features/intents.md](../../docs/features/intents.md)) |

`intents.test.ts` runs `fixtures/intents_verifier.wasm`, the exact code deployed at `intents.near`
on mainnet, and `names.test.ts` runs `fixtures/tla_*.wasm`, the exact code of House of Stake's TLA
contracts as Bearer's testnet fleet runs them; see [fixtures/README.md](fixtures/README.md) for where
each came from and how it's checked. Every Bearer contract in this repository now has a sandbox run.

## Writing one

Every file follows the same shape, so the quickest start is to copy `intents.test.ts` or
`market.test.ts`:

1. `Sandbox.start({})`, then a root `Account("sandbox", …)` with `DEFAULT_PRIVATE_KEY`.
2. Sub-accounts for each contract and person (`subAccount("alice", 50n)`).
3. Deploy `contracts/out/mock_signer.wasm` and `contracts/res/bearer.wasm`, then call `new` with the
   config the tests use (`create_deposit` 0.05 NEAR, `withdraw_deposit` 0.01 NEAR, Base Sepolia).
4. Call methods with `account.callFunction`; read views with `root.provider.callFunction`.
   Cross-contract steps finish a few receipts after the transaction returns, so read with `until`.
5. `expectPanic(promise, "ERR_…")` checks a refusal by its error text.

`spike/` holds the scripts that ran the same flows on testnet (and, for Intents, the mainnet
tooling). They need keys and aren't part of the test run.
