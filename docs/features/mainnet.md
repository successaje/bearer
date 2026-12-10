# Feature: one vault on mainnet

**Branch:** `main`, built on `next` · **Where:** `contracts/tests/spike/mainnet.ts` (`pnpm spike:mainnet`) and the
token images at `/nft/mainnet/{id}.svg`, and the pages at `/mainnet`, where vaults are sold and bought through NEAR Intents up to 10 USDC ([INTENTS_SALE.md](../INTENTS_SALE.md)) · **Contract:** `contracts/res/bearer.wasm`, the build
locked on `bearer.testnet`, at `bearervault.near` on mainnet · **Status:** run on mainnet on
Base (see "The run"); Solana's leg not run yet

**For:** whoever checks that Bearer works with real money, not only testnet coins, and whoever runs
the steps. What it proves, what it costs, and the commands.

## What it proves

One vault on NEAR mainnet, holding real coins, handed from one account to another while sealed. The
new holder opens it, and NEAR's MPC network signs a real transfer out of it. It's the same claim as on
testnet (whoever held a vault before can't take what's inside) with real money behind it.

## The run

Run on 6 Dec 2026 by the owner of the accounts, from their own machine, each step checked on chain
before the next. The parent and first holder was `bakeoff.near`; the second holder was
`agent.bakeoff.near`.

