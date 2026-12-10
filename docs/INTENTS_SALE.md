# Selling a vault through NEAR Intents, from the site

**Status:** designed 9 Dec 2026; steps 1 to 4 built by 10 Dec: Sell and Buy are on `/mainnet`,
capped at 10 USDC per offer until the independent audit. Step 5, the first real trade through the
site, is next. · **For:** the team building it, and anyone checking what the site does and doesn't
do with a seller's or a buyer's money.

The first sale of a sealed vault through NEAR Intents ran on mainnet on 6 December, from a script
([intents.md](features/intents.md#whats-proven)). This page designs the same sale as two buttons on
the site: **Sell for USDC** for a holder, **Buy** for anyone else, with no Bearer server holding
anything and no Bearer key signing anything.

## What already exists

- **The sale, in the SDK** (`@bearervault/sdk/intents`): the two `token_diff` intents and the
  Verifier's fee (`vaultSaleIntents`, `buyerDebit`), NEP-413 signing (`intentMessage`,
  `signedNep413`), and the calls to deposit, register a key, settle and withdraw
  (`depositVaultCall`, `depositFtCall`, `addPublicKeyCall`, `executeIntentsCall`,
  `withdrawVaultCall`).
- **Proof:** nine sandbox tests against `intents.near`'s own wasm, a read-only check against the
  real Verifier, and the real trade on mainnet (vault No. 2, 0.10 USDC, every step's transaction in
  [intents.md](features/intents.md#whats-proven)).
- **Mainnet in the SDK** (0.4.0): `checkSeal(id, { network: "mainnet" })` and a client for
  `bearervault.near`.
- **Wallets:** the site's wallet library (near-connect 0.11.4) can require, when a person picks a
  wallet, that it signs NEP-413 messages and sends several transactions in one approval
  (`features: { signMessage, signAndSendTransactions }`). Not `mainnet` as well: building step 4
  found that most wallets' manifests (HOT, Intear, MyNearWallet) never declare it, since mainnet is
  their default, and requiring it hides them. The holders page already signs NEP-413 messages
  through it.
- **The Verifier's views** answer everything the site needs to check, read on 9 Dec: `fee` (1 pip),
  `mt_balance_of`, `public_keys_of`, `is_nonce_used`, `simulate_intents`.

## Decisions

Each has a recommendation, and what would change the answer.

### D1. Where mainnet lives on the site

**Recommended: a separate area, `/mainnet`, with only what a sale needs:** a mainnet vault's page,
the seller's vaults, open offers, Sell and Buy. It has its own wallet connection set to mainnet and
its own client (`network: "mainnet"`), and every page in it says "mainnet, real money" at the top.
Everything else on the site stays on testnet as it is.

The alternative is a second deployment (`mainnet.bearervault.xyz`) built with a mainnet setting. It
separates the two more cleanly, but doubles every deploy, and the site's config assumes testnet's
eight contracts in many places, while mainnet has only the core.

### D2. Where open offers live

A seller's signed offer has to be somewhere a buyer can find it.

**Recommended: NEAR's SocialDB, under the seller's own account**
(`<seller>/bearer/offers/<vault>`), written by the seller's wallet, as sealed notes already are on
testnet. There's no Bearer server to trust, take down or lose. The seller pays a small storage
deposit.

**Finding offers** doesn't search SocialDB: a wildcard read across every account runs out of gas on
mainnet (found 9 Dec, with SDK 0.5.0's first live check). Instead the site asks `bearervault.near`
which vaults `intents.near` holds, reads each one's depositor from its custody log, and fetches
exactly those SocialDB keys (`listedVaults`, `readOffers`). One limit follows: a vault bought inside
Intents and listed again without leaving it still shows its first depositor, so the new owner's
offer isn't found. The site takes a bought vault out to the buyer by default.

The alternative is a store on Bearer's server. It's simpler to query, but it's an operator in the
path, and the site would have to be trusted to list offers honestly.

Either way, **the store is not trusted.** Every offer is checked in the buyer's browser before
anything is signed (below), so a fake or stale entry can't make a buyer pay for nothing: at worst it
fails the check and isn't shown as buyable.

### D3. Who settles

**Recommended: the buyer's wallet.** The buyer signs their half, the site asks the Verifier to
simulate both halves, and the buyer's wallet sends `execute_intents` with both. The buyer pays the
gas. No relayer, no Bearer account.

Anyone can submit a pair of signed intents, so a third party who sees a seller's offer could pair it
with their own half and buy first. That's an open offer working as offered: the seller is paid the
price they signed.

### D4. How a seller cancels

The Verifier has no call to retire a nonce. Taking the vault out of Intents makes an offer
unfillable, but only while the vault stays out: if the seller later deposits the same vault again
before the old offer's deadline, anyone holding a copy of the signed offer could settle it at the
old price.

**Recommended:**
1. **Offers expire:** at most 7 days, chosen by the seller.
2. **Cancel burns the nonce:** the seller signs a second message with the offer's own nonce and no
   intents, and their wallet executes it. The Verifier marks the nonce used, so the offer can never
   settle. **Proven in the sandbox on 9 Dec**, against the Verifier's own wasm
   (`contracts/tests/intents.test.ts`, "cancelling an open offer"): the Verifier accepts a signed
   message with no intents and marks its nonce used; the cancelled offer is then refused, even
   after the vault is withdrawn and deposited again. A control test shows the danger is real: an
   offer that isn't cancelled settles after that same round trip.
3. **Then the vault comes back** to the seller (`nft_withdraw`), and the SocialDB entry is deleted.

Removing the signing key from the Verifier also voids an offer, but voids every offer signed with
that key, and re-adding the key brings them all back. It's the fallback if burning a nonce doesn't
work.

### D5. What it costs

- **No Bearer fee.** Fees never go in the token contract, and none is taken here.
- **The Verifier's fee,** 1 pip (0.0001%) today, paid by the buyer on the USDC, as the SDK
  computes it (`buyerDebit`). Vaults are exempt.
- **NEAR gas** for each side's calls, and the seller's SocialDB storage deposit.
- **USDC storage:** an account withdrawing USDC must be registered with the USDC contract; the site
  adds `storage_deposit` to the withdrawal when it isn't.

### D6. Limits until the independent audit

Bearer's contracts haven't had an independent audit ([scope](AUDIT_SCOPE.md)), so the first version
should limit what it lets people risk:

- **A price cap per offer,** so the site won't list or buy above it: 10 USDC, the owner's call on
  10 Dec, launching before the audit (`apps/web/src/lib/mainnet/sale.ts`). An offer above it shows
  as not buyable here, with the reason.
- **Base ETH and SOL only.** The locked build can't take mainnet Bitcoin, so a mainnet vault's
  Bitcoin address is never shown in this area.
- **A plain notice** on every page: unaudited, small amounts.

## The flows

### Selling

| Step | What the seller sees | What happens | Signed by |
|---|---|---|---|
| 1 | Connect a wallet | The wallet must sign messages and send several transactions in one approval; a testnet account, or one mainnet doesn't know, is refused | |
| 2 | Pick a vault | Their sealed vaults on `bearervault.near` (`vaultsHeldBy`) | |
| 3 | Register with NEAR Intents, once | `add_public_key` with the key the wallet signs messages with, skipped if `public_keys_of` has it | Seller's wallet |
| 4 | Put it up for sale | `nft_transfer_call` to `intents.near`: the vault is in the seller's Intents balance, still sealed | Seller's wallet |
| 5 | Set a price and how long | The seller's `token_diff` (vault −1, USDC +price), deadline, a fresh nonce, signed as NEP-413 for `intents.near` | Seller's wallet (message) |
| 6 | Publish | The signed offer written to SocialDB under the seller's account | Seller's wallet |

As built (step 4 below), the seller signs the offer first (step 5), then approves steps 3, 4 and 6
together in one batch; the batch leaves out any step already done.

### Buying

| Step | What the buyer sees | What happens | Signed by |
|---|---|---|---|
| 1 | Open offers | Read from SocialDB, then each checked (below); only offers that pass are buyable | |
| 2 | An offer | The vault's seal, its contents on Base and Solana, the price and the fee, live | |
| 3 | Connect a wallet, register once | As for the seller | Buyer's wallet |
| 4 | Fund | `ft_transfer_call` of the price plus the fee into the buyer's Intents balance, skipped if it's already there | Buyer's wallet |
| 5 | Buy | The buyer's `token_diff` (vault +1, USDC −price−fee) signed; both halves simulated; then `execute_intents` with both | Buyer's wallet (message, then transaction) |
| 6 | Take it | `nft_withdraw` to the buyer's account, through Bearer's transfer gate, still sealed; or leave it in Intents to sell again | Buyer's wallet |

Afterwards the seller withdraws the USDC (`ft_withdraw`), or leaves it in Intents.

## What the buyer's browser checks before the buyer signs

Every one, every time, from public data. An offer that fails any check isn't shown as buyable.

1. **The offer is real:** signed by the account named in it, with a key `public_keys_of` lists for
   that account, its nonce unused (`is_nonce_used`) and its deadline ahead.
2. **The seller has the vault:** `mt_balance_of(seller, "nep171:bearervault.near:<id>")` is 1.
3. **The vault is clean:** `checkSeal(id, { network: "mainnet" })`: sealed, 0 signatures,
   `bearervault.near` locked. It reads "held by NEAR Intents' Verifier", as it should while listed.
4. **The price is the one shown:** the offer's USDC amount equals the price on the page, and the
   buyer's half is built from it with the fee from the Verifier's own `fee` view.
5. **It will settle:** `simulate_intents` with both halves succeeds, just before `execute_intents`,
   read against the newest state rather than a final block, which can trail a cancel or a sale
   that landed a moment ago. The Verifier answers some refusals without failing, with
   `invariant_violated`, and those count as refusals too.

## What the site never does

- Hold a key, a vault, a coin or a signed half of anyone's trade on a Bearer server.
- Sign anything. Every signature comes from the seller's or the buyer's own wallet, which shows the
  message it signs.
- Take a fee.
- Show a mainnet vault's Bitcoin address.

So a compromised Bearer site could hide offers or show false ones, but it couldn't make an honest
buyer's wallet pay for a vault the seller doesn't have, at a price the buyer didn't see. The buyer's
wallet would still show what it signs, and the Verifier settles both halves or neither.

## Threats, and the answers

| Threat | Answer |
|---|---|
| A fake offer: a vault the seller doesn't hold, or a forged signature | Checks 1 and 2, then the simulation; the Verifier refuses anyway |
| A stale offer revived: the seller withdrew the vault, then deposited it again | Cancel burns the nonce (D4); offers expire within 7 days |
| The vault opened or moved while listed | Impossible: `intents.near` holds it, can't open it, and moves it only through Bearer's transfer gate |
| Someone else settles the seller's offer first | An open offer working as offered: the seller is paid their price; the slower buyer's half fails and nothing moves |
| A different price on the page than in the offer | Check 4; and the buyer's wallet shows the amounts it signs |
| A copied buyer's half replayed | Its nonce is used once; its deadline is minutes, not days |
| An offer in SocialDB under someone else's name | It must be signed by the account that holds the vault in Intents, or check 1 fails |
| A phishing copy of the site | The wallet shows the recipient (`intents.near`) and the exact diff; a site can't sign for the user |

## Building it

In order, each step checked before the next:

1. **Prove the cancel (D4).** Done on 9 Dec: four sandbox tests against the Verifier's wasm.
2. **SDK 0.5.0.** Done on 9 Dec: `@bearervault/sdk/offers`, with the offer's format, `checkOffer`
   (the five checks), the buyer's half and `simulateSale`, the cancel, SocialDB publishing and
   discovery, `ftWithdrawCall` and the USDC storage check. 17 unit tests; 4 sandbox tests against
   the Verifier's wasm (check, simulate, settle and withdraw; cancel; discovery; a tampered price);
   and a read-only run against mainnet's `intents.near` and SocialDB.
3. **The `/mainnet` area, read-only.** Built on 9 Dec, on `next`: `/mainnet` reads the contract's
   keys and code hash, every vault with its seal, and the open offers (each checked as a buyer
   would); `/mainnet/v/<id>` shows a vault's seal, what it holds on Base and Solana, and who has held
   it. Testing it in a browser found that Solana's own public endpoint refuses browsers, so the SDK
   reads Solana mainnet through PublicNode.
4. **Sell and Buy,** behind the price cap. Built on 10 Dec, on `next`:
   - **The SDK** plans each button's batch from the chain as it is, leaving out any step already
     done: `listingTransactions`, `cancelTransactions`, `takeBackTransactions`, `purchaseFunding`
     and `purchaseTransactions`, `cashOutTransactions` (9 unit tests).
   - **The sandbox:** six tests send each batch as a wallet would, against Bearer's locked wasm, the
     Verifier's and `social.near`'s own (`fixtures/social_db.wasm`). Running them found that a
     seller's first SocialDB write needs SocialDB's 0.02 NEAR minimum, which the batch now reads.
   - **Read-only on mainnet** (`pnpm spike:buttons`): every batch planned for vault No. 2 from
     mainnet's real state with throwaway keys; the real Verifier refused to simulate them.
   - **The site:** a mainnet wallet of its own in the `/mainnet` header (its own near-connect
     instance and remembered choice, so it never signs anyone in on testnet), and on each vault page
     the one flow that fits: Sell (a price up to 10 USDC and 1, 3 or 7 days), Cancel, Take it back,
     or Buy; the owner's USDC in NEAR Intents and Cash out on `/mainnet`. Each step shows, in plain
     words, the transactions the wallet will ask for before it asks. Before the purchase the page
     checks the offer again and simulates the sale; settling and taking the vault out are one
     transaction, so neither happens without the other. Checked in a browser up to the wallet's
     prompt; nothing was signed.
5. **One real trade through the site,** run by the owner with small amounts, every transaction
   recorded in [intents.md](features/intents.md) as the first one was.
6. **Later:** paying with any token through NEAR Intents' 1Click, and selling for tokens other than
   USDC.

## For the owner to decide

1. Where mainnet lives (D1): a `/mainnet` area, or a second deployment.
2. Where offers live (D2): SocialDB, or a Bearer server store.
3. ~~The price cap until the audit (D6), and whether to launch Sell and Buy before the audit at
   all.~~ Decided 10 Dec: launch now, 10 USDC per offer.
4. The longest an offer may stay open (D4): 7 days is proposed.

## Not in this design

- Mainnet Bitcoin, which waits for the next build ([NEXT_BUILD.md](NEXT_BUILD.md)).
- A fee, an order book with bids, partial sales or auctions.
- Selling from a Bearer link with no wallet. The SDK allows it (an implicit account signs with its
  own key), but the site's link page stays on testnet.
