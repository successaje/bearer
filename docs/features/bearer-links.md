# Bearer links

A sealed vault sent as a link: `https://bearervault.xyz/claim#<key>`. Whoever opens it holds
the vault, and whatever is at its Bitcoin, Base and Solana addresses. No wallet, no account, no
install. It's the shortest way to hand someone a vault, and it shows Bearer's point in one move:
passing the vault on leaves nothing behind for an old copy of the link.

## How it works

- **The key is the link.** The part after `#` is a 32-byte ed25519 seed (base58). Its NEAR
  implicit account (the public key in hex, 64 characters) owns the vault on `bearer.testnet` and
  holds a little NEAR for fees.
- **It never reaches Bearer's servers.** Browsers don't send the part after `#` in requests or in
  the `Referer` header. `/claim` reads it, removes it from the address bar, and keeps it in the
  tab's `sessionStorage`. It still lives on outside the tab (internal audit G4): the browser's
  history keeps the whole link and syncs it if history sync is on, a reopened or duplicated tab
  restores its `sessionStorage`, and an email security gateway that rewrites links can log it. The
  page says so, and suggests moving the vault to a new link.
- **The tab signs with it.** `apps/web/src/lib/vault/bearer-link.ts` builds, signs and sends NEAR
  transactions in the browser (Borsh, ed25519, `send_tx`). While a link is open, the app's wallet
  bridge uses it instead of near-connect. So every vault page works for the link holder: transfer,
  break the seal, withdraw. Connecting a real wallet, or "Forget this link", ends it.
- **No contract changed.** The locked contract sees an ordinary account owning an NFT. Nothing in
  Bearer's rules is new: the vault is sealed or it isn't.

## Sending a vault as a link from a wallet

On a sealed vault's page, its holder, signed in with a wallet, presses **Send as a link**
(`components/vault/send-link-sheet.tsx`, `lib/vault/send-link.ts`):

1. **The link is made in the browser.** A fresh key, stored in this browser (localStorage, one per
   vault) before anything moves. The sheet shows the link and its QR code, and asks the holder to
   copy it first.
2. **An optional sealed note**, for whoever opens it ([sealed-note.md](sealed-note.md)).
3. **One approval in the wallet, two transactions:** 0.2 NEAR to the link's account for its holder's
   fees (0.235 with a note), then `nft_transfer` of the vault to that account. The NEAR goes first, so
   the link never holds the vault without fees. No coins move on Bitcoin, Base or Solana.
4. **The note is sealed** by the link's own account, from that NEAR.
5. **Done.** The sheet shows the link again, with a QR code and the system share sheet, to send in
   any message. The browser forgets the key when the sender presses Done.

Nothing about it is new to the locked contract: it's an ordinary transfer to an account.

**Interruptions.** Every step checks what already happened: who holds the vault, whether the link is
funded, whether its note is on chain. A wallet that redirects, a reload or an error leaves the link
in this browser, and the vault's page says so ("You started sending this vault as a link in this
browser"), with the sheet to finish it. Cancel before the vault moves sends any NEAR that reached
the link back to the wallet, minus its fee, and forgets the key.

**Who sees it.** The button appears for a wallet holding a sealed vault. A holder who opened a link
in the tab passes it on from `/claim` instead, which also sweeps the old link.

