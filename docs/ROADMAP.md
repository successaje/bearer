# Roadmap

**For:** anyone deciding whether Bearer is worth building on, funding or using: what works today,
what comes next, and what we've decided not to do. Everything under **Next** and **Later** is
planned, not built; the README and the live site describe only what works.

Bearer in one line: put Bitcoin, ETH or SOL in a sealed vault and hand the vault to anyone; they can
check nobody took anything out first, and the coins are theirs when they break the seal.

## What's shipped so far (on NEAR testnet)

Each contract is reproducibly built and locked.

- **The sealed vault:** one NFT controlling its own Bitcoin, Base and Solana addresses through NEAR
  Chain Signatures, with a withdrawal confirmed on each chain. The seal rule, the locked
  `bearer.testnet`, the proof page, the attack lab, a printable certificate, hand-over in person by
  QR, and the moment a new holder receives it.
- **The market:** sealed vaults sold from escrow, buyer first.
- **Scheduled hand-overs** on a date.
- **Bearer links:** a sealed vault sent as a link, opened with no wallet or account, and sent from a
  wallet on the vault's page in one approval ([bearer links](features/bearer-links.md)).
- **The vault page** in tabs: Overview, Inside, History, Attack lab, Technical.
- **Lending:** borrow NEAR against a sealed vault; repay to get it back, or the lender takes it.
- **"If I go quiet":** a dead man's switch that hands a vault to someone you name.
- **A holders-only page, payment links** with wallet-ready QR codes, and **a history** of every sale,
  loan, schedule and switch.
- **Standing payments:** a vault that pays a fixed amount every period.
- **Vault names** on House of Stake's TLA contracts.
- **An attested NEAR AI risk note** on loan requests.
- **One vault on mainnet:** `bearervault.near`, locked before its first vault, and a sealed handover with real
  ETH on Base, withdrawn through NEAR's MPC network ([the run](features/mainnet.md#the-run)).
- **`/proof` checks every contract live.**
- **Earnings:** NEAR streamed to a vault, claimed by whoever holds it.
- **Demo vaults** on the market and lending pages ([ours](features/demo-data.md)), funded with faucet
  coins.
- **Cards drawn from each vault's own keys** and coloured by what's inside
  ([card art](features/card-art.md)), with USD shown at stated reference prices.
- **Each card's portrait:** the vault's emoji, or its initials, at the centre of its rosette.
- **"Is it safe to accept?":** before buying, claiming or taking a vault, an open model in NEAR AI's
  attested enclaves reads its live facts and answers accept, caution or decline, with the
  attestation and the reply's signature shown.
- **Ask privately:** a question about a vault, encrypted end to end in the browser to a NEAR AI
  enclave the browser attests itself; Bearer's server relays only ciphertext
  ([ask privately](features/private-ask.md)).
- **Reseal into a new vault:** what's left in an opened vault moved into a fresh sealed vault, in one
  NEAR transaction; the old vault stays opened ([reseal](features/reseal.md)).
- **Sealed notes:** a message inside a Bearer link, encrypted in the sender's browser and kept by the
  link's own account in SocialDB; only the link's holder can read it ([sealed notes](features/sealed-note.md)).
- **Calendar reminders** for a switch's check-ins and a schedule's date, made in the browser: no
  email, no server.
- **Market sorting** by newest, price or what's inside.
- **The seal check, anywhere:** one SDK call, a JSON endpoint, a live badge for any page, and an MCP
  server so AI agents can check a vault before accepting it ([seal check](features/seal-check.md)),
  and, acting for a testnet account, mint one and hand it over ([packages/mcp](../packages/mcp/README.md)).
- **The spec:** [Sealed Transferable Token](SPEC.md), the rules, the view, the events and the
  receiver's check, matching the locked contract as deployed; and the same submitted to NEAR as a
  draft NEP, [near/NEPs#671](https://github.com/near/NEPs/pull/671), with its
  [discussion](https://github.com/near/NEPs/discussions/670).
- **A map from each Grand Prize criterion to the code** ([JUDGING.md](JUDGING.md)).
- **Selling through NEAR Intents, on mainnet.** The first trade, a sealed vault for 0.10 USDC in one
  settlement, then Sell and Buy on the site's `/mainnet`, up to 10 USDC per offer until the
  independent audit ([intents](features/intents.md)).
- **Offers for agents:** the MCP server lists the vaults offered for sale on mainnet and checks an
  offer before an agent buys, read-only (`@bearervault/mcp` 0.4.0); the site's
  [/agents](https://bearervault.xyz/agents) shows how.
- **A changelog** of what's new, by day, at [/changelog](https://bearervault.xyz/changelog).

How it's checked: `pnpm verify` re-runs 74 claims against the chains, CI rebuilds every locked
contract and scans every commit for secrets, the seal is [fuzzed](FUZZING.md) on every push, and
the [threat model](THREAT_MODEL.md) names the test behind each threat.

## Next (planned, not built)

Small, self-contained steps that make Bearer easier to use. Each ships on the site only after it
works on testnet, or, for NEAR Intents, which runs only on mainnet, after a real trade there.

- **Sealed notes between accounts,** not only links: a note encrypted to the receiving account.
- **Email alerts.** The bell, browser alerts and calendar reminders cover most of it; email needs a
  small service that watches the chain and keeps addresses, which costs privacy, so it waits for a
  design that stores as little as possible.
- **A simpler navigation built around the vault.** My vaults, Explore (market and lending), Schedules
  and Activity, with the rest reached from the vault it applies to.
- **Savings goals.** A target for a vault ("$10,000 for college"), with progress as deposits arrive.
  The locked contract holds only a short name, so the goal would live in the holder's own NEAR
  account.
- **A cover photo for gifts,** kept on the back of the card and in the holder's own account, shown only
  while they hold the vault, so it never follows a vault onto the market.

## Later (planned, not built)

- **An independent security audit,** funded by a NEAR ecosystem grant. It's the gate to everything
  below. Scoped in [AUDIT_SCOPE.md](AUDIT_SCOPE.md): the core contract first, then the modules.
- **Mainnet.** The one-vault proof ran on Base ([features/mainnet.md](features/mainnet.md)), and the
  first NEAR Intents trade on a second vault; Solana's leg is next, on `bearervault.near`. Then a public launch on a new,
  audited build, with mainnet Bitcoin. Fees stay out of the token contract: the mainnet market would
  be a new contract taking 0.5% of each sale.
- **Stablecoins and tokens inside a vault.** Today a vault signs only plain transfers of Bitcoin, ETH
  and SOL. Holding USDC needs token transfers the contract builds itself from typed fields, as it
  does every payload, so it comes with the new build.
- **Fund a vault from any token,** through NEAR Intents' 1Click: pay in USDC on one chain and it lands
  as Bitcoin, ETH or SOL at the vault's address. 1Click runs on mainnet, so this follows the mainnet
  proof.
- **Bearer as a protocol.** A stable `@bearervault/sdk` (0.5 today, for testnet and mainnet) and guides, so wallets, OTC
  desks, gifting apps and prize platforms can create, check and hand over vaults without building their
  own signing. The first is for wallets ([guides/wallets.md](guides/wallets.md)). Locked contracts can't be upgraded, so improvements ship as new, versioned contracts beside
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
