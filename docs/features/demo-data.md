# Demo data on testnet

**For:** anyone browsing the live site's market and lending pages, who should know whose listings
and loans they're looking at.

On 1 Dec 2026 Bearer's own test accounts made 15 vaults on `bearer.testnet` and put them to use
through the locked contracts, so `/market` and `/lend` show more than a handful of entries. These
are not other people's: every account below is a sub-account of `bearer-1108-ffb3.testnet`, the
project's faucet-created test parent, and its keys are the project's. Everything is real and on
chain (nothing is simulated); it's just that the people are us.

`pnpm spike:seed plan|accounts|run|addresses` in `contracts/tests` made it; progress and every
transaction are in
[`seed-testnet-state.json`](../../contracts/tests/spike/reports/seed-testnet-state.json) and the
run's report, `testnet-seed-2026-12-01T14-57-27.680Z.json`.

## Who

Four accounts were added for it, `ada.`, `mira.`, `tunde.` and `zara.bearer-1108-ffb3.testnet`,
with 0.2–0.3 testnet NEAR each, beside the existing `alice.`, `bob.` and `carol.`. The NEAR came
from the spare balance of `bearer-v2.testnet`, a superseded test deployment.

## What

| No. | Vault | By | Where it is |
|---|---|---|---|
| 0042 | 🎁 A gift for whoever's next | mira | For sale, 0.8 NEAR |
| 0043 | 🎂 Graduation fund | tunde | For sale, 1.2 NEAR |
| 0044 | 🏆 Hackathon bounty | zara | For sale, 3 NEAR |
| 0045 | 💌 A love letter, sealed | ada | For sale, 0.4 NEAR |
| 0046 | 🐷 College fund | carol | For sale, 5 NEAR |
| 0047 | 💰 Loot from the last quest | bob | For sale, 0.25 NEAR |
| 0048 | 💰 Coupon stash | carol | For sale, 1.8 NEAR, and earning: alice streams it 0.25 NEAR over 90 days, unstoppable |
| 0049 | 🐷 Rainy-day fund | ada | Asking 0.5 NEAR, 0.52 back within 30 days |
| 0050 | 🚀 HODL stack | tunde | Asking 1 NEAR, 1.06 back within 60 days |
| 0051 | 🏆 Prize pot | mira | Asking 0.3 NEAR, 0.31 back within 14 days |
| 0052 | ⏳ Saved for later | zara | Asking 0.8 NEAR, 0.84 back within 90 days |
| 0053 | 🍕 Pizza night | bob | Loan running: alice lent 0.3 NEAR, 0.315 due 31 Dec 2026 |
| 0054 | 💰 Emergency stash | carol | Loan running: bob lent 0.25 NEAR, 0.26 due 15 Jan 2027 |
| 0055 | 🎂 For Zara's 18th | alice | Scheduled for zara on 1 Jun 2027, cancellable; alice streams it 0.15 NEAR over a year, stoppable |
| 0056 | 🎁 Graduation gift | mira | Scheduled for tunde on 24 Dec 2026, not cancellable |

With the five listings and the overdue loan from earlier runs, the market has 12 vaults for sale
and the lending contract 7 loans.

**Anyone can act on them.** Buying a listed vault, lending on a request or handing over a schedule
once it's due all work for any account, as they would for anyone else's vault.

## What's inside

Testnet coins from public faucets, filled on 2 Dec 2026. They belong to the project as much as the
vaults do, not to anyone's savings. The faucets sent 10 SOL, 50,000 sats and 0.01 ETH, and each
vault got its share:

| No. | SOL | sats | ETH | At the site's prices |
|---|---|---|---|---|
| 0042 | 0.4545 | 2,223 | 0.000454 | $71.77 |
| 0043 | 0.6818 | 3,334 | 0.000681 | $107.65 |
| 0044 | 1.7045 | 8,337 | 0.001704 | $269.13 |
| 0045 | 0.2273 | 1,111 | 0.000227 | $35.88 |
| 0046 | 2.8409 | 13,902 | 0.002840 | $448.56 |
| 0047 | 0.1420 | 694 | 0.000142 | $22.43 |
| 0048 | 1.0227 | 5,002 | 0.001022 | $161.48 |
| 0049 | 0.2841 | 1,389 | 0.000284 | $44.85 |
| 0050 | 0.5682 | 2,779 | 0.000568 | $89.71 |
| 0051 | 0.1705 | 833 | 0.000170 | $26.91 |
| 0052 | 0.4545 | 2,223 | 0.000454 | $71.77 |
| 0053 | 0.1705 | 833 | 0.000170 | $26.91 |
| 0054 | 0.1420 | 694 | 0.000142 | $22.43 |
| 0055 | 0.5682 | 2,779 | 0.000568 | $89.71 |
| 0056 | 0.5682 | 2,779 | 0.000564 | $89.70 |