**Checked on testnet.** `pnpm --filter web check:send-link` runs the page's own code
(`moveVaultIntoLink`, `writeLinkNote`), with a test account's key signing in place of the wallet.
bob's test vault No. 0057 ("🧪 Send-as-a-link test", made for this check and used for nothing else)
went into a fresh link: NEAR first
([tx](https://testnet.nearblocks.io/txns/65xQmd7GTHQJ2pTYd7efeoWWu5ACf1EXEGQZoCh7sxN5)), then the
vault ([tx](https://testnet.nearblocks.io/txns/CFTWy3SSeefyYWiKH4RhWdFKhhcjrvntd9UdJXqAXzh4)), then
the note, written by the link's own account
([tx](https://testnet.nearblocks.io/txns/AtqPyWvzA1PPV79QrLxpqBpsZaeodfagADSUuUzT5CKS)). The link
held the vault, sealed with no signature ever requested, with 0.2077 NEAR spendable for its holder;
the note on chain was ciphertext that the link's key opened and another key couldn't. Running the
send and the note again changed nothing. The link then handed the vault back to bob, still sealed
([tx](https://testnet.nearblocks.io/txns/2XSsjdwZwZwnMCV2pWbcfukpFnY1ue269QLN1cHoBhwv)), and its
NEAR went back too. 15 of 15 checks; the report, with transaction hashes and no key, is
`apps/web/scripts/reports/send-link-57-2026-12-05.json`. In the browser, the sheet, the unfinished-send
notice and Cancel were checked against testnet; the wallet's approval itself needs a signed-in
wallet and wasn't run from the page.

## What the holder can do (`/claim`)

| | What happens | Afterwards |
|---|---|---|
| **Pass it on as a new link** | The page makes a new key, funds its account from this one, moves the vault to it, and sweeps what's left. It shows the new link and a QR code. | The old link is empty. Anyone holding a copy of it gets nothing. |
| **Send it to a NEAR account** | The site's transfer sheet, signed by the link: the seal check, then `nft_transfer`. | The vault is in that account. The link is empty. |
| **Break the seal and withdraw** | The vault's own page, as its owner: break the seal, then withdraw to any address. | The vault is opened and can't change hands again. |

A link whose vault has moved on says so: "This link is empty."

## Interruptions

A link's key is the only way to its vault, so no step may leave a key only in memory.

- **Passing it on.** The page makes the new key and stores it in this browser (localStorage, keyed
  by the old link) before anything moves. It shows the new link, with a QR code, and asks the
  holder to save it; only then does "Move the vault into it" work. Every step checks what already
  happened: funding the new link, moving the vault, sweeping the rest. So reopening the old link
  after a reload, a closed tab or a crash shows the same new link and finishes the job, or cancels
  and brings back any NEAR already sent. The stored key is deleted when the holder presses Done.
- **Making links.** `pnpm spike:links mint` writes each key to its owner-only file before any
  transaction and marks the link unfinished. Each step checks what already happened (the vault
  exists, the account is funded, the vault is handed over, the Bitcoin is paid), so the next run
  finishes a halfway link without paying twice. A stop after the vault exists but before it's
  saved leaves a spare vault with the parent, not a lost one.

Tested on testnet on 2026-11-10: a pass-on reloaded mid-move, after the new link was funded and
before the vault moved, came back with the same new link and finished (vault No. 0019, custody
parent → link → new link, sealed). A mint stopped after creating its vault
(`LINKS_CRASH_AFTER=vault`) was finished by a plain rerun. Found by a reviewer reading the code
before the links were shared.

## Fees

NEAR takes a call's prepaid gas up front, at about ten times the base gas price, and refunds the
unused part a block later. On testnet on 2026-11-10 a 30 Tgas `nft_transfer` needed 0.031 NEAR
available (measured: `NotEnoughBalance … cost 30919635923605000000001`). Breaking the seal and
withdrawing Bitcoin is about 105 Tgas, so about 0.12 NEAR with the withdrawal deposit. Each link's
account gets 0.2 NEAR. A transfer to a link's account is also charged about 0.0076 NEAR up front,
as if it created that account (measured: `NotEnoughBalance … cost 38126145788121799999999` for a
0.0305 NEAR transfer). So "Pass it on" keeps 0.05 NEAR back to move the vault, then sweeps the rest
to the new link once the refunds land, leaving 0.01 NEAR behind.

## Making links

`contracts/tests/spike/bearer-links.ts` (`pnpm spike:links`), with the test parent's key:

```bash
pnpm spike:links treasury            # once: an opened vault to pay the links from; prints its Bitcoin address
pnpm spike:links mint <count> <sats> # each: a sealed vault, handed to a fresh key's account, paid from the treasury
pnpm spike:links status              # which links still hold their vault
```

A vault withdrawal pays one address, so one withdrawal from a funded vault fills the treasury, and
the script pays each link from it, spending the change before it confirms. The keys are written to
`~/.near-credentials/bearer-links/` (owner-only), never to the repository or the terminal.

## Limits

- **A link is cash.** Anyone who sees it first can take the vault: share each one once, with one
  person. The page says this and offers the two ways to move it out. (Threat model T18; T13 covers an old copy after it moved on.)
- **The site is trusted while the link is open,** as with any web wallet: the page holds the key in
  the tab. The code is in this repository; the deployed contracts are locked either way.
- **Testnet only.** The links hold testnet coins.
