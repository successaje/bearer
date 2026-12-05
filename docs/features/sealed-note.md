# Sealed notes

**Where:** a vault's page, in "Send as a link", and `/claim`, when passing a vault on as a new link
("A sealed note, for whoever opens it"); shown on `/claim` to whoever opens that link · **Code:** `apps/web/src/lib/vault/sealed-note.ts` ·
**Status:** built

**For:** anyone sending a vault as a gift, and anyone checking what Bearer keeps private.

## What it is

When you send a vault as a link, from your wallet or by passing on a link you hold, you can add a
short note: "Happy 18th, Zara. This was always
yours." Whoever opens the link sees it above the vault. Nobody else can read it: not Bearer, not
NEAR's indexers, not anyone reading the chain.

## How it stays private

1. **Encrypted in your browser.** AES-256-GCM, with a key derived (HKDF-SHA256) from the new link's
   own secret and the vault's number. The words never leave the browser that wrote them.
2. **Kept by the link itself.** The ciphertext is written to NEAR's SocialDB
   (`v1.social08.testnet`) by the link's own account, at `<link account>/bearer/notes/<vault>`.
   No server of ours, no database to leak or take down.
3. **Opened by the holder.** `/claim` reads it from SocialDB and decrypts it with the link's key,
   in the browser. A different key, or the same key on another vault, can't open it.

## Costs and limits

- Up to 500 characters. SocialDB needs 0.02 NEAR of storage for a new account; the note's write
  attaches 0.025 NEAR from the new link's own balance, and the link keeps enough to move the vault
  on again. If it can't, the vault still moves and the page says the note wasn't saved.
- **The key is the link.** Anyone holding the link can read the note, as they can take the vault.
- The note stays with the link it was written for. Passing the vault on to another link starts
  fresh; the next note is the next sender's.
- Today, notes go with links. Account-to-account hand-overs have no shared secret to encrypt with
  yet.

## Proven on testnet

`pnpm --filter web check:note` makes a fresh link key, funds its account from a test account,
encrypts a note, writes it to SocialDB from the link's own account, reads it back from the chain,
and checks that the link's key opens it, another key can't, and the stored value is ciphertext.
First run:
[funding](https://testnet.nearblocks.io/txns/Fa26dBSaBZNUtkQnstab3p59W5YUgTb65Md6KzoegLGJ),
[the note written](https://testnet.nearblocks.io/txns/3VyeqwAjMuDTM3PoLub1Bxrpe4wuUzPtMJWVxL2y8V8S).