The site values them at $150 a SOL, $100,000 a BTC and $3,000 an ETH (`USD_PRICES` in
`apps/web/src/lib/config.ts`); testnet coins have no real value. Solana took
[one transaction](https://explorer.solana.com/tx/2SRkfSQxUUnbU3bPiLvS1KFe1A82q41hKmVZRuenQTk4f9QRnfSjivyhVmLHY4NMCcfm4S6xJ7nC7etySx3BMEky?cluster=devnet)
(fee 0.000005 SOL), Bitcoin
[one transaction](https://mempool.space/testnet4/tx/04657ed6bd484d44e4fa7c05e12dd67e0affee1b811709351d512d74bb7c577f)
with 15 outputs (544 vB, 1,088 sats at 2 sat/vB), and Base 15 transfers of about 0.00000037 ETH
each. Every hash is in
[`fill-testnet-state.json`](../../contracts/tests/spike/reports/fill-testnet-state.json).

Base charges each transaction an L1 data fee on top of its gas (about two thirds of the 0.00000037
ETH), and the sender must hold both. The first run budgeted gas alone, so the 15th transfer was
refused; the script now estimates the L1 fee, and `spread evm 56` sent vault 0056 the rest.

### How it was filled

Faucets need a person, since each asks for a CAPTCHA or a sign-in, and Solana's allows about 2
requests per 8 hours; Solana's says outright that AI agents shouldn't use it. Solana devnet's RPC
airdrop is closed to scripts (it answers 410 and points to faucet.solana.com). So a person asks each
faucet once, into one funding address per chain, and `pnpm spike:fill` in `contracts/tests` splits
what arrived across vaults 0042–0056:

| Chain | Funding address | Faucets |
|---|---|---|
| Solana devnet | `FiN7XauYCtQpGXbiAuErutTv2XsTAmghu3xuBHVXJvLv` | faucet.solana.com |
| Bitcoin testnet4 | `tb1qj9zn2mja537lrjcymzn4c4ndmpn2cm7jjy90x6` | mempool.space's testnet4 faucet, coinfaucet.eu, faucet.testnet4.dev |
| Base Sepolia | `0x2E1e3e156EFe7df15d0B7430c88FDa5a7030Db3E` | QuickNode, Coinbase Developer Platform |

```bash
pnpm spike:fill plan     # what each funder holds and what each vault would get
pnpm spike:fill spread   # one Solana transaction, one Bitcoin transaction, a Base transfer per vault
pnpm spike:fill spread sol 46   # only Solana, only vault 0046 (chains and vault numbers both narrow it)
```

Each vault's share follows its NEAR figure (its price, its loan, or 1 for a scheduled gift), so the
College fund listed for 5 NEAR holds 20 times what the Loot listed for 0.25 holds. The funding keys
are testnet keys kept in `~/.near-credentials/bearer-fill-funders.json`, never in the repo. Anyone
else can send coins to a vault too: `pnpm spike:seed addresses` prints each one's three addresses,
and whatever arrives belongs to whoever holds the vault.

## What it cost

Each vault took 0.05 NEAR to create, 0.01 NEAR for its listing, loan or schedule deposit, and about
0.003 NEAR of gas (creating a vault burnt 27 Tgas, listing it 9). Calls attach 60 Tgas rather than
150, because an account must hold the deposit plus the attached gas's price, which would have
stranded the 0.2 NEAR accounts.

## A page of many vaults

More vaults on a page showed a limit: the market and loan cards each asked Solana devnet's public
endpoint for their balances every 10 seconds, and a page of a dozen ran into its rate limit (429).
Cards in a list now poll once a minute (a vault's own page keeps 10 seconds), and the SDK keeps at
most 4 requests in flight per endpoint and retries a 429 after a growing wait, so a full page fills
in a few seconds instead of leaving cards at "Checking its addresses…".

Filling the vaults showed one more: while a deposit is pending, a vault was re-read every 3 seconds,
and that applied to cards too. With every demo vault's Bitcoin waiting for a testnet4 block, the
lending page asked Solana for balances 46 times in 13 seconds and was refused (429) on every one;
the market, with 12 such cards, did it faster. Only a vault's own page watches a pending deposit that
closely now. A card keeps to its minute, so the same page makes its 14 reads once and then waits.

My vaults reads every vault it lists every 10 seconds. It used to read each one in full, including
its recent Solana transactions, which nothing on that page shows: for alice's or bob's 8 vaults, 24
Solana calls per poll, and up to 64 for 8 vaults with Solana history, past devnet's 40 per method.
It now reads balances only (16 calls for 8 vaults); a vault's own page still reads its deposits.
