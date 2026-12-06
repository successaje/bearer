# Feature: vault earnings

**Branch:** `next` · **Where:** a vault's page ("Earnings") · **Contract:** `contracts/earn`, on
`bearer-earn.testnet` (locked) · **Status:** live on the hosted site; reproducibly built and locked

**For:** whoever decides whether this ships, and anyone checking what "payments that accrue to the
holder" means here. What it does, what it guarantees and what it doesn't, and why it's shaped this
way.

## What it is

Anyone can stream NEAR to a vault: an amount, paid out evenly over a term from a minute to ten
years. It accrues every second. Whoever holds the vault takes what has accrued, whenever they like,
and the vault stays sealed and tradable while they do, like clipping a bearer bond's coupons.

Hand the vault on, and the stream goes with it: from then on, the new holder claims. The old one
can't, not even for a second's worth.

Uses:

- **A bond or a note you can hand on.** A business streams a return to a vault; whoever holds the
  vault collects it.
- **An allowance that follows the card.** Grandparents stream NEAR to a child's vault for a year;
  if the vault is given to a sibling, the allowance goes with it.
- **A membership that pays.** A club streams its members' share to each member's vault.

## The rules

- **Funding.** Anyone, any vault, at least 0.1 NEAR, a term of a minute to ten years. Attach the
  amount plus 0.01 NEAR for the stream's record, which goes back to the funder once the stream is
  finished and fully claimed. Funding checks with `bearer.testnet` that the vault exists; if it
  doesn't, everything comes back. A vault takes at most 32 streams at a time.
- **Claiming.** Only the account Bearer names as the vault's holder at that moment, sealed or
  opened. One claim takes everything accrued across all the vault's streams, in one transfer.
  Anyone else is refused, and nothing moves.
- **Stopping.** The funder chooses at the start whether a stream can be stopped. If it can, only
  they can stop it, once, before its end: what has accrued stays the vault's, and the rest goes
  back to them. An unstoppable stream runs to its end.
- **A note.** A funder can add up to 80 characters. The page shows it as the funder's note, in
  plain text.

## What passes with the vault, and what doesn't

The seal protects what's inside a vault: nobody, its holder included, can take any of it out
without breaking the seal for good. Earnings are different: the holder can claim them at any time,
sealed or not. So:

- **A buyer gets the stream still to come,** plus whatever hasn't been claimed when the vault
  changes hands.
- **A seller can claim right up to the hand-over.** What accrued while they held it and they
  claimed is theirs. The page says so beside the streams. Buy through the market: the seller isn't
  the vault's holder while it's listed, so they can't claim during the sale, and payment and vault
  settle together.
- **While a contract holds the vault** (the market, a schedule, a loan, a switch, standing
  payments), nobody can claim: only the holder can, and those contracts never call `claim`. The
  earnings wait for the vault's next holder. Standing payments is the exception: a vault it holds opened never leaves it, so there is no
  next holder and its earnings are locked for good. The SDK won't start a stream to such a vault
  ([internal audit](../AUDIT_INTERNAL.md), F1).

That trade-off was chosen on purpose (docs/DECISIONS.md, 29 Nov): claims only from an opened vault
would protect a buyer's unclaimed earnings, but every claim would end the vault's tradability.

## What it costs

