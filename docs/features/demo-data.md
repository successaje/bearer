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

Nothing yet: the cards say "Nothing at its addresses yet". Faucets need a person, since each asks
for a CAPTCHA or a sign-in, and Solana's allows about 2 requests per 8 hours. Solana devnet's RPC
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