| Step | What happened | NEAR or Base transaction |
|---|---|---|
| deploy | `bakeoff.near` paid NEAR's registrar 3.6 NEAR for `bearervault.near`. The locked build was deployed (code hash `PEsHBVDK…Vq1S`, the same bytes as `bearer.testnet`) and initialised for `v1.signer` 3.19.0 and Base (8453) | [DSvRBh4x…](https://nearblocks.io/txns/DSvRBh4xvH67R6kL1FnqssioeTvsvyYmJPC53PhSnrZH), [FNk2dm2L…](https://nearblocks.io/txns/FNk2dm2L7bbKmpLTo4oBYcKhdh8MwRkAKskVsyi5kh9o), [ecyhYpvx…](https://nearblocks.io/txns/ecyhYpvx5WJQuBjU8bmLeN5HNUf29YXTdKmedQNABmj) |
| lock | Its only key deleted **before any vault existed**: 0 keys since | [4WcLWqPc…](https://nearblocks.io/txns/4WcLWqPcGpy87rk5bNwXiRDvZeNQCHmT4TfnStcQcphi) |
| create | Vault No. 1, "The first mainnet vault", for `bakeoff.near`, sealed. Its Base and Solana addresses match the keys `v1.signer` derives for the contract's paths | [9QaWJSvS…](https://nearblocks.io/txns/9QaWJSvSZQVCL3ARoi3aumiEReqC7B7vrUpZodtm2WeE) |
| deposit | 0.0005 ETH on Base to the vault's address `0x68e8…f3c6`, from the owner's wallet | |
| handover | Vault No. 1 to `agent.bakeoff.near`, sealed, 0 signatures. Nothing moved on Base: the vault's address had still never sent a transaction | [676Jm8aH…](https://nearblocks.io/txns/676Jm8aHvPyGqEyFUsKGvBJ2XBCXzxRYakoY9cJX8Wn7) |
| withdraw | `agent.bakeoff.near` broke the seal and asked for everything but the fees; NEAR's MPC network signed. The signed transaction recovered to the vault's address, on chain 8453, to the recipient, for 0.000499765771964578 ETH | [2Gupz4nb…](https://nearblocks.io/txns/2Gupz4nb6jf4RVt5vP9zbZyxqzspHnX2siaBN4CZMWRj) |
| broadcast | Base block 67,036,418, success. Fee: 0.000000127 ETH (21,000 gas, and Base's L1 data fee) | [0xfe00…6ee8](https://basescan.org/tx/0xfe00287b7a078e2260d0c764ff17c418e1f3daa02142a3fa6b91ec5c66396ee8) |

After it: `bearervault.near` has 0 keys; vault No. 1 is held by `agent.bakeoff.near`, opened by it,
with 1 signature ever requested; its live image at `/nft/mainnet/1.svg` says so. About 0.0000001 ETH
of the fee reserve is left at the vault's address. The reports are in
`contracts/tests/spike/reports/mainnet-*-2026-12-06*.json`.

**Not in this run:**
- **Solana.** The SOL deposit (0.00016 SOL) was refused by Solana, because a new address needs at
  least 0.00065 SOL, and it reverted. The vault is opened now, so a later deposit can be withdrawn
  by its holder, which would show NEAR's MPC network signing on Solana mainnet. That SOL would
  arrive after the handover, not travel with it.
- **The NEAR Intents sale.** It needs a sealed vault, and vault No. 1 is opened, so it ran next on
  vault No. 2: sold sealed for 0.10 USDC ([intents](intents.md#whats-proven)).

## Same code as testnet

Mainnet runs the exact bytes locked on `bearer.testnet`: `contracts/res/bearer.wasm`, cargo-near
0.22.0's reproducible build of `71f194e` (code hash `PEsHBVDK…Vq1S`). Only its settings, fixed at
`new`, differ:

| Setting | `bearer.testnet` | mainnet |
|---|---|---|
| Signer | `v1.signer-prod.testnet` | `v1.signer` |
| EVM chains | 84532 (Base Sepolia) | 8453 (Base) |
| Deposits | 0.05 NEAR a vault, 0.01 NEAR a withdrawal, 1 yoctoNEAR a signature | the same |
| Token images | `https://bearer-near.vercel.app/nft` | `https://bearer-near.vercel.app/nft/mainnet` |
| Solana | devnet | mainnet-beta. Nothing to set: a Solana transaction doesn't name its cluster, only a recent blockhash from it |

Mainnet's signer runs the same code as testnet's (code hash `GyLc4x4i…`, version 3.19.0 on mainnet
on 18 Nov 2026), so the calls Bearer makes are the ones already measured on testnet.

**Not on mainnet:**
- **Bitcoin.** The build shows and accepts only testnet4 (`tb1`) addresses: it was made for testnet4.
  Its signatures aren't tied to a network, so the check guards against typos, not mainnet coins:
  don't send mainnet BTC to a vault's address ([internal audit](../AUDIT_INTERNAL.md), B3). Bitcoin
  on mainnet needs a new build, and that's the audited canonical contract, not this proof.
- **The market, schedule, lending, switch, standing payments and vault names.**

## Who runs what

Every step that spends NEAR or moves ETH is run by the owner of the accounts, from their own
machine, with their own keys in `~/.near-credentials/mainnet`. Each such step refuses to run
unless `CONFIRM_MAINNET` names it. The steps that only read (`plan`, `status`) need nothing.
Claude Code wrote the script and checks the results; it doesn't send or move funds.

## Costs

| Step | Who pays | Real cost |
|---|---|---|
| `deploy` | the parent account | 3.6 NEAR sent to `bearervault.near` as it's created. About 3.45 NEAR pays for the code's storage; after the lock nobody can take any of it out |
| `create` | the holder | 0.05 NEAR for the vault's storage, and about 0.01 NEAR of gas |
| deposit | the holder, from their own wallets | a little ETH on Base, such as 0.0005 ETH, and a little SOL, such as 0.01 SOL |
| `handover` | the holder | 1 yoctoNEAR and about 0.001 NEAR of gas |
| `withdraw` | the recipient | 0.01 NEAR + 1 yoctoNEAR per chain for each withdrawal record, and about 0.03 NEAR of gas |
| Solana fee | the vault's own SOL | 5,000 lamports (0.000005 SOL) |
| `broadcast` | the vault's own ETH | Base gas and the L1 data fee: about 0.0000003 ETH set aside, mostly unused |

## The steps

From `contracts/tests` in a checkout of `next`, with both accounts' keys imported (near-cli-rs:
`near account import-account`, saved to the legacy keychain):

```bash
export MAINNET_PARENT=you.near MAINNET_RECIPIENT=your-second-account.near
```

The parent pays for `bearervault.near` and, by default, holds the first vault, so it needs about
3.75 NEAR. The recipient needs about 0.05 NEAR. Any account you hold the key for can be the parent:
the contract's name doesn't depend on it.

1. `pnpm spike:mainnet plan`: reads everything and spends nothing. Checks that the build is the one
   `bearer.testnet` runs, the signer's version, that Base answers as chain 8453, that the Solana
   RPC is mainnet-beta, and that both accounts exist and have keys on this machine.
2. `CONFIRM_MAINNET=deploy pnpm spike:mainnet deploy`: creates `bearervault.near` through NEAR's
   registrar (the `near` account), paid by the parent, then deploys the build
   and initialises it. Its key is saved to `~/.near-credentials/mainnet` before the account exists.
3. `CONFIRM_MAINNET=create pnpm spike:mainnet create`: the parent mints vault No. 1, sealed, and
   the script prints its Base and Solana addresses.
4. Send a little ETH to the Base address and a little SOL to the Solana address, from your own
   wallets. Check them with `pnpm spike:mainnet status`.
5. `CONFIRM_MAINNET=handover pnpm spike:mainnet handover`: hands the vault to the second account,
   only if it's still sealed with 0 signatures and holds ETH or SOL.
6. `CONFIRM_MAINNET=withdraw BASE_TO=0x… SOL_TO=… pnpm spike:mainnet withdraw`: the second account
   breaks the seal and asks, in one NEAR transaction, for everything but the fees on each chain: to
   `BASE_TO` on Base, to `SOL_TO` on Solana (either one alone works too). The script checks each
   signed transaction:
   - **Base:** it comes from the vault's address, on chain 8453, to `BASE_TO`, for that amount;
   - **Solana:** it's one transfer from the vault's address to `SOL_TO`, for that amount, with a
     valid signature.

   The Solana transfer is sent as soon as it passes, because its blockhash lasts about a minute, and
   the script waits for Solana to finalise it. An empty `SOL_TO` must receive at least Solana's
   rent-exempt minimum, so a smaller amount is refused before anything is signed.
7. `CONFIRM_MAINNET=broadcast pnpm spike:mainnet broadcast`: sends the signed Base transfer and
   waits for its receipt. The signed transaction is public in `withdrawals`, so anyone could send
   it.
8. `CONFIRM_LOCK=bearervault.near pnpm spike:mainnet lock`: deletes the contract's key, only if it
   runs exactly `contracts/res/bearer.wasm`.

Locking before step 3 is a stronger proof, since the vault never lives under a contract with a key,
and the run did that. The cost: had mainnet behaved differently, fixing it would have meant a new
contract account and another 3.6 NEAR.

Each step saves a report in `contracts/tests/spike/reports/mainnet-*.json`.
