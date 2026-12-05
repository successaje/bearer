# Bearer

[![CI](https://github.com/successaje/bearer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/successaje/bearer/actions/workflows/ci.yml)
[![Locked contracts](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml/badge.svg?branch=main)](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml)
[![Claims on chain](https://github.com/successaje/bearer/actions/workflows/claims.yml/badge.svg?branch=main)](https://github.com/successaje/bearer/actions/workflows/claims.yml)

> **In plain words:** put Bitcoin, ETH or SOL in a sealed vault, and hand the vault to anyone: as a
> link, a QR code or to their NEAR account. The coins go with it without moving on their own chain,
> and whoever receives it can check that nobody took anything out or signed anything away first.
> When they're ready, they break the seal and the coins are theirs.

**A wallet NFT that can't be sold with a hidden pre-signed withdrawal: by construction, not by policy.**

Bitcoin that changes hands without a Bitcoin transaction.

A Bearer vault is a NEAR NFT that controls its own Bitcoin address, plus Base and Solana ones.
While it's sealed, it moves to its next owner in one NEAR transaction: final in about 5 seconds,
for 0.0004 NEAR in gas, with no Bitcoin fee and nothing moving on Bitcoin. Whoever receives it can
check that no withdrawal was ever signed for it. On Bitcoin itself, coins change owner only through
a Bitcoin transaction, and handing over a key leaves the giver a copy.

So you can give someone Bitcoin as a gift, send it as a link, pass a prize to a winner, sell a set of
assets as one package, or schedule a vault to be handed over on a date. The question each of those raises is how
the next owner can know you didn't sign a withdrawal before giving it away. Bearer answers it.

**A vault can also pay on its own.** Set it to pay someone a fixed amount every period (an
allowance, a salary, a subscription) from its own Bitcoin, ETH or SOL. The payee collects each
payment, and a fifth contract asks Bearer to sign exactly that amount to exactly that address, with
a capped fee, and nothing else. On testnet, vault No. 0037 paid twice on Base Sepolia, one period
apart ([standing payments](docs/features/standing.md)).

While the vault is sealed, its owner can transfer it but can't request a withdrawal signature. Once
the owner opens it, withdrawals work and transfers are disabled for good. So control of native
assets changes hands without moving them, and without the previous owner keeping a way to take
them back.

[Try Bearer](https://bearer-near.vercel.app) · [Verify the deployment](https://bearer-near.vercel.app/proof) · [Check the claims: `pnpm verify`](#check-the-claims-yourself) · [Every way a seller could keep the money](THREAT_MODEL.md) · [Full threat model](docs/THREAT_MODEL.md) · [Use cases](docs/USE_CASES.md)

Testnet prototype. Not audited. Don't use real funds.

## In plain words

**What it is.** A Bearer vault is like a sealed envelope of money that lives on the internet. You put
coins in it (Bitcoin, ETH on Base, SOL), and you can give the envelope to anyone. The coins stay put;
only who holds the envelope changes. Whoever holds it can see what's inside at any time, and can
check that the seal has never been broken. Breaking the seal is what lets you take the coins out,
and once it's broken, the vault can't be passed on again.

**Who it's for.**

- **A parent** starting a college fund the day a child is born, and handing it over on their 18th.
- **Someone giving crypto as a gift** to a friend with no wallet yet: send it as a link, and they
  open it when they're ready.
- **A tournament or hackathon** paying its winner: the prize is one vault, handed over in one step.
- **Two people trading**: sell a vault on the market, and the buyer gets it before the seller is paid.
- **A family planning ahead**: if the owner stops checking in, the vault goes to the person they named.

More in [docs/USE_CASES.md](docs/USE_CASES.md).

**How to use it, in three steps.**

1. **Create a vault and fund it.** Pick a name and a finish; send coins to its Bitcoin, Base and
   Solana addresses.
2. **Hand it over.** To a NEAR account, as a link, in person by QR code, on the market, on a date, or
   through a switch if you go quiet. It stays sealed the whole way.
3. **Open it.** The holder breaks the seal and withdraws to their own wallets.

**Why it's safe, and what isn't promised.** While a vault is sealed, nobody can sign a withdrawal
from it, not even its owner, so a vault can't be passed on with a hidden withdrawal kept back. The
eight contracts behind it are locked: nobody, including us, can change them. It's still a testnet
prototype that hasn't been audited, so don't put real money in it yet. What protects you, and what
doesn't, is spelled out under [Security](#security-what-protects-you-and-what-doesnt); where
Bearer goes next is in the [roadmap](docs/ROADMAP.md).

## The pitch

**Bearer turns a bundle of real coins into one object you can hand to anyone.** A vault holds
native Bitcoin, ETH and SOL at its own addresses. Give it to someone as a link, a QR code or to
their account, and the coins go with it: nothing moves on their chains, and the person giving it
keeps no way back in.

**The problem it solves.** Crypto has no cash. To give someone coins you either move them on every
chain (fees, delays, their address first) or hand over a key, and keep a copy. Selling a wallet is
worse: the seller can sign a withdrawal on the way out and broadcast it after you've paid.

**What's new.** A seal. While a vault is sealed, nobody can get a withdrawal signed for it, its owner
included, and only sealed vaults change hands. Breaking the seal is the only way to take the coins
out, and it's final. So whatever reaches you sealed is still whole, and you can check it in one look:
"Sealed. Signatures ever requested: 0."

**Why NEAR.** NEAR's Chain Signatures let one locked contract control native addresses on Bitcoin,
Base and Solana, with no bridge and no wrapped tokens; a hand-over is one NEAR transaction, final in
seconds. NEAR AI's attested enclaves let Bearer tell a buyer, in plain words and with proof, whether
a vault is safe to accept.

**Proof, not promises.** Eight contracts, all locked, so nobody (us included) can change them;
reproducible builds re-checked by CI; 74 claims anyone can re-run against the chains; real attacks
on testnet, each refused. The [judging map](docs/JUDGING.md) points at the code behind every claim.

**Recognition.** Second place, Open Innovation track, at the NEAR Hackathon: one of 39 track winners
from more than 2,400 submissions.

**Where it goes.** First, people: gifts, family savings, prizes, safe trades. Then a protocol:
wallets, gifting apps, prize platforms and OTC desks creating and handing over vaults through the
SDK. The [roadmap](docs/ROADMAP.md) says what's next, and what we won't do.

It runs on NEAR testnet and hasn't been audited: no real money until it has.

## Links

**The app** (NEAR testnet):

| | |
|---|---|
| [bearer-near.vercel.app](https://bearer-near.vercel.app) | The home page: the story in four short chapters |
| [Try it](https://bearer-near.vercel.app/try) | Six steps through a real vault on testnet, in about a minute |
| [Create a vault](https://bearer-near.vercel.app/create) | Name it, pick a finish, get its three addresses |
| [Market](https://bearer-near.vercel.app/market) · [Lend](https://bearer-near.vercel.app/lend) | Sealed vaults for sale, and loans against them (today's are [Bearer's own demo vaults](docs/features/demo-data.md)) |
| [Verify a vault](https://bearer-near.vercel.app/verify) | Check any vault's seal, signatures and contents |
| [How it works](https://bearer-near.vercel.app/how) | The rules, what you're trusting, and an FAQ |
| [Proof](https://bearer-near.vercel.app/proof) | Every contract checked live: locked, and matching its reproducible build |
| [A vault's attack lab](https://bearer-near.vercel.app/v/1#attack-lab) | Five real attacks on testnet, each refused |

**The docs:**

- [Where to find each Grand Prize criterion in the code](docs/JUDGING.md)
- [Use cases](docs/USE_CASES.md) · [Roadmap](docs/ROADMAP.md) · [Threat model](docs/THREAT_MODEL.md) ·
  [Every way a seller could keep the money](THREAT_MODEL.md)
- [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Spikes and measurements](docs/SPIKES.md) ·
  [Every feature, one page each](docs/features/)

**The code:**

- [contracts/](contracts/): the eight NEAR contracts, with their [locked builds](contracts/res/)
- [packages/sdk](packages/sdk/): `@bearer/sdk`, for wallets and apps that read or move vaults
- [apps/web](apps/web/): the site
- CI: [tests and secret scan](https://github.com/successaje/bearer/actions/workflows/ci.yml) ·
  [locked contracts rebuilt](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml) ·
  [claims checked on chain](https://github.com/successaje/bearer/actions/workflows/claims.yml)

## For judges: do X, see Y

Five checks. The first three need only a browser.

1. **No hidden pre-signed transaction.** Open [vault No. 0009](https://bearer-near.vercel.app/v/9).
   You'll see *Sealed* and *Signatures ever requested: 0*, marked LIVE: your browser just read them
   from `bearer.testnet`. A sealed vault can't get a signature at all, and only sealed vaults change
   hands, so a vault can't be sold with a signed withdrawal held back
   ([how](#the-hidden-pre-signed-transaction)).
2. **The attacks fail on testnet.** Open [vault No. 0001's attack lab](https://bearer-near.vercel.app/v/1#attack-lab)
   and press **Check all**. You'll see five real testnet transactions, each refused with
   its expected error:
   - a former owner withdrawing or breaking the seal: `ERR_NOT_OWNER`;
   - an opened vault changing hands: `ERR_VAULT_OPENED`;
   - a sealed vault withdrawing: `ERR_VAULT_SEALED`;
   - a raw signature: `MethodNotFound`.
3. **Nobody can change the contract.** Open [/proof](https://bearer-near.vercel.app/proof). You'll
   see *Contract locked* (no access keys) and a code hash that matches the reproducible build in
   `contracts/res`.
4. **Every claim, against the chains.** Run `pnpm verify` (Node 22+, nothing to install). You'll see
   `74 claims in … s: 74 ✓, 0 ✗`. One of them: every sealed vault on `bearer.testnet` has 0
   signatures.
5. **The whole flow, offline.** Run `pnpm install && pnpm demo:dry`. You'll see it run against the
   committed contracts, with simulated chains labelled `SIMULATED`, ending `✓ 22/22 checks passed`.

## How Bearer meets the NFT track brief

The track asks for "NFTs as accounts: assets that own money, earn royalties, hold inventory, and
carry credentials, memberships or access rights", and its example brief lists what a judge should
find. Each item, where it is, and how far Bearer goes:

| The brief asks for | In Bearer | Status |
|---|---|---|
| An NFT that owns money | A vault is a NEP-171 token that controls its own native Bitcoin, Base and Solana addresses through Chain Signatures (`contracts/bearer/src/lib.rs`, `withdraw_{btc,evm,sol}.rs`) | Met |
| Selling the NFT moves the wallet, its balance and its rights | One NEAR transaction moves the vault; nothing moves on the other chains; only the holder can ever get a withdrawal signed (`transfer.rs`, `seal.rs`) | Met |
| The README explains how control passes on transfer and what stops the old owner keeping access | [How Bearer works](#how-bearer-works) and [The hidden pre-signed transaction](#the-hidden-pre-signed-transaction) | Met |
| A threat model of every way a seller could try to keep the money | [THREAT_MODEL.md](THREAT_MODEL.md), with the full model in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) | Met |
| Tests for the transfer path, including a sale in the middle of a payout | `transfer_rejected_during_pending_signature` (T5), `a_signature_in_flight_blocks_the_sale` and `a_deposit_during_a_pending_sale_belongs_to_the_buyer` (`contracts/tests/market.test.ts`), with T1–T6 in `vault.test.ts` | Met |
| A history view per NFT: what it earned, what it paid out, who held it | Each vault's *History* tab lists the deposits observed at its addresses, every withdrawal and every holder ([vault No. 0001](https://bearer-near.vercel.app/v/1#history)), and every sale, loan, schedule and switch it went through, with the prices, terms and dates the escrow contracts logged ([docs/features/history.md](docs/features/history.md)) | Met |
| Earning: payments that accrue to the holder | Anyone can pay into a vault's addresses at any time, and whatever arrives belongs to whoever holds it when it's opened, so selling a sealed vault sells future payments too. `/v/[id]/pay` turns that into a shareable payment request with wallet-ready QR codes, and shows what has arrived ([docs/features/pay.md](docs/features/pay.md)). And anyone can stream NEAR to a vault over a term (`contracts/earn`): it accrues every second, and whoever holds the vault claims it, sealed or not, like a bearer bond's coupons; hand the vault on and the stream goes with it, and the old holder's claims are refused. On testnet a 0.3 NEAR stream paid vault No. 0041's holders exactly 0.3 NEAR, alice's claim after handing it to bob was refused, and a stopped stream kept what had accrued for the vault ([docs/features/earn.md](docs/features/earn.md)). Reproducibly built and locked. No royalty split: that would have to be in the locked Bearer contract or market | Met |
| A gated page only current holders can open | `/v/[id]/holders`: the holder signs a NEP-413 message, and the server checks the signature, that the key is a full-access key of the account, and that the account holds the vault now; anyone else, a former holder included, is refused ([docs/features/holders.md](docs/features/holders.md), `apps/web/src/app/api/holders/route.ts`) | Met |
| An NFT that does something on its own: pays from its own wallet on a schedule | A vault pays a fixed amount to a named payee every period, from its own coins (`contracts/standing`). The payee collects; the contract, holding the vault, asks Bearer to sign exactly that payment; the giver can make it unstoppable. Two payments on Base Sepolia from vault No. 0037, one period apart ([NEAR](https://testnet.nearblocks.io/txns/4WpbZyGjXaxxwTs2HSb1RyMEDSAxA2ZyrfoRKz8uLgaq), [Base](https://sepolia.basescan.org/tx/0x39297f516c04f6f73e6aed05aa7e708125aca17b5ba3753ad177e88bef813037); [docs/features/standing.md](docs/features/standing.md)). Reproducibly built and locked | Met |
| Dynamic NFTs | NEP-177 metadata whose media is a live image of the vault's seal (`lib.rs`) | Met |
| NEAR AI (Grand Prize) | On a loan request, an open model in NEAR AI Cloud's confidential enclaves writes a risk note on the loan's public facts. Bearer's server verifies every enclave first (Intel TDX quote with DCAP against Intel, NVIDIA's signed GPU verdict, the published compose, our nonce and the signing key in the quote) and shows the note only if the reply's signature recovers to that key over the exact bytes ([docs/features/risk-note.md](docs/features/risk-note.md); `pnpm --filter web check:nearai` runs the checks live). A real note on vault No. 0027's loan is saved with its evidence and re-checks offline (`-- --verify apps/web/scripts/reports/risk-note-27-2026-11-18.json`) | Met |
| Sub-accounts, Top Level Account names | A vault can rent a NEAR account of its own under a TLA, such as `vault-0038.bearer-tla.testnet`, through House of Stake's TLA contracts (`contracts/names`). The account has no keys and anyone can pay NEAR to it by name; only the holder of the opened vault can take it out, so it goes with a sealed vault. On testnet the names come from a copy of House of Stake's fleet deployed by Bearer from their own code, because their testnet deployment's price feed stopped ([docs/features/names.md](docs/features/names.md)). The names contract is reproducibly built and locked, and so is Bearer's TLA fleet, council included, after renewing the TLA to 2127; a name still has to be renewed, and runs House of Stake's shared wallet code (N8, N10). A Bearer link is still an implicit account made from a key | Met |

## The problem

Alice creates a wallet holding Bitcoin and sells control of it to Bob.

Even if Bob becomes the new owner, Alice may already have signed a Bitcoin transaction that sends
the coins somewhere else. She can keep it and broadcast it after the sale. Changing who owns an NFT
can't revoke a Bitcoin transaction that has already been signed.

A transferable wallet has to rule that out, not just show a new owner on a screen.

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

```text
            create_vault                  break_seal (owner, 1 yocto)
   (none) ───────────────▶  SEALED  ─────────────────────────────▶  OPENED
                             │  ▲                                    │
          internal_transfer  │  │ (owner changes,                    │ withdraw_* (btc / evm / sol)
          (any path)         └──┘  stays SEALED)                     ▼ (owner, repeatable)
                                                               signature records
   No arrow leaves OPENED. No arrow returns to SEALED.
```

So a vault that is still sealed has never had a withdrawal signature requested, on any chain, and
anyone can check that on its public page before accepting it.

## The hidden pre-signed transaction

The attack this design exists for: sign a withdrawal, keep it back, hand over or sell the vault,
then broadcast it. Bearer doesn't try to detect it afterwards. It makes the setup impossible:

- **A sealed vault can't get a signature.** Every `withdraw_*` on a sealed vault fails with
  `ERR_VAULT_SEALED`, even for its owner. The contract has no other way to sign: no raw-signing,
  admin or upgrade method, and its keys are deleted.
- **Only sealed vaults change hands.** `break_seal` is one-way, and every transfer path refuses an
  opened vault with `ERR_VAULT_OPENED`.
- **So a vault you receive has never had a signature requested, on any chain, ever.** Its
  `signatures_requested` is 0, readable by anyone through the `vault` view and shown live on its
  page.
- **Everything the contract did sign is public.** `withdrawals(token_id)` returns each request with
  the hash of what was signed and the signed transaction, and an NEP-297 event logs it.

Three ways a wallet NFT can answer this attack, and what each leaves the buyer to check:

| Approach | How it works | What the buyer still has to check |
|---|---|---|
| Keep a record of signatures | The contract lists what it has signed; the buyer reads the list before buying | That every earlier signature is already spent or can no longer be used |
| Refuse signatures around a sale | Signing is blocked for a period, such as an ownership epoch | That no signature from before that period is still waiting to be broadcast |
| **The seal (Bearer)** | A sealed vault can't get a signature at all, and only sealed vaults change hands | Nothing beyond the vault's live state: 0 signatures, ever |

[THREAT_MODEL.md](THREAT_MODEL.md) lists every way a seller could try to keep the money, with the
test and the testnet transaction behind each one.

## Why NEAR

NEAR is where the ownership and the rules live:

- A NEAR contract records who holds each vault and enforces sealed or opened.
- NEAR Chain Signatures lets that contract request signatures for vault-specific addresses on other
  chains, but only through the withdrawal methods its rules allow.
- Transferring the NFT changes who may authorise a future withdrawal, without moving the assets.

This depends on the deployed contract and NEAR's signing network behaving as specified. It doesn't
remove network, contract or key-management risk.

| NEAR feature | Where | What it does in Bearer |
|---|---|---|
| Chain Signatures (`v1.signer-prod.testnet`, domains 0 and 1) | `contracts/bearer/src/withdraw_{evm,btc,sol}.rs` | Each vault controls native Bitcoin, Base and Solana addresses; the contract signs only withdrawals it builds, only for opened vaults, only for their owner |
| NEP-171 + NEP-177 | `contracts/bearer/src/lib.rs`, `transfer.rs` | The vault is a standard NFT; every transfer path goes through one seal gate. Its media is a live image of its seal |
| NEP-297 events | `events.rs` | Indexable history: created, transferred, opened, withdrawals requested, signed or failed |
| Yield/resume (through the signer) | the `on_*_signed` callbacks | Asynchronous signatures inside one user action; Bitcoin joins one request per input into one callback |
| Cross-contract calls | `create_vault`, `contracts/market` | Keys fetched at creation; the market settles a sale by moving the vault, then the money |
| NEAR Intents (`intents.near`) | `packages/sdk/src/intents.ts` | A sealed vault sold for USDC in one atomic settlement: deposited with `nft_transfer_call`, traded with two signed `token_diff` intents. Checked against the mainnet Verifier; the first real trade hasn't run yet ([intents.md](docs/features/intents.md)) |

## What has been demonstrated

Three kinds of evidence, kept apart so they aren't confused. Raw reports and every identifier are
in [docs/SPIKES.md](docs/SPIKES.md).

**1. Local sandbox (simulated chains).** The contracts run in a real NEAR sandbox with a mock MPC
signer. These are simulations, not transactions on Bitcoin, Base or Solana.

- 88 sandbox tests (28 for the vault, 15 for the market, 13 for the schedule, 16 for lending, 13 for
  the switch, 3 for a receiver that breaks the seal in its transfer callback and asks for the vault
  back) and 91 unit tests. Each signed
  transaction is checked independently: viem for Base, bitcoinjs-lib and noble for Bitcoin,
  `@solana/web3.js` for Solana.
- `pnpm demo:dry` runs the vault's lifecycle and the attacks against simulated ledgers that apply
  each signed transaction and refuse anything spent twice. It ends with "22/22 checks passed".

**2. Real transactions on an earlier test contract** (`v3a.bearer-1108-ffb3.testnet`, against NEAR's
real MPC signer). Each paid the vault's own address. So each proves the contract can sign and the
other chain accepts it, not a payout to a separate person.

| Chain | Signed through the contract | On its own chain |
|---|---|---|
| Bitcoin testnet4 | 1–4 inputs joined into one callback, 6.5–8.4 s (one run each) | **Confirmed** in block 159,948: [`ce01f9ff…58b6`](https://mempool.space/testnet4/tx/ce01f9fffdf0f362641a4f6882257295ae63de6146c5a3478704ef809bf958b6). alice transferred the sealed vault to bob first; bob broke the seal and withdrew in one NEAR transaction |
| Base Sepolia | 5 of 5, median 7.7 s (N = 5) | **Confirmed**: [`0xb347…20e3`](https://sepolia.basescan.org/tx/0xb347d755df6105ef2deb58158533f31fa5687586992308ee2fed0e4622ee20e3) |
| Solana devnet | 2 of 2, 7.7 s and 8.3 s (N = 2) | **Finalized** in slot 520,280,234: [`jQCk6nNL…grmt`](https://explorer.solana.com/tx/jQCk6nNLGvbAfkrxGizGhvqiUpnUZeA4b58tU3SEFdNA3La2g5PqTY6uod3zWMJk7yB9wfvZebVzFa73oEdgrmt?cluster=devnet) |

**3. The final contract, `bearer.testnet`.**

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

**Through a browser wallet.** On the live site, the owner's own testnet wallets did every flow:
- created two vaults;
- listed one and bought it from a second account (the seller was paid 2.01 NEAR: the price plus
  the listing deposit);
- handed it back;
- scheduled a handover, then cancelled it;
- opened the vault and withdrew Base Sepolia ETH to a separate address.

Details are in docs/SPIKES.md.

**A scheduled handover.** Vault No. 0007, scheduled by alice for bob and not cancellable, was
handed over on its date by a third account
([tx](https://testnet.nearblocks.io/txns/76eGYPzRDspJi3YXLXVGU1zDnj8wcNF14kSz8Vu2HUpt)). It arrived
sealed with 0 signatures. Earlier moves were refused: an early release, a cancel, and alice
breaking the seal. A vault scheduled for an unregistered name waited until that account existed.
The schedule contract (`bearer-schedule.testnet`) is reproducibly built and locked
([tx](https://testnet.nearblocks.io/txns/6wAyfjD218s7DvCwuzK7nEtAdLDQK5eZujY3caDJRekx)).

A signature, a self-transfer or one sale is not proof of every possible withdrawal, or of the full
flow in a browser wallet. What's left is listed under [What comes next](#what-comes-next).

## Check the claims yourself

Every on-chain claim above can be checked with one command. It only reads public endpoints (NEAR
testnet RPC and archival nodes, Blockstream's testnet4 API, Base Sepolia, Solana devnet), holds no
keys and sends nothing:

```bash
pnpm verify        # or: node scripts/verify.mjs  (Node 22+, nothing to install)
```

You should see 74 ✓ in under a minute, ending `74 claims in … s: 74 ✓, 0 ✗`. Among them:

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
with its source. The [Claims on chain](https://github.com/successaje/bearer/actions/workflows/claims.yml)
workflow runs it daily with `--strict`, so its badge is green only when every claim was checked.

## Try it

**Hosted, read-only** at [bearer-near.vercel.app](https://bearer-near.vercel.app), against
`bearer.testnet`:

1. Open [/proof](https://bearer-near.vercel.app/proof). It reads, from your browser:
   - that the contract has no access keys;
   - that its code hash matches the reproducible build;
   - the MPC signer's version and the deployed settings;
   - for all eight contracts and the TLA fleet vault names rent from: no keys, the code hash of the
     build in `contracts/res`, and the commit each one names.

   Then follow the evidence, with its limits next to it.
2. Open vault [No. 0001](https://bearer-near.vercel.app/v/1) (opened, with signatures for all three
   chains) and press **Check all** in its attack lab.
3. Open the [market](https://bearer-near.vercel.app/market). Connecting a testnet wallet lets you
   create, transfer, list and buy.
4. Open [vault No. 0009's holders' page](https://bearer-near.vercel.app/v/9/holders) and sign with any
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

## Four ways a vault changes hands

The contracts behind the first three are deployed on NEAR testnet, reproducibly built and locked. A
link needs no contract of its own. Each way keeps the vault sealed until it arrives.

| | How | Measured on testnet |
|---|---|---|
| **Hand over** | `nft_transfer` on `bearer.testnet`, or in person with a QR code (`/v/[id]/handover`) | 6 handovers of vault No. 0007: final in a median 4.6 s (4.0–5.8 s, timed from a laptop), 4.0 Tgas = 0.0004 NEAR each; sealed, 0 signatures after every one ([report](contracts/tests/spike/reports/testnet-handover-2026-11-09T18-05-40.934Z.json)) |
| **Sell** | `bearer-market.testnet` holds a listed vault in escrow; the buyer pays the exact price, gets the vault, then the seller is paid | Vault No. 0004 sold for 0.1 NEAR ([purchase](https://testnet.nearblocks.io/txns/GCuy9zAFHGeN8ZsjgvUyaF8Uzz4xvW4UvNessKMMYv6F)); it arrived sealed with 0 signatures |
| **Schedule** | `bearer-schedule.testnet` holds it until a date; on or after it, anyone can hand it over, only to the chosen recipient | Vault No. 0007 handed to bob on its date by a third account ([tx](https://testnet.nearblocks.io/txns/76eGYPzRDspJi3YXLXVGU1zDnj8wcNF14kSz8Vu2HUpt)) |
| **Send as a link** | `/claim#<key>`: the key's NEAR account holds the vault. A holder with a wallet sends it from the vault's page, in one approval that funds the link and moves the vault in, with an optional sealed note. Whoever opens the link holds it, with no wallet, and can pass it on as a new link, which empties the old one ([docs/features/bearer-links.md](docs/features/bearer-links.md)) | Vault No. 0010 passed through three links and on to an account, sealed with 0 signatures; each earlier link then read empty. Link 2, with no wallet, broke vault No. 0012's seal and withdrew 9,718 sats in one NEAR transaction signed by its own key ([NEAR](https://testnet.nearblocks.io/txns/HDeV3xPnpxn24NbcA3ja45hZyqty8wVbrPBmo3DZrZA), [Bitcoin](https://blockstream.info/testnet4/tx/4c3191e9c2c9177654dab2a7b43459ed5800040e41fa0279eae0e81f6a3d3519), block 160,397). Sent from a wallet: a test vault, No. 0057, went into a fresh link with a sealed note, and the link handed it back, sealed with 0 signatures ([report](apps/web/scripts/reports/send-link-57-2026-12-05.json)) |

What people could use them for:

- **Gifts.** Put coins in a sealed vault and hand it to someone, who opens it when they want.
- **Receivables.** Anyone can pay into a vault's addresses at any time, and whatever arrives
  belongs to whoever holds it when it's opened. Selling a sealed vault sells what is in it and every
  payment still to come; `a_deposit_during_a_pending_sale_belongs_to_the_buyer` shows a payment made
  mid-sale ending up the buyer's. Collecting means breaking the seal, after which the vault can't be
  sold: a receivable here is sold whole, not skimmed. A payment link (`/v/[id]/pay?chain=btc&amount=…`)
  asks for an amount on any of the three chains; it names the vault, never an address, so it keeps
  paying whoever holds the vault after a sale.
- **Gifts for a day.** Schedule a vault for a birthday or a graduation. Until then it stays sealed
  and nobody can withdraw, the giver included. The giver chooses whether they can cancel
  ([docs/features/schedule.md](docs/features/schedule.md)).
- **Prizes.** Fund a vault and hand it to the winner, who can check it's untouched first.
- **Gifts by message.** Send a vault as a link in a chat or an email. Whoever opens it holds it,
  like cash, and passing it on leaves the old link empty.
- **OTC hand-offs.** Sell a position without moving it: the market settles in one transaction
  ([docs/features/market.md](docs/features/market.md)).
- **Loans against Bitcoin, without wrapping it.** Pledge a sealed vault and get NEAR now; repay to
  get it back, or the lender takes it after the due date. While it's pledged nobody can withdraw,
  the borrower included ([docs/features/lend.md](docs/features/lend.md)). It runs on
  `bearer-lend.testnet`, reproducibly built and locked like the market: one loan repaid, one
  foreclosed and one taken back on testnet, each balance change exact (docs/SPIKES.md).
- **If I go quiet.** Keep saving into a vault and check in now and then. Stop for a whole interval
  (a year, say) and anyone can hand it to the person you named, sealed, and only to them; until then
  you can change who, or take it back ([docs/features/switch.md](docs/features/switch.md)). It runs
  on `bearer-switch.testnet`, reproducibly built and locked: one vault handed on by a stranger after
  its owner went quiet, one kept while its beneficiary didn't exist (docs/SPIKES.md).
- **Allowances, salaries, subscriptions.** Set a vault to pay someone a fixed amount every period
  from its own coins; they collect each payment, and nobody can send more, sooner or anywhere else.
  The first payment opens the vault, so a paying vault stays with the standing-payments contract
  and can't change hands ([docs/features/standing.md](docs/features/standing.md)). It runs on
  `bearer-standing.testnet`, reproducibly built and locked: two payments on Base Sepolia
  (docs/SPIKES.md).
- **A vault you can pay by name.** Rent a vault a NEAR account of its own,
  `vault-0038.bearer-tla.testnet`, and anyone can send it NEAR from any wallet. The NEAR stays in
  while the vault is sealed and goes with it to the next holder, who takes it out once they open the
  vault ([docs/features/names.md](docs/features/names.md)). The names come from House of Stake's TLA
  contracts, so they need renewing (anyone can, up to 2126) and run House of Stake's shared wallet
  code as well as Bearer's.
- **A vault that pays its holder.** Stream NEAR to a vault for a year: whoever holds it collects
  what has accrued, whenever they like, without breaking the seal. Give the vault away and the
  payments go with it; the old holder can't claim another second's worth
  ([docs/features/earn.md](docs/features/earn.md)).
- **Collectibles.** A named, finished vault with a printable certificate, holding native assets,
  that can be handed on again while sealed.

These show what the model can do. Like the rest, the market, the schedule, lending, the switch,
standing payments and vault names are testnet prototypes.

## Use cases

What works today, on testnet, and the feature behind each. [docs/USE_CASES.md](docs/USE_CASES.md)
goes further.

| Who | What they do | How Bearer does it |
|---|---|---|
| Someone giving crypto | Sends Bitcoin, ETH or SOL as a link to a friend with no wallet, with a note only the friend can read | [Bearer links](docs/features/bearer-links.md) and [sealed notes](docs/features/sealed-note.md) |
| A parent | Starts a college fund at birth and hands it over on the 18th birthday, with the date in their calendar | [Scheduled hand-overs](docs/features/schedule.md), calendar reminders |
| A family | Keeps saving; if the owner stops checking in, the vault goes to the person they named | [The switch](docs/features/switch.md), check-in reminders |
| A buyer and a seller | Trade a bundle of coins in one step: the buyer gets the vault before the seller is paid, after an attested "Is it safe to accept?" | [The market](docs/features/market.md), the acceptance check |
| A holder who needs cash | Borrows NEAR against a sealed vault without selling it; a lender sees an attested risk note | [Lending](docs/features/lend.md), [risk note](docs/features/risk-note.md) |
| A parent or an employer | Pays an allowance or a salary from a vault's own coins, a fixed amount every period | [Standing payments](docs/features/standing.md) |
| Anyone with a vault | Lets it earn: NEAR streamed to it is paid to whoever holds it, like a bond's coupons | [Earnings](docs/features/earn.md) |
| A tournament or a hackathon | Hands a winner a prize in one step, in person by QR, or as a link | [Hand-over mode](docs/features/handover.md), links |
| A holder | Proves they hold a vault without moving it, to open a holders-only page | [Holders only](docs/features/holders.md) (a signed NEP-413 message) |

## Future use cases

Planned, not built. Each needs something Bearer doesn't have yet, named here.

| Use case | What it needs |
|---|---|
| Fund a vault from any token on any chain: pay in USDC on one chain, and it lands as Bitcoin in the vault | NEAR Intents' 1Click, which runs on mainnet: a mainnet pilot first |
| Gifting apps, red envelopes and gift cards that hand out real coins | The SDK as a stable API, and a partner |
| Prize and bounty platforms paying winners in vaults | Batch creation through the SDK |
| OTC desks settling a basket of coins in one transfer, paid in USDC from any chain | The sale through NEAR Intents is built ([intents.md](docs/features/intents.md)); it needs its first mainnet trade, then an audit |
| Payroll and grants paid from a vault | Standing payments on mainnet |
| Several heirs | One vault per heir, each with its own switch (one vault can't be split while sealed) |
| Savings goals, with progress as deposits arrive | The goal kept in the holder's own NEAR account |
| Sealed notes between accounts, not only links | A way to share a key between two accounts |

## The web app

| Page | What it's for |
|---|---|
| `/v/[id]` | A vault's public page: seal, observed balances, custody, signatures, the attack lab, and "Is it safe to accept?": an attested NEAR AI check of the vault's live facts, with "Ask privately" for questions encrypted end to end to an enclave the browser attests itself ([private-ask.md](docs/features/private-ask.md)). Its holder can send it as a link from here, with a sealed note. A switch or a schedule offers a calendar reminder |
| `/market` | Sealed vaults for sale, held in escrow by the market contract, sorted by newest, price or what's inside; list from a vault's page, buy at exactly the listed price, with the acceptance check in the buy sheet |
| `/lend` | Loan requests backed by sealed vaults, and loans running; borrow from a vault's page, lend from the request's page |
| `/account` | Your account: what you have for sale, what sold and what you were paid, payouts to claim, and everything that happened to your vaults. The bell in the header shows what others did: a sale, a vault handed or scheduled to you |
| `/create` | Make a vault: pick what it's for (a gift, a prize, savings…); its emoji becomes the card's portrait, and the card is drawn from the vault's own keys ([docs/features/card-art.md](docs/features/card-art.md)) |
| `/claim` | Open a Bearer link: read its sealed note, check the vault, pass it on as a new link (with a note of your own), send it to a NEAR account, or break the seal and withdraw, with no wallet |
| `/v/[id]/handover` | Hand a vault over in person: a QR code for the recipient, and the card flips when the transfer lands |
| `/v/[id]/certificate` | A printable bearer certificate, one A4 page, with a QR code to the live seal |
| `/proof` | Live checks against NEAR testnet, every locked contract's keys and build, every measured number, and the threat table |
| `/derive` | Recompute a vault's three addresses in the browser from the MPC root keys |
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
  us, can change or upgrade them. [/proof](https://bearer-near.vercel.app/proof) checks each one live.
- **Reproducible builds.** Each locked contract's code hash matches a build anyone can repeat from
  this repository, and [CI rebuilds them](https://github.com/successaje/bearer/actions/workflows/locked-contracts.yml)
  on every push.
- **Claims you can re-run.** `pnpm verify` checks 74 claims against the chains, such as "every sealed
  vault has 0 signatures" ([details](#check-the-claims-yourself)). CI
  [runs them too](https://github.com/successaje/bearer/actions/workflows/claims.yml).
- **Attacks tried for real.** The [attack lab](https://bearer-near.vercel.app/v/1#attack-lab) sends
  five real attacks to testnet, and each is refused with its expected error. The
  [threat model](docs/THREAT_MODEL.md) lists every threat with the test that covers it.
- **Keys stay with you.** Bearer never holds a key that can move your coins: the vault's addresses
  answer only to NEAR's MPC network, on the contract's rules. A Bearer link's key lives after the
  `#`, which browsers never send to a server. CI scans every commit for leaked secrets.

### What it doesn't protect against

- **Testnet prototype, not audited.**
- **Trust.** It relies on NEAR, its MPC signing network, the deployed contracts and each external
  chain's normal operation. Bearer's, the market's, the schedule's, the lending and the switch
  contracts are open source, reproducibly built and locked: none has a key, so nobody can change
  them. The standing-payments and vault-names contracts are the sixth and seventh, built and
  locked the same way. A vault's name also depends on House of Stake's TLA
  contracts: it has to be renewed, and it runs their shared wallet code, which they can change
  ([docs/features/names.md](docs/features/names.md)). The earnings contract is
  the eighth, built and locked the same way ([docs/features/earn.md](docs/features/earn.md)).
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

- **An independent security audit comes before any public mainnet launch.** We'd fund it with a NEAR
  ecosystem grant.
- **One small proof on mainnet first.** The tooling to move a little real ETH through one vault is
  built ([docs/features/mainnet.md](docs/features/mainnet.md)) and hasn't been run yet. It's a proof
  that the same locked code works with real coins, not a launch.
- **New versions, not upgrades.** Locked contracts can't be patched, so any fix or improvement ships
  as a new contract beside the old one, and each vault stays on the contract it was made on.

## What comes next

The full plan, with what's shipped, what's next and what we've decided not to do, is in
[docs/ROADMAP.md](docs/ROADMAP.md). In short:

- **Next:** the first sale of a vault through NEAR Intents on mainnet (built and checked against the
  Verifier; [docs/features/intents.md](docs/features/intents.md)); sealed notes between accounts;
  email alerts; a simpler navigation built around the vault; savings goals.
- **Later:** an independent audit, then mainnet, with funding from any token through NEAR Intents;
  then Bearer as a protocol other apps build on, through a stable SDK and versioned contracts.

## Sustainability

- **Revenue.** The market contract on testnet takes no fee. The mainnet market would take 0.5% of
  each sale; it would be a new contract, since the testnet one is locked and can't change.
- **Integration.** `packages/sdk` is the surface for wallets and OTC desks: read a vault, check its
  seal and signatures, then create, transfer, list, buy or schedule, with its testnet client.
- **Mainnet.** An independent audit is the gate to mainnet. We'd fund it with a NEAR ecosystem
  grant.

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
contracts/tests     sandbox tests (near-sandbox) and testnet scripts
packages/sdk        shared types and the client interface
docs                architecture, threat model, decisions, spikes, and one page per web feature
```

## Built with

Libraries: near-sdk, near-contract-standards, k256 and ed25519-dalek (mock signer), Next.js, React,
TanStack Query, Radix, near-connect (@hot-labs), qrcode.react, viem, bitcoinjs-lib, @noble and
@scure, @solana/web3.js. AI tools: Claude Code (Anthropic) is used throughout for code, tests and
documentation. Bearer shares no code with **Bakeoff**, another project by the same team lead.

## License

[MIT](LICENSE), © 2026 Success Aje.