| | NEAR | Gas |
|---|---|---|
| Fund a stream | the amount, plus 0.01 for the record (back when it's done) | 7 Tgas on testnet |
| Claim | nothing; 1 yoctoNEAR attached | 10–13 Tgas on testnet; a claim over 32 streams burns 10.3 Tgas in its callback (sandbox) |
| Stop | nothing; 1 yoctoNEAR attached | 5 Tgas on testnet |

## On testnet

`pnpm spike:earn setup|run`, against the locked `bearer.testnet` (report:
[`testnet-earn-2026-11-29T17-02-42.180Z.json`](../contracts/tests/spike/reports/testnet-earn-2026-11-29T17-02-42.180Z.json)):

- **Funded.** carol streamed 0.3 NEAR to alice's new, sealed vault No. 0041 over five minutes,
  unstoppable ([tx](https://testnet.nearblocks.io/txns/HdBgtZypSaTRpkVsdDHumQ9F7nFeSN5gHe5FoJSU4mYf)).
- **Claimed while sealed.** A minute in, alice claimed 0.065712 NEAR; the vault stayed sealed with 0
  signatures ([tx](https://testnet.nearblocks.io/txns/AATTaL2jbM5ttu2efRNnQYWtk5Tcc9tMEE1ub18LQuSX)).
  bob, not yet holding it, was refused
  ([tx](https://testnet.nearblocks.io/txns/8Qc7K1y7jtoyx5bQSA4XQfTSXjvEAaMmAwcWqa6kZSRw)).
- **Handed on.** alice handed the vault to bob, sealed
  ([tx](https://testnet.nearblocks.io/txns/BUtsVYpoGYDPWXDDGF7URQVeK7fvDv1L1M6WEUcoNUMB)). Her next claim
  was refused, "not the vault's holder"
  ([tx](https://testnet.nearblocks.io/txns/9TFSGKhPGTKKeCnxgwTHW17tKVApgQicJE7t5wddN8ZV)); bob's paid
  him 0.042558 NEAR ([tx](https://testnet.nearblocks.io/txns/5ot7L6Zz6ZMHnWjH6d3yVUTKwKg8yQgvi4zBmDCz6RAz)).
- **Stopped.** carol streamed another 0.2 NEAR over an hour, stoppable. bob's attempt to stop it was
  refused (`ERR_NOT_FUNDER`), and so was carol's attempt to stop the first stream
  (`ERR_NOT_STOPPABLE`). Carol then stopped the second: 0.007037 NEAR had accrued and stayed with the
  vault, and 0.192963 NEAR went back to her
  ([tx](https://testnet.nearblocks.io/txns/FL321ZdeU2WP5EDji3D1GMw4EhwX9fZ9Q1EUrVaC8BLY)).
- **Refunded.** A stream to a vault that doesn't exist came straight back, "no such vault"
  ([tx](https://testnet.nearblocks.io/txns/9pPVpbDuNekV2SyLFt6bGkNB6k8q7ihm7rQ4Jmymc4B)).
- **Ended.** After the first stream's five minutes, bob claimed the rest of it and the second
  stream's accrued part, 0.198767 NEAR in one transfer, and both streams closed, their record
  deposits back to carol ([tx](https://testnet.nearblocks.io/txns/69R8dqmjptPHfwK2iyUFFhgFRPa53eZB3vDgZuT73T6b)).
  The first stream paid its holders exactly 0.3 NEAR: 0.065712 to alice, 0.042558 and then 0.191730
  to bob.

The run stopped once, when carol ran out of testnet NEAR for gas before her stops; it was topped up
and finished on the same vault and streams (`spike:earn finish 41`). `pnpm verify` re-checks the
claims, the refusal after the hand-over, the exact total and the stop.

## Locked

`bearer-earn.testnet` runs `contracts/res/earn.wasm`, cargo-near 0.22.0's reproducible build of
`b96ec26` in the pinned image (sha256 `78d21f94…0b3a`, code hash `98dkxYWp…daqf`, 176,129 bytes),
built twice from plain clones with the same bytes. The 6 sandbox tests passed on those bytes before
the redeploy, which kept the contract's state: the run above was on a local build of the same
source. Its only key was deleted on 29 Nov 2026
([tx](https://testnet.nearblocks.io/txns/ECHEujFh6BraPRt2mYRjhbqZiwWvGPRMMnzQoXAvSQKo)), by
`CONFIRM_LOCK=bearer-earn.testnet pnpm spike:earn lock`, which refuses unless the deployed code is
that build. Nobody can change it now. The Earnings panel reads the lock live, as the other panels
do, and `pnpm verify` and `/proof` check it.

## What it doesn't do

- **No royalties on resale.** That would have to be in `bearer.testnet` (NEP-199 payouts) or the
  market, and both are locked.
- **No yield on the vault's own coins.** The Bearer contract signs only plain transfers, so a
  vault's Bitcoin, ETH or SOL can't be staked (T7).
- **NEAR only.** No fungible tokens.
- **Nobody claims on their own.** A blockchain doesn't act by itself: the holder claims.

## Files

- `contracts/earn/src/lib.rs`, `tests.rs`: the contract and 26 unit tests.
- `contracts/tests/earn.test.ts`: 6 sandbox tests against the locked Bearer wasm.
- `contracts/tests/spike/earn-testnet.ts`: setup, run, finish, lock.
- `contracts/res/earn.wasm`, the deployed build.
- `packages/sdk/src/types.ts` (`VaultStream`, `EARN_RULES`, and `earn`, the contract's accrual
  arithmetic, so a page can show a stream growing between reads) and `testnet/client.ts`
  (`streamsOf`, `fundStream`, `claimEarnings`, `stopStream`; a claim's outcome is read from the
  contract's own `claimed` or `claim_refused` event).
- `apps/web/src/components/vault/vault-earnings-panel.tsx`: each stream with what has accrued,
  ticking every second; Claim for the holder, Stop for a stoppable stream's funder, and a form to
  stream NEAR to the vault for anyone. In the simulated demo, vault No. 0042 has a stream from
  `mira.testnet`.
- Threats E1–E12 in [docs/THREAT_MODEL.md](../THREAT_MODEL.md).
