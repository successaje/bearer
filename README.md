# Bearer

[![CI](https://github.com/successaje/bearer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/successaje/bearer/actions/workflows/ci.yml)
[![Locked contracts](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml/badge.svg?branch=main)](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml)
[![Claims on chain](https://github.com/successaje/bearer/actions/workflows/claims.yml/badge.svg?branch=main)](https://github.com/successaje/bearer/actions/workflows/claims.yml)

**Intents is how NEAR trades any asset. Bearer is how NEAR hands one over.**

Bearer hands over Bitcoin, ETH and SOL without moving them. Put coins in a sealed vault and give the
vault to anyone: to their NEAR account, as a link, or in person by QR code. Nothing moves on
Bitcoin, Base or Solana, and whoever receives it can check from the chain that nobody signed
anything away first. When they break the seal, the coins are theirs.

Each vault is a NEAR NFT, and that's why it fits everywhere: anything that can hold an NFT can hold
a vault. A wallet, Bearer's market, a loan, a switch that passes it on if its owner goes quiet, or
NEAR Intents, where a sealed
vault can be sold for USDC in one settlement. (The first real trade ran on mainnet: a sealed vault
for 0.10 USDC, [in one settlement](https://nearblocks.io/txns/DAxnSqp52fm4qeoRgEmBU7zCsAHWbiWwuBqfRnFgtWBC).)

[Try Bearer](https://bearervault.xyz) · [@bearervault on X](https://x.com/bearervault) · [Verify the deployment](https://bearervault.xyz/proof) · [Check the claims: `pnpm verify`](#check-the-claims-yourself) · [Every way a seller could keep the money](THREAT_MODEL.md) · [For judges](docs/JUDGING.md)

On NEAR testnet. Not audited. Don't use real funds.

Second place, Open Innovation track, at the NEAR Hackathon: one of 39 track winners from more than
2,400 submissions.

## The problem

Crypto has no cash. To give someone coins today you either move them, on every chain they're on
(fees, waits, and their address first), or you hand over a key, and the giver may keep a copy or
have signed a withdrawal with it already.

Selling a wallet is worse. Alice sells Bob a wallet holding Bitcoin. Bob becomes the new owner,
but Alice may already have signed a Bitcoin transaction that sends the coins somewhere else. She
keeps it and broadcasts it after she's paid. Changing who owns a wallet can't revoke a transaction
that's already signed.

Paper solved this long ago with the bearer bond: whoever holds it owns it. Crypto never had one.

## The seal

A sealed vault can change hands but can't be signed for. Breaking the seal is the only way to get
a withdrawal signed, and it's one-way: an opened vault can never change hands again.

```text
            create_vault                  break_seal (owner, 1 yocto)
   (none) ───────────────▶  SEALED  ─────────────────────────────▶  OPENED
                             │  ▲                                    │
          internal_transfer  │  │ (owner changes,                    │ withdraw_* (btc / evm / sol)
          (any path)         └──┘  stays SEALED)                     ▼ (owner, repeatable)
                                                               signature records
   No arrow leaves OPENED. No arrow returns to SEALED.
```

So a vault that reaches you sealed has never had a withdrawal signature requested, on any chain,
ever. Its page reads it live from the contract: *Sealed. Signatures ever requested: 0.* That's
enforced by construction, not checked afterwards, and nobody can change the rule: the contract has
no admin and no upgrade method, and its keys are deleted.

Three ways a wallet NFT can answer the hidden pre-signed withdrawal, and what each leaves the buyer
to check:

| Approach | How it works | What the buyer still has to check |
|---|---|---|
| Keep a record of signatures | The contract lists what it has signed; the buyer reads the list before buying | That every earlier signature is already spent or can no longer be used |
| Refuse signatures around a sale | Signing is blocked for a period, such as an ownership epoch | That no signature from before that period is still waiting to be broadcast |
| **The seal (Bearer)** | A sealed vault can't get a signature at all, and only sealed vaults change hands | Nothing beyond the vault's live state: 0 signatures, ever |

The trade-off: a vault is a container you pass on, not a wallet you spend from. A design that keeps
a record of signatures can let a wallet be used day to day and sold later; a Bearer vault can't be
used and then passed on, because opening it is final. To use the coins and hand them on again, the
holder presses **Reseal into a new vault**: everything left moves into a fresh sealed vault, which
starts at 0 signatures, for one network fee on each chain. The old vault stays opened; nothing seals
it again. It doesn't hide anything on-chain either: anyone can follow the coins, and the new seal
proves no withdrawal was signed for the new vault, not that the coins have no past
([reseal](docs/features/reseal.md)). Vault No. 0009 was filled from No. 0006 that way, by hand.

Bitcoin changes hands without a Bitcoin transaction. On testnet, a sealed vault holding 684,666
sats moved to a new holder in one NEAR transaction, and the coins stayed at the vault's address
until the new holder opened it and withdrew. A hand-over is final in about 5 seconds for 0.0004
NEAR in gas (the median of six on testnet).

## Why NEAR

Bearer needs three things working together, and NEAR has all three in production:

- **Chain Signatures.** One NEAR contract controls native addresses on Bitcoin, Base and Solana,
  with no bridge and no wrapped coins, and asks NEAR's MPC network to sign only the withdrawals its
  rules allow.
- **Contracts that can be locked.** Delete a contract's keys and nobody, Bearer included, can
  change its rules again. All eight of Bearer's contracts are locked.
- **NEAR Intents.** `intents.near` holds standard NFTs and lets two parties trade them for tokens in
  one signed settlement. A sealed vault is a standard NFT, so it's an asset Intents can settle.

And NEAR AI's attested enclaves let Bearer tell someone, with proof, whether a vault is safe to
accept, and answer questions about it that only the asker can read.

## What sealed vaults make possible

In widening circles. Each line works on testnet today unless it says otherwise.

- **Gifts.** Send Bitcoin, ETH or SOL as a link to someone with no wallet, with a note only they
  can read ([links](docs/features/bearer-links.md), [sealed notes](docs/features/sealed-note.md)).
- **Family money.** Start a college fund at birth and hand it over on the 18th birthday
  ([schedule](docs/features/schedule.md)). Name someone to receive a vault if you stop checking in
  ([switch](docs/features/switch.md)).
- **Prizes.** Hand a winner a funded vault in one step, in person by QR code
  ([hand-over](docs/features/handover.md)), or from a contract that pays the winner, as Bakeoff's
  challenges do.
- **Trades with no custodian.** Sell a bundle of native coins as one object: the buyer gets the
  vault before the seller is paid ([market](docs/features/market.md)). Through NEAR Intents, sell it
  for USDC in one settlement, with no bridge ([intents](docs/features/intents.md); the first trade
  ran on mainnet).
- **Software that accepts vaults.** An app or an AI agent receiving a vault from someone it doesn't
  know runs the same check a person does: one SDK call, a JSON endpoint, a live badge for any
  listing, or an MCP server any agent can call ([seal check](docs/features/seal-check.md)). Given a
  testnet account, the same server lets an agent mint a vault and hand one over, to an account or as
  a link ([packages/mcp](packages/mcp/README.md)).
- **Collateral.** Borrow NEAR against a sealed vault without selling it; repay to get it back, or
  the lender takes it ([lending](docs/features/lend.md)).
- **Spend some, pass on the rest.** Reseal what's left in an opened vault into a new sealed vault,
  ready to hand on ([reseal](docs/features/reseal.md)).
- **Vaults that pay.** An allowance or a salary paid from a vault's own coins, a fixed amount every
  period ([standing payments](docs/features/standing.md)). NEAR streamed to a vault and paid to
  whoever holds it, like a bond's coupons ([earnings](docs/features/earn.md)). A NEAR name anyone can
  pay the vault by ([names](docs/features/names.md)).

[docs/USE_CASES.md](docs/USE_CASES.md) has more, each with its status.

## What's real today

- **Eight contracts on NEAR testnet, all locked.** No keys, so nobody, us included, can change them.
  Each is reproducibly built, and CI rebuilds each from the commit it names and compares the code
  hash on chain.
- **Withdrawals confirmed on three chains,** Bitcoin testnet4, Base Sepolia and Solana devnet, each
  signed through Chain Signatures on the contract's rules.
- **74 claims anyone can re-run** against the chains with `pnpm verify`; CI runs them every day.
- **Five real attacks on testnet, each refused** with its expected error
  ([attack lab](https://bearervault.xyz/v/1#attack-lab)).
- **The seal, fuzzed.** Random sequences of everything anyone can do to a vault run on the locked
  contract's own source, with the seal's invariants checked after every step, and nine
  deliberately broken copies of the contract are all caught ([fuzzing](docs/FUZZING.md)).
- **NEAR AI in the flow.** Before buying, claiming or taking a vault, "Is it safe to accept?" has an
  open model in attested enclaves read the vault's live facts. "Ask privately" encrypts a question
  end to end in the browser, to an enclave the browser attests itself; Bearer's server only relays
  ciphertext ([private ask](docs/features/private-ask.md)).
- **The seal check, anywhere.** `checkSeal(46)` in the SDK, `/api/seal/46` for any app,
  `/badge/46.svg` for any page, and two read-only MCP tools for agents, each giving pass, caution or
  fail with the reasons ([seal check](docs/features/seal-check.md)). Three more MCP tools, acting for a
  testnet account, create a vault, hand one to an account, or send one as a link, run live over stdio
  ([packages/mcp](packages/mcp/README.md)). On mainnet, two more list the vaults offered for sale and
  check an offer before an agent buys (in `@bearervault/mcp` 0.4.0, next on npm;
  [for agents](https://bearervault.xyz/agents)).
- **Keys stay with people.** A link's key never reaches a server, and a sealed note is encrypted in
  the sender's browser.
- **A prize paid as a vault, by another contract.** Bakeoff, another project by the same team lead,
  escrows a sealed vault in a challenge contract and hands it to the winner of an evaluation run in
  a TEE. On testnet, funded vault No. 0062 was won this way and is held by the winner, sealed with 0
  signatures ([Bakeoff#49](https://github.com/successaje/bakeoff/pull/49)).
- **NEAR Intents.** The whole sale is in the SDK, and it runs end to end in a sandbox against the
  Verifier's own code, `intents.near`'s exact wasm: deposit, two signed intents, settlement, both
  withdrawals. The first real trade ran on mainnet: sealed vault No. 2 for 0.10 USDC, settled in one
  `execute_intents` and withdrawn by the buyer still sealed.

Not yet: an independent audit, Bitcoin on mainnet, and people outside the team. Every vault on the market
today is ours ([demo data](docs/features/demo-data.md)). The [roadmap](docs/ROADMAP.md) says what
comes next and what we won't do.

## Links

**The app** (NEAR testnet), at [bearervault.xyz](https://bearervault.xyz). The same site answers at `bearer-near.vercel.app`, which must stay: the locked contract fetches every vault's NFT image from it.

| | |
|---|---|
| [bearervault.xyz](https://bearervault.xyz) | The home page: the story in four short chapters |
| [Try it](https://bearervault.xyz/try) | Six steps through a real vault on testnet, in about a minute |
| [Create a vault](https://bearervault.xyz/create) | Name it, pick a finish, get its three addresses |
| [Market](https://bearervault.xyz/market) · [Lend](https://bearervault.xyz/lend) | Sealed vaults for sale, and loans against them (today's are [Bearer's own demo vaults](docs/features/demo-data.md)) |
| [Verify a vault](https://bearervault.xyz/verify) | Check any vault's seal, signatures and contents |
| [How it works](https://bearervault.xyz/how) | The rules, what you're trusting, and an FAQ |
| [Proof](https://bearervault.xyz/proof) | Every contract checked live: locked, and matching its reproducible build |
| [A vault's attack lab](https://bearervault.xyz/v/1#attack-lab) | Five real attacks on testnet, each refused |
| [Mainnet](https://bearervault.xyz/mainnet) | The vaults on `bearervault.near`, and Sell and Buy through NEAR Intents, up to 10 USDC per offer |
| [For agents](https://bearervault.xyz/agents) | How an AI agent checks a vault, or an offer, before it takes it |
| [Changelog](https://bearervault.xyz/changelog) | What's new, by day, with the commits behind it |

**The docs:**

- [For judges: five checks, and where each criterion is in the code](docs/JUDGING.md)
- [The spec: Sealed Transferable Token](docs/SPEC.md), the rules, the view, the events and the
  receiver's check, for anyone integrating; and the same submitted to NEAR as a draft NEP,
  [near/NEPs#671](https://github.com/near/NEPs/pull/671) ([discussion](https://github.com/near/NEPs/discussions/670))
- [Audit scope](docs/AUDIT_SCOPE.md): the core contract first, then the seven modules, and what an
  auditor gets · [Internal audit](docs/AUDIT_INTERNAL.md): what Bearer's own review found, what's
  proven, what's fixed, and what waits for the next build ·
  [The next build](docs/NEXT_BUILD.md): a design draft, not built
- [Use cases](docs/USE_CASES.md) · [Roadmap](docs/ROADMAP.md) · [Threat model](docs/THREAT_MODEL.md) ·
  [Every way a seller could keep the money](THREAT_MODEL.md)
- [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Spikes and measurements](docs/SPIKES.md) ·
  [Every feature, one page each](docs/features/)

**The code:**

- [contracts/](contracts/): the eight NEAR contracts, with their [locked builds](contracts/res/)
- [packages/sdk](packages/sdk/): [`@bearervault/sdk`](https://www.npmjs.com/package/@bearervault/sdk) on npm,
  for wallets and apps that check, read or move vaults, and the NEAR Intents sale; start with
  [Add Bearer vaults to your wallet](docs/guides/wallets.md)
- [packages/mcp](packages/mcp/): [`@bearervault/mcp`](https://www.npmjs.com/package/@bearervault/mcp)
  on npm (`npx -y @bearervault/mcp`), in the MCP Registry as `io.github.successaje/bearer`: an MCP
  server AI agents call to check a vault before accepting it, on testnet or mainnet; on mainnet, to
  list and check vaults offered for sale; and, acting for a testnet account, to create one and hand
  it over
- [apps/web](apps/web/): the site
- CI: [tests and secret scan](https://github.com/successaje/bearer/actions/workflows/ci.yml) ·
  [locked contracts rebuilt](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml) ·
  [claims checked on chain](https://github.com/successaje/bearer/actions/workflows/claims.yml)

## How Bearer works

Transfer and withdrawal signing are mutually exclusive:

1. **Create.** Minting a vault (a NEAR NFT) fetches its Bitcoin testnet4, Base Sepolia and Solana
   devnet addresses, derived by NEAR's MPC signer for this contract and this vault.
2. **Deposit.** Native testnet coins are sent to those addresses. Nothing is bridged or wrapped.
3. **Hand over.** While sealed, the NFT can move to any NEAR account in one transaction. Nothing
   moves on the other chains, and no withdrawal signature can be requested in this state.
4. **Open.** The current holder breaks the seal. It can't be undone, and the vault can never change
   hands again.
5. **Withdraw.** Once opened, the holder asks the contract for signed withdrawals to any address
   they choose. The contract builds each transaction itself and signs nothing else.

> A vault can change hands only while it is sealed. Breaking the seal is the only way to get a
> signature, and it can never be undone.

## The hidden pre-signed transaction

The attack this design exists for: sign a withdrawal, keep it back, hand over or sell the vault,
then broadcast it. Bearer doesn't try to detect it afterwards. It makes the setup impossible:

- **A sealed vault can't get a signature.** Every `withdraw_*` on a sealed vault fails with
  `ERR_VAULT_SEALED`, even for its owner. The contract has no other way to sign: no raw-signing,
  admin or upgrade method, and its keys are deleted.
- **Only sealed vaults change hands.** `break_seal` is one-way, and every transfer path refuses an
  opened vault with `ERR_VAULT_OPENED`. That includes `nft_transfer_call`, the way a vault enters
  NEAR Intents, so Intents can only ever hold a sealed vault.
- **So a vault you receive has never had a signature requested, on any chain, ever.** Its
  `signatures_requested` is 0, readable by anyone through the `vault` view and shown live on its
  page.
- **Everything the contract did sign is public.** `withdrawals(token_id)` returns each request with
  the hash of what was signed and the signed transaction, and an NEP-297 event logs it.

[THREAT_MODEL.md](THREAT_MODEL.md) lists every way a seller could try to keep the money, with the
test and the testnet transaction behind each one.

## NEAR, in the code

This depends on the deployed contract and NEAR's signing network behaving as specified. It doesn't
remove network, contract or key-management risk.

| NEAR feature | Where | What it does in Bearer |
|---|---|---|
| Chain Signatures (`v1.signer-prod.testnet`, domains 0 and 1) | `contracts/bearer/src/withdraw_{evm,btc,sol}.rs` | Each vault controls native Bitcoin, Base and Solana addresses; the contract signs only withdrawals it builds, only for opened vaults, only for their owner |
| NEP-171 + NEP-177 | `contracts/bearer/src/lib.rs`, `transfer.rs` | The vault is a standard NFT; every transfer path goes through one seal gate. Its media is a live image of its seal |
| NEP-297 events | `events.rs` | Indexable history: created, transferred, opened, withdrawals requested, signed or failed |
| Yield/resume (through the signer) | the `on_*_signed` callbacks | Asynchronous signatures inside one user action; Bitcoin joins one request per input into one callback |
| Cross-contract calls | `create_vault`, `contracts/market` | Keys fetched at creation; the market settles a sale by moving the vault, then the money |
| NEAR Intents (`intents.near`) | `packages/sdk/src/intents.ts` | A sealed vault sold for USDC in one atomic settlement: deposited with `nft_transfer_call`, traded with two signed `token_diff` intents. Runs end to end in a sandbox against `intents.near`'s own wasm (`contracts/tests/intents.test.ts`) was checked against the mainnet Verifier, and the first real trade ran on mainnet: a sealed vault for 0.10 USDC ([intents.md](docs/features/intents.md)) |
| NEAR AI Cloud (attested enclaves, E2EE v4) | `apps/web/src/lib/nearai/` | "Is it safe to accept?" and loan risk notes, shown only after the enclaves' Intel TDX and NVIDIA attestation and the reply's signature verify; "Ask privately", encrypted in the browser to an attested enclave key ([risk note](docs/features/risk-note.md), [private ask](docs/features/private-ask.md)) |
| NEP-413 signed messages | `apps/web/src/app/api/holders/route.ts` | A holder proves they hold a vault, to open its holders-only page, without moving it |

## Related work

- **Token-bound accounts (ERC-6551).** An NFT owns an account, and control passes with the NFT.
  The account lives on the same EVM chain as its NFT, so it can't hold native Bitcoin, and a buyer
  still has to check what it approved before the sale. Bearer controls native coins on chains where
  a signed transaction can't be revoked, which is why it needs the seal.
- **Wallet NFTs that keep a record of signatures.** Other designs on Chain Signatures record each
  signature request and pause signing while a token is for sale; the buyer checks that no earlier
  signature can still be used. They allow a wallet that's used and then sold. Bearer gives that up
  for a check that needs nothing but the live state (the table under [The seal](#the-seal)).
- **NEAR accounts that change hands.** House of Stake's TLAs are keyless named accounts whose
  control moves on chain. Bearer builds on them: a vault can rent one as its name. Any transferable
  account that can request chain signatures faces the same question of a withdrawal signed before
  the hand-over; the seal is one answer to it.

## What has been demonstrated

Three kinds of evidence, kept apart so they aren't confused. Raw reports and every identifier are
in [docs/SPIKES.md](docs/SPIKES.md).

**1. Local sandbox (simulated chains).** The contracts run in a real NEAR sandbox with a mock MPC
signer. These are simulations, not transactions on Bitcoin, Base or Solana.

- 140 sandbox tests (30 for the vault, 15 for the market, 13 for the schedule, 16 for lending, 13
  for the switch, 16 for standing payments, 6 for earnings, 5 for vault names against House of
  Stake's own TLA contracts, 3 for a receiver that breaks the seal in its transfer callback and asks
  for the vault back, and 23 for a sale through NEAR Intents against the Verifier's own wasm, six of
  them the site's Sell, Buy, Cancel and Cash out batches against SocialDB's own wasm too) and 180
  unit tests in the eight contracts. Every Bearer contract runs as its locked build from `contracts/res`
  ([contracts/tests](contracts/tests/README.md)). Each signed transaction is checked independently: viem for Base,
  bitcoinjs-lib and noble for Bitcoin, `@solana/web3.js` for Solana.
- `pnpm demo:dry` runs the vault's lifecycle and the attacks against simulated ledgers that apply
  each signed transaction and refuse anything spent twice. It ends with "22/22 checks passed".
- **The seal, fuzzed** (`contracts/bearer/tests/seal_fuzz.rs`): 2,000 random sequences of 80 steps
  on every push, on the locked contract's source, checking the threat model's I1 to I4 after every
  step, with callbacks arriving late, out of order and with random results. `scripts/seal-mutants.sh`
  removes one guard at a time, nine times, and the fuzzer catches every broken copy. A longer run,
  50,000 sequences of 100 steps (5 million steps), held too ([docs/FUZZING.md](docs/FUZZING.md)).

**2. Real transactions on an earlier test contract** (`v3a.bearer-1108-ffb3.testnet`, against NEAR's
real MPC signer). Each paid the vault's own address. So each proves the contract can sign and the
other chain accepts it, not a payout to a separate person.

| Chain | Signed through the contract | On its own chain |
|---|---|---|
| Bitcoin testnet4 | 1–4 inputs joined into one callback, 6.5–8.4 s (one run each) | **Confirmed** in block 159,948: [`ce01f9ff…58b6`](https://mempool.space/testnet4/tx/ce01f9fffdf0f362641a4f6882257295ae63de6146c5a3478704ef809bf958b6). alice transferred the sealed vault to bob first; bob broke the seal and withdrew in one NEAR transaction |
| Base Sepolia | 5 of 5, median 7.7 s (N = 5) | **Confirmed**: [`0xb347…20e3`](https://sepolia.basescan.org/tx/0xb347d755df6105ef2deb58158533f31fa5687586992308ee2fed0e4622ee20e3) |
| Solana devnet | 2 of 2, 7.7 s and 8.3 s (N = 2) | **Finalized** in slot 520,280,234: [`jQCk6nNL…grmt`](https://explorer.solana.com/tx/jQCk6nNLGvbAfkrxGizGhvqiUpnUZeA4b58tU3SEFdNA3La2g5PqTY6uod3zWMJk7yB9wfvZebVzFa73oEdgrmt?cluster=devnet) |

**3. The final contract, `bearer.testnet`, and the contracts around it.**

- **Reproducible and locked.** It runs the reproducible build: two rebuilds gave identical bytes,
  and the on-chain code hash matches. It's locked: its only key was deleted
  ([tx](https://testnet.nearblocks.io/txns/J87dPH7D1LG7PLwvyzqwFbBKMsQ7pAd7Nxfn1DrvsaVT)). The proof
  page checks both from your browser.
- **The same signing checks passed:**
  - Base: 5 of 5, median 7.6 s.
  - Ed25519: 5 of 5.
  - Bitcoin: 1–4 joined inputs, verified.
  - Solana: signed and verified.

  These weren't broadcast: those vaults held no funds.
- **Bitcoin that changed hands without a Bitcoin transaction.** Sealed vault No. 0006 held 684,666
  sats of testnet Bitcoin. The owner's wallet handed it to a second account in one NEAR transaction
  ([handover](https://testnet.nearblocks.io/txns/H3XPWh2n5cvDKaqKS8pY4kSCjXDCaPgG3fp6E8beJJYj)), and nothing happened on Bitcoin: the coin deposited at
  the vault's address stayed there until the new holder's withdrawal spent it ([address](https://blockstream.info/testnet4/address/tb1qqtlwr0xlr8ex8qldu3nea5s2kc4ajzrsnd2g4g)). The new holder
  broke the seal and withdrew 300,000 sats into sealed vault No. 0009
  ([Bitcoin](https://blockstream.info/testnet4/tx/6002c967889d8185b4457837db9c44369b06af0208998cb445a64cea2b5e1e23), confirmed in testnet4 block 160,228). They also withdrew 0.5 SOL
  ([Solana](https://explorer.solana.com/tx/5FQ1wbWQrcLEpb4aqBgpCb3KC5D1UQvPR1aWFjaeEfLBW3eNqFQp2aLMxMKd4NwSeBy86sznnyDvAgoXe4T5XSqm?cluster=devnet), finalized).
- **A funded withdrawal through a wallet.** The owner opened vault No. 0005 and withdrew 0.0002 ETH
  to a separate Base Sepolia address, in one NEAR transaction from their own wallet
  ([NEAR](https://testnet.nearblocks.io/txns/9ioTWzebJRgkTaRLG9ZVNQzFKdyX9RSqkxMKwjN4UKwf)). Base Sepolia confirmed it in block 56,685,109
  ([0x1678…5017](https://sepolia.basescan.org/tx/0x167897cae482d693f5a321ec459c3204270efcd735d11bb5ff95c0ea0ab65017)).
- **Two signatures for one nonce, on a real chain (T10).** Vault No. 0001 requested two Base
  withdrawals for the same nonce, as a retry could leave them, and both were broadcast together.
  Base Sepolia confirmed one
  ([0xcda9…ed00](https://sepolia.basescan.org/tx/0xcda94fc2657424ccc34d972c4015e517f12a75bfaca0aeeeea52d7b89ffded00))
  and refused the other; sent again afterwards, it got "nonce too low". The same on Bitcoin
  testnet4: vault No. 0011 requested two spends of one coin with different fees, both were
  broadcast, and block 163,878 took one ([ae23…f4a6](https://mempool.space/testnet4/tx/ae233d909b96a97e2da0fc0a5458404fe8472640d4cf1503a1fed611b154f4a6)); the other never confirmed.
- **Five attacks, sent as real transactions, all refused.** A former owner withdrawing and breaking
  a seal, an opened vault transferred, a sealed vault withdrawn, a raw `sign` call. Each got its
  expected error and none reached the signer. The attack lab on the site re-reads these
  transactions from NEAR when you press Check.
- **One market sale.** Vault No. 0004 for 0.1 NEAR, alice to bob
  ([purchase](https://testnet.nearblocks.io/txns/GCuy9zAFHGeN8ZsjgvUyaF8Uzz4xvW4UvNessKMMYv6F)). It
  arrived sealed with 0 signatures, and alice received exactly the price plus her listing deposit.
  The market contract (`bearer-market.testnet`) is reproducibly built and locked too
  ([tx](https://testnet.nearblocks.io/txns/G8t9cc9xKa7ymc84hCtk8xeRG2JKBao8auFLKLg1SHVK)).
- **A scheduled handover.** Vault No. 0007, scheduled by alice for bob and not cancellable, was
  handed over on its date by a third account
  ([tx](https://testnet.nearblocks.io/txns/76eGYPzRDspJi3YXLXVGU1zDnj8wcNF14kSz8Vu2HUpt)). It arrived
  sealed with 0 signatures. Earlier moves were refused: an early release, a cancel, and alice
  breaking the seal. A vault scheduled for an unregistered name waited until that account existed.
  The schedule contract (`bearer-schedule.testnet`) is reproducibly built and locked
  ([tx](https://testnet.nearblocks.io/txns/6wAyfjD218s7DvCwuzK7nEtAdLDQK5eZujY3caDJRekx)).
- **Loans.** On `bearer-lend.testnet`, one loan repaid, one foreclosed and one taken back, each
  balance change exact ([lending](docs/features/lend.md)).
- **If I go quiet.** On `bearer-switch.testnet`, a stranger handed one vault on after its owner
  went quiet, and another was kept while its beneficiary didn't exist ([switch](docs/features/switch.md)).
- **Standing payments.** Vault No. 0037 paid twice on Base Sepolia, one period apart
  ([NEAR](https://testnet.nearblocks.io/txns/4WpbZyGjXaxxwTs2HSb1RyMEDSAxA2ZyrfoRKz8uLgaq),
  [Base](https://sepolia.basescan.org/tx/0x39297f516c04f6f73e6aed05aa7e708125aca17b5ba3753ad177e88bef813037);
  [standing payments](docs/features/standing.md)).
- **Earnings.** A 0.3 NEAR stream paid vault No. 0041's holders exactly 0.3 NEAR; alice's claim
  after handing the vault to bob was refused, and a stopped stream kept what had accrued for the
  vault ([earnings](docs/features/earn.md)).
- **Vault names.** Vault No. 0038 rents `vault-0038.bearer-tla.testnet` through House of Stake's TLA
  contracts, deployed on testnet by Bearer from their code because their testnet deployment's price
  feed stopped ([names](docs/features/names.md)).
- **Attested NEAR AI.** "Is it safe to accept?" on vault No. 0046 (sealed and funded: accept) and
  No. 0012 (opened: decline), and a risk note on vault No. 0027's loan, each saved with its
  attestation evidence. "Ask privately" on vault No. 0046: Bearer's relay saw 6,910 bytes of
  ciphertext, the answer was decrypted on the asker's side, and the enclave's signature over the
  encrypted bytes verified ([reports](apps/web/scripts/reports/)).
- **Reseal.** Bob's opened vault No. 0001 resealed its remaining Base ETH into a new vault, No. 0058:
  one NEAR transaction, [confirmed on Base](https://sepolia.basescan.org/tx/0x8db63c9d1c84463cedcbe515807cc67733adbdf8fbb12844ea8149f0f14b9e65);
  No. 0058 is sealed with 0 signatures and holds exactly what moved; No. 0001 is still opened
  ([report](apps/web/scripts/reports/reseal-1-2026-12-05.json)).
- **Send as a link from a wallet.** Test vault No. 0057 went into a fresh link with a sealed note,
  and the link handed it back, sealed with 0 signatures
  ([report](apps/web/scripts/reports/send-link-57-2026-12-05.json)).
- **A prize, paid by a contract Bearer didn't write.** Bakeoff (another project by the same team
  lead) escrowed vault No. 0062, funded from faucets with 2.5 SOL and 0.0039 BTC, in a challenge
  contract with no access keys
  ([`vault-prize-20261209…`](https://testnet.nearblocks.io/address/vault-prize-20261209.bakeoff-vaults-20261208.testnet)).
  A submission passed the challenge's sealed evaluation in OutLayer's TEE, every model answer signed
  by NEAR AI's attested key, and the contract's callback sent the vault to the winner, who holds it
  sealed with 0 signatures ([vault No. 0062](https://bearervault.xyz/v/62),
  [Bakeoff#49](https://github.com/successaje/bakeoff/pull/49)). The challenge contract can't open a vault it holds, so it couldn't have
  drained it.

The standing-payments, names and earnings contracts are reproducibly built and locked like the
others, and so is Bearer's TLA fleet.

**Through a browser wallet.** On the live site, the owner's own testnet wallets did every core flow:
- created two vaults;
- listed one and bought it from a second account (the seller was paid 2.01 NEAR: the price plus
  the listing deposit);
- handed it back;
- scheduled a handover, then cancelled it;
- opened the vault and withdrew Base Sepolia ETH to a separate address.

Details are in docs/SPIKES.md.

**On mainnet, with no funds.** The NEAR Intents sale was checked against `intents.near`: a signed
sale passed every check up to the balances, and a tampered signature and an unregistered key were
refused ([report](contracts/tests/spike/reports/intents-check-2026-12-05T07-56-49.509Z.json)).

**On mainnet, with real USDC.** Then the first real trade: sealed vault No. 2 on `bearervault.near`
went from one account to another for 0.10 USDC in [one `execute_intents`](https://nearblocks.io/txns/DAxnSqp52fm4qeoRgEmBU7zCsAHWbiWwuBqfRnFgtWBC), and the buyer
withdrew it still sealed, with 0 signatures ([intents](docs/features/intents.md#whats-proven)).

**In a sandbox, against the Verifier's own code.** `contracts/tests/fixtures/intents_verifier.wasm`
is `intents.near`'s deployed wasm, checked against its code hash. Beside the locked Bearer contract
it ran the whole sale: the vault deposited sealed, two signed intents settled by a third account,
the vault withdrawn to the buyer sealed with 0 signatures, the price withdrawn to the seller, and
the fee exactly as the SDK computes it. Replays, half a sale, tampered intents, unknown keys and an
opened vault were each refused ([intents.md](docs/features/intents.md)).

A signature, a self-transfer or one sale is not proof of every possible withdrawal, or of the full
flow in a browser wallet. What's left is listed under [What comes next](#what-comes-next).

## Check the claims yourself

Every on-chain claim above can be checked with one command. It only reads public endpoints (NEAR
testnet RPC and archival nodes, Blockstream's testnet4 API, Base Sepolia, Solana devnet), holds no
keys and sends nothing:

```bash
pnpm verify        # or: node scripts/verify.mjs  (Node 22+, nothing to install)
```

You should see 74 ✓ in two or three minutes, ending `74 claims in … s: 74 ✓, 0 ✗`. Among them:

- each of the eight contracts has no access keys, runs the wasm committed in `contracts/res/`, and
  names a commit that is in this repository;
- the coin deposited at vault No. 0006's address stayed put until a withdrawal spent it, and that
  spend is, byte for byte, the one the contract signed after its new holder broke the seal;
- vault No. 0009 is sealed with 0 signatures and holds 300,000 sats and 0.5 SOL;
- every sealed vault on `bearer.testnet` has 0 signatures;
- each recorded attack failed with its expected error;
- vault No. 0010 went through three Bearer links and on to an account, still sealed, and a link's own
  key, with no wallet, broke vault No. 0012's seal and withdrew its Bitcoin;
- the sale, the scheduled handover, the repaid and the foreclosed loans, the switch's hand-over and
  the vault it kept for a missing beneficiary, the wallet withdrawal and both pairs of T10 transactions
  are on chain as described, and in each pair only one ever confirmed.

`✗` means the chain disagrees, and the command exits 1. `?` means a public endpoint didn't answer;
run it again, and `--strict` makes that fail too (exit 2). `--json report.json` writes every result
with its source, and `--recheck report.json` checks again only the claims that report couldn't. The [Claims on chain](https://github.com/successaje/bearer/actions/workflows/claims.yml)
workflow runs it daily with `--strict`, so its badge is green only when every claim was checked.

## Try it

**Hosted** at [bearervault.xyz](https://bearervault.xyz), against `bearer.testnet`:

1. Open [/proof](https://bearervault.xyz/proof). It reads, from your browser:
   - that the contract has no access keys;
   - that its code hash matches the reproducible build;
   - the MPC signer's version and the deployed settings;
   - for all eight contracts and the TLA fleet vault names rent from: no keys, the code hash of the
     build in `contracts/res`, and the commit each one names.

   Then follow the evidence, with its limits next to it.
2. Open vault [No. 0001](https://bearervault.xyz/v/1) (opened, with signatures for all three
   chains) and press **Check all** in its attack lab.
3. Open vault [No. 0046](https://bearervault.xyz/v/46) and run "Is it safe to accept?", or
   ask it something privately: your browser checks NEAR AI's enclaves itself before anything is sent.
4. Open the [market](https://bearervault.xyz/market). Connecting a testnet wallet lets you
   create, transfer, list and buy, and send a vault as a link from its page.
5. Open [vault No. 0009's holders' page](https://bearervault.xyz/v/9/holders) and sign with any
   testnet wallet. You're refused: `finishr.testnet` holds it. Create a vault, and its holders' page
   opens for you; transfer it, and it closes for you and opens for the new holder.

**Local.** Needs Node 22.22+ (near-sandbox's minimum) and pnpm 10.2.1:

```bash
pnpm install
pnpm dev                 # the web app at localhost:3000 on testnet: the live contracts, NEAR wallets through near-connect
pnpm demo:dry            # the whole story in ~15 s, no funds needed: ends "✓ 22/22 checks passed"
pnpm test:contracts      # unit tests, then sandbox tests (also needs Rust and the wasm32 target)
```

`pnpm dev` reads `bearer.testnet` and its escrow contracts by default, as the live site does.
`demo:dry` uses the committed contracts (`contracts/res/`) and simulated ledgers; their lines start
with `SIMULATED`. It isn't a live three-chain test.

**The simulated demo**, with seeded vaults and demo accounts and no wallet needed (everything
labelled `SIMULATED`):

```bash
NEXT_PUBLIC_NETWORK=mock pnpm dev
```

**Rebuild the deployed contract and compare.** This needs Docker and cargo-near 0.22.0. The source
metadata embeds the commit, so build from the one the contract names, `71f194e`:

```bash
git checkout 71f194e
cargo near build reproducible-wasm --manifest-path contracts/bearer/Cargo.toml
shasum -a 256 contracts/target/near/bearer/bearer.wasm   # 05b27506…8619, as in contracts/res/SHA256SUMS
```

The [Locked contracts](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml)
workflow does this on GitHub for all eight locked contracts, each from the commit it names, and
also compares the result with the code hash on NEAR testnet.

**Repeat the testnet runs** from `contracts/tests`. This needs `BEARER_TESTNET_PARENT` in `.env`,
a faucet-created testnet account:

```bash
pnpm spike:testnet setup
pnpm spike:testnet run
```

## Ways a vault changes hands

Each way keeps the vault sealed until it arrives. The contracts behind the first three are
deployed on NEAR testnet, reproducibly built and locked; a link needs no contract of its own.

| | How | Measured |
|---|---|---|
| **Hand over** | `nft_transfer` on `bearer.testnet`, or in person with a QR code (`/v/[id]/handover`) | 6 handovers of vault No. 0007: final in a median 4.6 s (4.0–5.8 s, timed from a laptop), 4.0 Tgas = 0.0004 NEAR each; sealed, 0 signatures after every one ([report](contracts/tests/spike/reports/testnet-handover-2026-11-09T18-05-40.934Z.json)) |
| **Sell** | `bearer-market.testnet` holds a listed vault in escrow; the buyer pays the exact price, gets the vault, then the seller is paid | Vault No. 0004 sold for 0.1 NEAR ([purchase](https://testnet.nearblocks.io/txns/GCuy9zAFHGeN8ZsjgvUyaF8Uzz4xvW4UvNessKMMYv6F)); it arrived sealed with 0 signatures |
| **Schedule** | `bearer-schedule.testnet` holds it until a date; on or after it, anyone can hand it over, only to the chosen recipient | Vault No. 0007 handed to bob on its date by a third account ([tx](https://testnet.nearblocks.io/txns/76eGYPzRDspJi3YXLXVGU1zDnj8wcNF14kSz8Vu2HUpt)) |
| **Send as a link** | `/claim#<key>`: the key's NEAR account holds the vault. A holder with a wallet sends it from the vault's page, in one approval that funds the link and moves the vault in, with an optional sealed note. Whoever opens the link holds it, with no wallet, and can pass it on as a new link, which empties the old one ([docs/features/bearer-links.md](docs/features/bearer-links.md)) | Vault No. 0010 passed through three links and on to an account, sealed with 0 signatures; each earlier link then read empty. Link 2, with no wallet, broke vault No. 0012's seal and withdrew 9,718 sats in one NEAR transaction signed by its own key ([NEAR](https://testnet.nearblocks.io/txns/HDeV3xPnpxn24NbcA3ja45hZyqty8wVbrPBmo3DZrZA), [Bitcoin](https://blockstream.info/testnet4/tx/4c3191e9c2c9177654dab2a7b43459ed5800040e41fa0279eae0e81f6a3d3519), block 160,397). Sent from a wallet: a test vault, No. 0057, went into a fresh link with a sealed note, and the link handed it back, sealed with 0 signatures ([report](apps/web/scripts/reports/send-link-57-2026-12-05.json)) |
| **Sell through NEAR Intents** | The seller deposits the vault in `intents.near` with `nft_transfer_call`; seller and buyer each sign a `token_diff` (the vault for USDC); one `execute_intents` settles both, and the buyer withdraws the vault with `nft_withdraw` ([docs/features/intents.md](docs/features/intents.md)) | Mainnet only: Intents has no testnet. In a sandbox, against `intents.near`'s own wasm, the whole sale runs: in sealed, settled, out to the buyer sealed with 0 signatures. Checked against `intents.near` with no funds, then run for real on mainnet: a sealed vault for 0.10 USDC |

## The web app

| Page | What it's for |
|---|---|
| `/v/[id]` | A vault's public page: seal, observed balances, custody, signatures, the attack lab, and for an opened vault's holder, "Reseal into a new vault", and "Is it safe to accept?": an attested NEAR AI check of the vault's live facts, with "Ask privately" for questions encrypted end to end to an enclave the browser attests itself ([private-ask.md](docs/features/private-ask.md)). Its holder can send it as a link from here, with a sealed note. A switch or a schedule offers a calendar reminder |
| `/market` | Sealed vaults for sale, held in escrow by the market contract, sorted by newest, price or what's inside; list from a vault's page, buy at exactly the listed price, with the acceptance check in the buy sheet |
| `/lend` | Loan requests backed by sealed vaults, and loans running; borrow from a vault's page, lend from the request's page |
| `/account` | Your account: what you have for sale, what sold and what you were paid, payouts to claim, and everything that happened to your vaults. The bell in the header shows what others did: a sale, a vault handed or scheduled to you |
| `/create` | Make a vault: pick what it's for (a gift, a prize, savings…); its emoji becomes the card's portrait, and the card is drawn from the vault's own keys ([docs/features/card-art.md](docs/features/card-art.md)) |
| `/claim` | Open a Bearer link: read its sealed note, check the vault, pass it on as a new link (with a note of your own), send it to a NEAR account, or break the seal and withdraw, with no wallet |
| `/v/[id]/handover` | Hand a vault over in person: a QR code for the recipient, and the card flips when the transfer lands |
| `/v/[id]/pay` | A payment request for a vault, with wallet-ready QR codes on any of the three chains; it names the vault, never an address, so it keeps paying whoever holds it ([docs/features/pay.md](docs/features/pay.md)) |
| `/v/[id]/holders` | A page only the vault's current holder can open, proved with a signed NEP-413 message ([docs/features/holders.md](docs/features/holders.md)) |
| `/v/[id]/certificate` | A printable bearer certificate, one A4 page, with a QR code to the live seal |
| `/proof` | Live checks against NEAR testnet, every locked contract's keys and build, every measured number, and the threat table |
| `/derive` | Recompute a vault's three addresses in the browser from the MPC root keys |
| `/badge/[id].svg` · `/api/seal/[id]` | The seal check for anywhere else: a live badge for a listing, a README or a prize page, and the same check as JSON for any app ([docs/features/seal-check.md](docs/features/seal-check.md)) |
| `/mainnet` · `/mainnet/v/[id]` | The vaults on `bearervault.near`, read live; offers for sale, each checked as a buyer's browser would; Sell and Buy through NEAR Intents, up to 10 USDC per offer ([docs/features/intents.md](docs/features/intents.md)) |
| `/agents` | For AI agents: installing the MCP server, its tools, and what it won't do |
| `/changelog` | What's new, by day, with the commits behind each change |
| `/nft/[id].svg` | The vault NFT's image: its rosette and portrait, drawn from its keys, with its live seal and the band of whichever contract holds it |

Each one is described in [docs/features](docs/features).

On testnet, most of what `/market` and `/lend` show was made by the project's own test accounts
(sub-accounts of `bearer-1108-ffb3.testnet`), through the same locked contracts, so the pages show
them in use: [docs/features/demo-data.md](docs/features/demo-data.md) lists every vault.

## Architecture

```text
 wallet ── NEAR tx ──▶ Bearer contract ── sign(payload built here) ──▶ MPC signer (v1.signer-prod)
                          │  ▲                                              │
                          │  └──────────── signature (callback, verified) ◀─┘
                          └── stores the signed Bitcoin / Base / Solana tx ──▶ anyone broadcasts it
```

The contract builds every payload itself:
- Base: EIP-1559 transfers with empty calldata;
- Bitcoin: P2WPKH spends with SIGHASH_ALL and change back to the vault;
- Solana: one system transfer with a recent blockhash.

It verifies each signature against the vault's stored key and stores the signed transaction
publicly. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Security: what protects you, and what doesn't

Bearer is built so that you don't have to take our word for anything. Here's what protects a vault
today, what doesn't, and what we'll do before anyone uses it with real money.

### What protects you today

- **The seal.** While a vault is sealed, nobody can get a withdrawal signed for it, not even its
  owner, and only sealed vaults change hands. So no vault can be passed on with a withdrawal
  already signed and held back ([how](#the-hidden-pre-signed-transaction)).
- **Locked contracts.** All eight of Bearer's contracts (the vaults, market, schedule, lending,
  switch, standing payments, vault names and earnings) have no access keys, so nobody, including
  us, can change or upgrade them. [/proof](https://bearervault.xyz/proof) checks each one live.
- **Reproducible builds.** Each locked contract's code hash matches a build anyone can repeat from
  this repository, and [CI rebuilds them](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml)
  on every push.
- **Claims you can re-run.** `pnpm verify` checks 74 claims against the chains, such as "every sealed
  vault has 0 signatures" ([details](#check-the-claims-yourself)). CI
  [runs them too](https://github.com/successaje/bearer/actions/workflows/claims.yml).
- **Attacks tried for real.** The [attack lab](https://bearervault.xyz/v/1#attack-lab) sends
  five real attacks to testnet, and each is refused with its expected error. The
  [threat model](docs/THREAT_MODEL.md) lists every threat with the test that covers it.
- **The rule, fuzzed.** On every push, CI runs random sequences of everything anyone can do to a
  vault against the locked contract's source and checks the seal after every step, and checks the
  fuzzer still catches nine broken copies of the contract ([fuzzing](docs/FUZZING.md)).
- **Keys stay with you.** Bearer never holds a key that can move your coins: the vault's addresses
  answer only to NEAR's MPC network, on the contract's rules. A Bearer link's key lives after the
  `#`, which browsers never send to a server. CI scans every commit for leaked secrets.

### What it doesn't protect against

- **Testnet prototype, not audited.**
- **Trust.** It relies on NEAR, its MPC signing network, the deployed contracts and each external
  chain's normal operation. All eight contracts are open source, reproducibly built and locked:
  none has a key, so nobody can change them. A vault's name also depends on House of Stake's TLA
  contracts: it has to be renewed, and it runs their shared wallet code, which they can change
  ([docs/features/names.md](docs/features/names.md)).
- **Lost means lost.** A vault is a bearer object, like cash: whoever holds the account (or the link)
  holds the vault, and if you lose it, nobody, including us, can get it back.
- **Opened is final.** Once opened, a vault can't be transferred or sealed again.
- **Balances.** The ones shown come from public data sources (Blockstream Esplora, Base Sepolia RPC,
  Solana devnet RPC), with their source, time and confirmation status. They can lag or be
  incomplete, and the contract never relies on them. USD figures use fixed reference prices, not
  live quotes.
- **Sealed isn't a valuation.** A seal says no withdrawal was ever signed; it doesn't say what the
  coins are worth, or that the listing price is fair.
- **Mind which evidence you're reading.** The earlier test contract and the final locked one have
  different evidence; read the reports before drawing conclusions.
- **The certificate isn't proof.** A printed certificate or QR code helps a person find and inspect
  a vault; ownership is what the contract says.
- **Not every threat is fully tested.** The [threat model](docs/THREAT_MODEL.md) marks each row as
  tested, partly tested or handled by policy, with the test that covers it.

### Before real money

- **An independent security audit comes before any launch beyond small amounts.** We'd fund it with a
  NEAR ecosystem grant. Until then, the site's mainnet area sells and buys vaults through NEAR Intents
  only up to 10 USDC per offer, with every step signed in the user's own wallet
  ([INTENTS_SALE.md](docs/INTENTS_SALE.md)).
- **One small proof on mainnet, done on Base.** `bearervault.near` runs the same locked bytes as
  `bearer.testnet` and was locked before its first vault existed. Vault No. 1 changed hands sealed
  holding real ETH, and its new holder withdrew it through NEAR's MPC network
  ([the run](docs/features/mainnet.md#the-run)). It's a proof, not a launch. The first NEAR Intents
  trade followed on a second vault ([intents](docs/features/intents.md)); Solana's leg comes next.
  Bitcoin is left out, since that build wasn't made for mainnet Bitcoin.
- **The canonical mainnet contract is a new, audited build,** not the proof's copy of the testnet
  bytes. It's where mainnet Bitcoin comes in. Fees stay out of it: they belong in the contracts built
  on top, such as the market and lending, so no operator sits in the custody path.
- **New versions, not upgrades.** Locked contracts can't be patched, so any fix or improvement ships
  as a new contract beside the old one, and each vault stays on the contract it was made on.

## What comes next

The full plan, with what's shipped, what's next and what we've decided not to do, is in
[docs/ROADMAP.md](docs/ROADMAP.md). In short:

- **Next:** sealed notes between accounts; email alerts; a simpler navigation built around the
  vault; savings goals. Selling through NEAR Intents is done: the first trade ran on mainnet, and
  `/mainnet` sells and buys up to 10 USDC per offer ([docs/features/intents.md](docs/features/intents.md)).
- **Later:** an independent audit, then mainnet, with funding from any token through NEAR Intents;
  then Bearer as a protocol other apps build on, through a stable SDK and versioned contracts.

## Sustainability

- **Revenue.** The market contract on testnet takes no fee. The mainnet market would take 0.5% of
  each sale; it would be a new contract, since the testnet one is locked and can't change.
- **Integration.** `packages/sdk` is the surface for wallets, OTC desks and apps: check a vault
  before accepting it, read it, then create, transfer, list, buy or schedule, with its testnet
  client, and sell through NEAR Intents. Apps that don't use the SDK call `/api/seal`, and agents
  use the MCP server.
- **Mainnet.** An independent audit comes before any launch beyond small amounts: Bitcoin on
  mainnet, and sales on the site above 10 USDC per offer. We'd fund it with a NEAR ecosystem grant.

## Repository

```text
apps/web            Next.js app: a simulated demo, or the testnet contract with NEAR wallets
contracts/bearer    the NEAR contract (near-sdk 5.30)
contracts/market    the market: sells sealed vaults from escrow
contracts/schedule  the scheduled handover: holds a sealed vault until a date
contracts/lend      lending: holds a pledged vault until the loan is repaid or the lender takes it
contracts/switch    if I go quiet: holds a vault while its owner checks in, then hands it to their beneficiary
contracts/standing  standing payments: pays a fixed amount from a vault to a named payee every period
contracts/names     vault names: rents a vault a NEAR account under a TLA, through House of Stake's contracts
contracts/earn      vault earnings: NEAR streamed to a vault, claimed by whoever holds it
contracts/mock-signer   an MPC signer stand-in for the sandbox
contracts/mock-receiver an NFT receiver that breaks the seal in its transfer callback (T6, sandbox only)
contracts/tests     sandbox tests (near-sandbox) and testnet and mainnet scripts
packages/sdk        shared types, the client interface, the seal check, Bearer links, and the NEAR Intents sale
packages/mcp        an MCP server for AI agents: the seal check, offers on mainnet, and creating and handing over vaults
docs                architecture, threat model, decisions, spikes, and one page per web feature
```

## Built with

Libraries: near-sdk, near-contract-standards, k256 and ed25519-dalek (mock signer), Next.js, React,
TanStack Query, Radix, near-connect (@hot-labs), qrcode.react, viem, bitcoinjs-lib, @noble and
@scure, @solana/web3.js, Phala's dcap-qvl. AI tools: Claude Code (Anthropic) is used throughout for
code, tests and documentation. Bearer shares no code with **Bakeoff**, another project by the same
team lead; Bakeoff's vault prizes use Bearer's published SDK from npm, as an outside integrator
would.

Built for the NEAR Hackathon, whose development window closed on 14 Nov 2026. What existed at that
deadline, and every addition since with its date, is in
[docs/JUDGING.md](docs/JUDGING.md#before-and-after-the-deadline).

## License

[MIT](LICENSE), © 2026 Success Aje.
