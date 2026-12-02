# Roadmap

**For:** anyone deciding whether Bearer is worth building on, funding or using: what works today,
what comes next, and what we've decided not to do. Everything under **Next** and **Later** is
planned, not built; the README and the live site describe only what works.

Bearer in one line: put Bitcoin, ETH or SOL in a sealed vault and hand the vault to anyone; they can
check nobody took anything out first, and the coins are theirs when they break the seal.

## Where it is today (shipped, on NEAR testnet)

Built between 8 Nov and 2 Dec 2026. Each contract is reproducibly built and locked.

| When | What shipped |
|---|---|
| 8–9 Nov | The sealed vault: one NFT controlling its own Bitcoin, Base and Solana addresses through NEAR Chain Signatures, with a withdrawal confirmed on each chain. The seal rule, the locked `bearer.testnet`, the proof page, the attack lab, a printable certificate, hand-over in person by QR, and the moment a new holder receives it |
| 9 Nov | The market (sealed vaults sold from escrow, buyer first) and scheduled hand-overs on a date |
| 10 Nov | Bearer links: a sealed vault sent as a link, opened with no wallet or account. The vault page in tabs: Overview, Inside, History, Attack lab, Technical |
| 11 Nov | Lending: borrow NEAR against a sealed vault; repay to get it back, or the lender takes it |
| 12 Nov | "If I go quiet": a dead man's switch that hands a vault to someone you name |
| 13–17 Nov | A holders-only page, payment links with wallet-ready QR codes, and a history of every sale, loan, schedule and switch |
| 18 Nov | Standing payments (a vault that pays a fixed amount every period), vault names on House of Stake's TLA contracts, an attested NEAR AI risk note on loan requests, and the tooling for one vault on mainnet |
| 24 Nov | `/proof` checks every contract live |
| 29 Nov | Earnings: NEAR streamed to a vault, claimed by whoever holds it |
| 1–2 Dec | Demo vaults on the market and lending pages ([ours](features/demo-data.md)), funded with faucet coins; each card drawn from its vault's own keys and coloured by what's inside ([card art](features/card-art.md)); USD shown at stated reference prices |

How it's checked: `pnpm verify` re-runs 74 claims against the chains, CI rebuilds every locked
contract and scans every commit for secrets, and the [threat model](THREAT_MODEL.md) names the
test behind each threat.

## Next (planned, not built)

Small, self-contained steps that make Bearer easier to use. Each ships on the site only after it
works on testnet.

- **Email alerts and switch reminders.** Today the bell and browser alerts work only while the site
  is open, and nothing reminds a switch's owner to check in. This needs a small service that watches
  the chain and keeps addresses, with a grace period before a switch can hand a vault over.
- **A simpler navigation built around the vault.** My vaults, Explore (market and lending), Schedules
  and Activity, with the rest reached from the vault it applies to.
- **The vault's emoji at the centre of its card,** like the portrait on a banknote: personal, stored
  nowhere new, and impossible to use to mislead a buyer.
- **Savings goals.** A target for a vault ("$10,000 for college"), with progress as deposits arrive.
  The locked contract holds only a short name, so the goal would live in the holder's own NEAR
  account.
- **A cover photo for gifts,** kept on the back of the card and in the holder's own account, shown only
  while they hold the vault, so it never follows a vault onto the market.
- **Sorting on the market:** by price, by what's inside, by newest.

## Later (planned, not built)

- **An independent security audit,** funded by a NEAR ecosystem grant. It's the gate to everything
  below.
- **Mainnet.** First one small proof with real ETH through one vault (the tooling exists:
  [features/mainnet.md](features/mainnet.md)), then a public launch on audited contracts. The mainnet
  market would be a new contract taking 0.5% of each sale.
- **Bearer as a protocol.** A stable `@bearer/sdk` (0.3.0 today) and guides, so wallets, OTC desks,
  gifting apps and prize platforms can create, check and hand over vaults without building their own
  signing. Locked contracts can't be upgraded, so improvements ship as new, versioned contracts beside
  the old ones.

## How we'll know it's working

Targets, not traction: today every vault on the market is ours.

- 100 people outside the team create or receive a vault.
- 20 hand-overs between people who aren't us.
- 3 apps using the SDK.

## Not planned, and why

- **Splitting one vault between several people.** A vault is one bearer object, and splitting its
  coins means opening it. One vault per person, each with its own switch, does the same job.
- **Uploaded pictures on the card's face.** Buyers rely on the card; a seller's own picture could
  claim anything. The face is drawn from the vault's keys so it can't be faked.
- **Recovering lost vaults.** Bearer holds no keys and can't move anyone's vault. That's the point,
  and it means a lost account or link is a lost vault, like cash.
- **Holding coins for people.** Bearer never takes custody; the coins sit at the vault's own
  addresses, and only its holder can open it.
