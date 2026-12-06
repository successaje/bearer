# Reseal into a new vault

**Where:** an opened vault's page, for its holder: **Reseal into a new vault** · **Code:**
`packages/sdk/src/testnet/reseal.ts` (`planReseal`, `resealCalls`, the sweeps), the client's
`planReseal` and `reseal`, `apps/web/src/components/vault/reseal-sheet.tsx`, `reseal-status.tsx`,
`lib/vault/reseal.ts` · **Status:** built; run live on testnet (Base); no contract change

**For:** anyone who opened a vault, spent some of it, and wants to hand the rest on; and anyone
checking what a reseal does and doesn't prove.

## What it is

A sealed vault can change hands but can't be signed for; once its seal is broken, it can never
change hands again. That's the rule, and it has a cost: a vault is a container you pass on, not a
wallet you spend from.

Reseal moves everything still in an opened vault into a **new** sealed vault: one made for it, named
after the old one ("From No. 0006"), or a sealed vault the holder already has. The coins go from the
old vault's addresses to the new vault's own addresses, one withdrawal per chain, and the new vault
can be handed to anyone. The old vault stays opened, with less inside.

"Reseal" never means sealing the same vault again. Nothing can: a vault's state only ever changes
from sealed to opened (the threat model's I1, [fuzzed](../FUZZING.md)). The page says "Reseal into a
new vault", and when it's done it names both: "No. 0006 stays opened and empty. No. 0062 is sealed,
0 signatures."

## What it proves, and what it doesn't

- **The new vault is a clean seal:** sealed, and no withdrawal has ever been signed for it, so nobody
  who held it before can take its coins out. A receiver checks it like any other vault.
- **It doesn't hide anything on-chain.** Anyone can follow the coins from the old vault's addresses
  to the new ones. The new seal proves no pre-signed withdrawal exists, not that the coins have no
  past.
- **The old vault keeps its history.** Each withdrawal adds to its signature count, which its page
  shows going up: opened vaults accumulate history; sealed ones have none.

## How it works

1. **Choose the new vault.** Made now (`create_vault`, 0.05 NEAR, one wallet approval), or one the
   holder already has. A vault the holder has must be a clean seal: they hold it, it's sealed, no
   withdrawal was ever requested for it, and its addresses are derived. Anything else is refused
   before a thing is signed (`targetProblem`).
2. **Plan, live.** Each chain is read once, and re-read every 30 seconds while the plan is open:
   - **Bitcoin:** the confirmed coins, largest first, up to the contract's 4 inputs per withdrawal,
     all to the new address with no change. The fee is `withdraw_btc`'s own: Esplora's fee rate
     times the size `btcParams` uses for that many inputs. A sweep that would send less than
     Bitcoin's 294-sat dust minimum after the fee is refused before confirming. More than 4 coins:
     the rest stay, and the page says so. Unconfirmed coins stay until they confirm.
   - **Base:** everything but the most the transfer can cost: 21,000 gas at the signed max fee, plus
     Base's L1 data fee, an upper bound read from the chain's own `GasPriceOracle`
     (`getL1FeeUpperBound`). Whatever isn't used stays at the old address.
   - **Solana:** everything but the 5,000-lamport fee, leaving the old address at zero. An empty new
     address must receive at least the rent-exempt minimum, read from the chain, or Solana would
     refuse the transfer, so a smaller balance is refused before confirming.
3. **One NEAR transaction** requests every leg that moves: up to three `withdraw_*` calls, which fit
   one transaction's gas (at most 120 + 60 + 50 Tgas). Either all are requested or none is. The
   contract builds each transaction and NEAR's MPC network signs it.
4. **Broadcast and follow.** The page sends each signed withdrawal to its chain and follows it to
   confirmation. Base and Solana land in seconds; Bitcoin waits for a block.

## Nothing is kept in the browser

A reseal in flight is read back from the chain. Its legs are withdrawals on the old vault, each with
its status on its own chain and a **Broadcast** button if it's signed but unsent. The new vault is
the one of the holder's whose addresses those withdrawals pay (`findReseal`). Close the tab after the
Base leg and the old vault's page still shows "Resealed into No. 0062", with Bitcoin in the mempool
and Base confirmed. A new vault made for a reseal whose coins never moved (an approval declined, a tab
closed) is still clean, and the sheet picks it up again.

## Checked

- **Unit tests** (`pnpm --filter @bearervault/sdk test`, in CI): each sweep's edges (the 4-input cap,
  unconfirmed coins, the dust minimum, the rent-exempt minimum into an empty address, balances the
  fee would eat), every way a target can fail to be clean, a plan to the new vault's own addresses,
  and one transaction's gas and deposits. A web test finds a reseal from withdrawals and held vaults.
- **Live on testnet** (`pnpm --filter web check:reseal`, report in
  `apps/web/scripts/reports/reseal-1-2026-12-05.json`). Bob's opened vault No. 0001 still held
  0.000399748 ETH on Base. A new vault, No. 0058 "From No. 0001", was made for him, and:
  - the old vault itself, an opened vault (No. 0038) and a vault bob doesn't hold (No. 0009) were each
    refused as the target;
  - one NEAR transaction requested the Base leg, which the contract built, NEAR's MPC network signed
    and Base Sepolia
    [confirmed](https://sepolia.basescan.org/tx/0x8db63c9d1c84463cedcbe515807cc67733adbdf8fbb12844ea8149f0f14b9e65);
  - No. 0058 is sealed with 0 signatures and holds exactly the 0.000399516950745342 ETH that moved;
    No. 0001 is still opened, its signatures 31 → 32, with 0.000000105 ETH of unused fee left;
  - `findReseal` read the link back from the chain.

  The first attempt found a real gap: it reserved only Base's gas, and a Base node refused the signed
  transfer for the missing L1 data fee ("insufficient funds for gas * price + value"). Nothing moved;
  that withdrawal (#18) stays on No. 0001's record and reads as failed once #19 used its nonce. The
  sweep now reserves the L1 fee, and a unit test keeps the live numbers. The same gap was in the
  ordinary withdraw form's Base "Max", fixed with it: Base's fee estimate is now the most a
  withdrawal can cost.

## Limits

- **Bitcoin and Solana legs weren't run live** here: no vault the test accounts hold has Bitcoin or
  SOL. Their sweeps are unit-tested, and they use the same `withdraw_btc` and `withdraw_sol` paths
  as every confirmed withdrawal on those chains.
- **The sheet hasn't been clicked through in a browser with a wallet;** the same calls ran live from
  the check above.
- **Fees are paid once per chain,** and more than 4 Bitcoin coins need a second reseal.
- **Testnet only,** like the rest of Bearer, and not audited.
