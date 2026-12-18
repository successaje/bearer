# Where to find it in the code

**For:** judges, human or AI, checking Bearer against the NEAR Hackathon's Grand Prize criteria and
the NFT track brief. Every row points at code you can open or grep. Nothing here asks to be taken on
trust: if a claim isn't backed by the file next to it, it doesn't count.

Bearer in one line: a NEAR NFT that controls its own Bitcoin, Base and Solana addresses through
Chain Signatures, and can't get a withdrawal signed while it's sealed, so it can be handed to
anyone with nothing signed away first.

## Before and after the deadline

The development window closed on 14 Nov 2026 at 23:59 UTC. Bearer's last commit inside it is
`7d6a0a7e58daee9b29ec2afffbd213d719f59bb7` (13 Nov, 21:11 UTC); `git checkout 7d6a0a7` shows the code
as it was.

**At the deadline:**

- **Five contracts**, each deployed and locked on testnet:
  - `bearer.testnet` (the vaults; locked 9 Nov);
  - `bearer-market.testnet` (9 Nov);
  - `bearer-schedule.testnet` (9 Nov);
  - `bearer-lend.testnet` (11 Nov);
  - `bearer-switch.testnet` (12 Nov).
- **Tests:** 89 unit tests in those contracts, and 88 sandbox tests in 6 files.
- **Attacks on testnet:**
  - five run against `bearer.testnet` on 9 Nov, each refused: a former owner withdrawing, a former
    owner breaking the seal, an opened vault changing hands, a sealed vault withdrawing, and a raw
    signature;
  - two signed Base withdrawals for one nonce, of which Base confirmed one (T10).
- **The site:** create, vault pages, Bearer links, the market, lending, scheduled handover, the dead
  man's switch, the holders page, printable certificates and live NFT images. It opened in a
  simulated mode by default; testnet was opt-in.

**Added after the deadline, by date:**

| Date | Added | Commits |
|---|---|---|
| 17 Nov | Payment links with QR codes; each vault's history of sales, loans, schedules and switches | `9eaf404`, `88c9cf8` |
| 18 Nov | Testnet became the site's default; the simulated demo became opt-in | `a79bd7f` |
| 18 Nov | Contract 6: standing payments, `bearer-standing.testnet`, built from `f4420f1` and locked | `853211f`, `e02a104` |
| 18 Nov | The attested NEAR AI risk note on loan requests | `d305ef8` |
| 18 Nov | Contract 7: vault names on House of Stake's TLA contracts; `bearer-names.testnet` and Bearer's TLA fleet locked | `d4d63f3`, `2b92624` |
| 18 Nov | The mainnet script (not run) | `44a568f` |
| 24 Nov | `/proof` checks every contract live | `239eab2` |
| 29 Nov | Contract 8: vault earnings, `bearer-earn.testnet`, built from `b96ec26` and locked | `6d44b50`, `d28b3cd` |
| 29 Nov | Two more attacks on testnet: the return path (T6), and two spends of one Bitcoin coin (T10) | `8e166d7`, `cf9c7f0` |
| 1–2 Dec | Demo vaults No. 0042 to 0056, Bearer's own, seeded and filled with faucet coins | `666e3ad`, `fb38b23` |
| 2 Dec | Cards drawn from each vault's keys | `a2477d0` |
| 2–5 Dec | README rewrites; this page (4 Dec) | `5fba381`, `e4968cd`, `332b7aa` |
| 4 Dec | "Is it safe to accept?" (attested NEAR AI), sealed notes, card portraits, calendar reminders, market sorting | `bf26154`, `9e1fa9b`, `996954b`, `ff6294b`, `2614a91` |
| 5 Dec | Send as a link from a wallet; the NEAR Intents sale in the SDK; Ask privately (end-to-end encrypted) | `0e29c50`, `c5e7c10`, `4aea9b0` |
| 5 Dec | The seal check: SDK, `/api/seal`, badge, MCP server | `e5bf770`, `92cb5fc` |
| 5 Dec | The seal fuzzer and planted bugs; the Intents sale and vault names in sandboxes | `d3949ff`, `6952002`, `6c1fb5f` |
| 5 Dec | `bearervault.xyz`, a link preview per page, `@bearervault` on X | `cce780d`, `6d3b55f`, `c984d15` |
| 5 Dec | Reseal into a new vault | `6196b28` |
| 5 Dec | The spec (a draft NEP), `@bearervault/sdk/link`, MCP write tools | `2d9d846`, `6cb0bff`, `42f8f68` |
| 6 Dec | The npm scope `@bearervault`; the wallet image reads the signature count; the audit scope | `6bdd9ec`, `eabd76b`, `59fafa2` |
| 6 Dec | This table; the mainnet proof's Solana leg and its contract at `bearervault.near` (not run); the spec's link from each token to its live check, for the next build | `9f2feb9`, `733d739`, `ddb4edf`, `301de7b` |
| 6 Dec | The internal audit ([AUDIT_INTERNAL.md](AUDIT_INTERNAL.md)): 39 findings, three proven by tests against the locked code, the site, SDK and MCP fixes it led to, and the claims it corrected | `0ce0c6e`, `5e51e29`, `b6e1e2d`, `054f92b`, `79ebf3e` |
| 6 Dec | New standing payments no longer pay in Bitcoin (the audit's C1); `/claim` and the holders pages can't be framed by other sites | `79a523a`, `e7b2ce7` |
| 6 Dec | A design draft for the next build, from the audit's findings; Bearer's own funnel count, a step name and a day and nothing else; stablecoins and tokens in a vault on the roadmap | `7584fb4`, `655b088`, `3f05ffd` |
| 6 Dec | The one-vault mainnet proof, run on Base: `bearervault.near` locked before its first vault, vault No. 1 handed over sealed with real ETH, and withdrawn through NEAR's MPC network | `d522cee` |
| 6 Dec | The first NEAR Intents trade of a Bearer vault, on mainnet: sealed vault No. 2 sold for 0.10 USDC in one `execute_intents`, withdrawn by the buyer still sealed | `7d240df` |
| 7 Dec | `@bearervault/sdk` and `@bearervault/mcp` on npm | `b3a49ba`, `f8c0eee` |
| 7 Dec | A guide for wallets, with its code run on testnet | `cd858ef` |
| 9 Dec | `@bearervault/sdk` 0.4.0: mainnet as well as testnet, and a time limit on every request | `e48ffae` |
| 9 Dec | The spec as a proposed NEP, in NEAR's template, for discussion before it's submitted | `2d1385d` |
| 9 Dec | `@bearervault/mcp` 0.3.0: checks vaults on mainnet too, read-only; listed in the MCP Registry as `io.github.successaje/bearer` | `1682294` |
| 9 Dec | Submitted to NEAR as a draft NEP: [near/NEPs#671](https://github.com/near/NEPs/pull/671), discussed in [#670](https://github.com/near/NEPs/discussions/670) | `578daf3` |
| 9 Dec | A vault paid as a prize by another contract: Bakeoff (same team lead) escrowed funded vault No. 0062 and handed it to the winner of a TEE-scored challenge, sealed with 0 signatures ([Bakeoff#49](https://github.com/successaje/bakeoff/pull/49)) | `2670f9b` |
| 9 Dec | A design for selling through NEAR Intents from the site (not built) | `936ed62` |
| 9 Dec | The design's first step proven: cancelling an Intents offer by burning its nonce, four sandbox tests against the Verifier's own wasm | `5b8bfce` |
| 9 Dec | `@bearervault/sdk` 0.5.0: offers to sell a sealed vault through NEAR Intents, tested against the Verifier's wasm and read-only on mainnet | `f81f90f` |
| 9 Dec | Read-only mainnet pages on the site, `/mainnet` and `/mainnet/v/<id>` | `a8fe729` |
| 10 Dec | Sell and Buy on `/mainnet` through NEAR Intents, up to 10 USDC per offer until the independent audit: each batch planned by the SDK, run in a sandbox against `intents.near`'s and `social.near`'s own code, and planned read-only from mainnet's state | `12abd66`, `7014bac` |
| 11 Dec | A link preview image for `/mainnet` and its vault pages | `875190d` |
| 12 Dec | The mainnet sale flow added to the audit scope, as an optional phase 4 | `230a023` |
| 13–16 Dec | The daily claims check made reliable: each archival transaction fetched once, only unanswered claims retried, and a FastNEAR key when one is set (74 claims in 15 s in CI) | `74c1cc5`, `a43df26`, `6b098c4`, `ee15951` |
| 16 Dec | `@bearervault/mcp` 0.4.0: `list_offers` and `check_offer`, read-only, on mainnet (next on npm) | `e8336be` |
| 16 Dec | ed25519 signatures on offers and holder proofs verified strictly, refusing weak keys (`@bearervault/sdk` 0.5.1, next on npm) | `8136f01` |
| 16 Dec | `/changelog` and `/agents` on the site | `27337c7`, `fe32487` |
| 18 Dec | NEP 671 revised to NEAR's new NEP template; `/mainnet` says what to do when nothing is for sale | `5077f9d`, `6102973` |

Up to `7d240df`, that's 105 commits after `7d6a0a7` and three more contracts. The tests now:
- 180 unit tests in eight contracts;
- 140 sandbox tests in 10 files;
- 172 unit tests for the web app (65), SDK (85) and MCP server (22).

## Five checks: do X, see Y

The first three need only a browser.

1. **No hidden pre-signed transaction.** Open [vault No. 0009](https://bearervault.xyz/v/9).
   You'll see *Sealed* and *Signatures ever requested: 0*, marked LIVE: your browser just read them
   from `bearer.testnet`. A sealed vault can't get a signature at all, and only sealed vaults change
   hands, so a vault can't be sold with a signed withdrawal held back
   ([how](../README.md#the-hidden-pre-signed-transaction)).
2. **The attacks fail on testnet.** Open [vault No. 0001's attack lab](https://bearervault.xyz/v/1#attack-lab)
   and press **Check all**. You'll see five real testnet transactions, each refused with
   its expected error:
   - a former owner withdrawing or breaking the seal: `ERR_NOT_OWNER`;
   - an opened vault changing hands: `ERR_VAULT_OPENED`;
   - a sealed vault withdrawing: `ERR_VAULT_SEALED`;
   - a raw signature: `MethodNotFound`.
3. **Nobody can change the contract.** Open [/proof](https://bearervault.xyz/proof). You'll
   see *Contract locked* (no access keys) and a code hash that matches the reproducible build in
   `contracts/res`.
4. **Every claim, against the chains.** Run `pnpm verify` (Node 22+, nothing to install). You'll see
   `74 claims in … s: 74 ✓, 0 ✗`. One of them: every sealed vault on `bearer.testnet` has 0
   signatures.
5. **The whole flow, offline.** Run `pnpm install && pnpm demo:dry`. You'll see it run against the
   committed contracts, with simulated chains labelled `SIMULATED`, ending `✓ 22/22 checks passed`.

## NEAR AI or NEAR Intents (40%)

**Chain Signatures is Bearer's critical path.** Every vault's addresses are derived by NEAR's MPC
signer, and every withdrawal is a signature the Bearer contract asks it for.

| What | Where |
|---|---|
| A new vault asks the signer for its three derived keys | `contracts/bearer/src/lib.rs`: `create_vault`, `fetch_keys`, `on_derived_keys` (`derived_public_key` on `v1.signer-prod.testnet`) |
| A withdrawal is a `sign` request to the MPC signer, checked when it comes back | `contracts/bearer/src/withdraw_btc.rs`, `withdraw_evm.rs`, `withdraw_sol.rs` (each calls `"sign"`); `contracts/bearer/src/mpc.rs` (`parse_response`, `verify_ecdsa`, low-S) |
| Real execution, not a demo: confirmed withdrawals on all three chains, from the locked contract | README, "What has been demonstrated"; transaction links in `docs/SPIKES.md`; re-checked by `pnpm verify` (`scripts/verify.mjs`) |

**NEAR Intents: a sealed vault sold for USDC through `intents.near`.** Built in the SDK and
checked against the mainnet Verifier, and the first real trade ran on mainnet: a sealed vault for 0.10
USDC in [one settlement](https://nearblocks.io/txns/DAxnSqp52fm4qeoRgEmBU7zCsAHWbiWwuBqfRnFgtWBC).
Since 10 Dec the site sells and buys sealed vaults this way on
[`/mainnet`](https://bearervault.xyz/mainnet): every message and transaction is signed in the
person's own wallet, with no Bearer server or key in the path, up to 10 USDC per offer until the
independent audit. All of this came after the deadline (dated in the table above).

| What | Where |
|---|---|
| The whole sale: deposit (`nft_transfer_call`), the seller's and buyer's `token_diff` intents, NEP-413 payloads, the Verifier's fee closure, `execute_intents`, `nft_withdraw` | `packages/sdk/src/intents.ts` (`vaultSaleIntents`, `buyerDebit`, `nep413Hash`, `signedNep413`, `depositVaultCall`, `executeIntentsCall`, `withdrawVaultCall`) |
| Tested against the Verifier's own NEP-413 test vector and fee formulas | `packages/sdk/src/intents.test.ts` (`pnpm --filter @bearervault/sdk test`, run in CI) |
| Checked against `intents.near` on mainnet with no funds: a signed sale passes every check up to the balances; a tampered signature and an unregistered key are refused | `contracts/tests/spike/intents-mainnet.ts` (`check`), report in `contracts/tests/spike/reports/intents-check-*.json` |
| The whole sale in a sandbox against the Verifier's own code: `intents.near`'s exact wasm (hash-checked), the locked Bearer contract, deposits, two signed intents, `execute_intents`, `nft_withdraw` through Bearer's transfer gate, `ft_withdraw`, and the refusals (replay, half a sale, tampering, unknown key, wrong Verifier, opened vault) | `contracts/tests/intents.test.ts` (23 tests in all, in CI), `contracts/tests/fixtures/` (the wasm, where it came from, `fetch-intents.mjs`) |
| The mainnet trade, each paid step behind `CONFIRM_MAINNET` | `contracts/tests/spike/intents-mainnet.ts` (`register`, `list`, `fund`, `swap`, `take`, `cashout`); every transaction in [features/intents.md](features/intents.md) |
| Offers with no server: what a seller signs and publishes in SocialDB under their own account, the checks a buyer runs before signing (`checkOffer`: signature, nonce, deadline, the vault in the seller's Intents balance, its seal), the buyer's half, `simulateSale` at the newest state, and the cancel | `packages/sdk/src/offers.ts` (`offerToSign`, `checkOffer`, `buyerHalfToSign`, `simulateSale`, `cancelToSign`, `readOffers`), `packages/sdk/src/offers.test.ts` (26 tests, in CI) |
| A cancel that holds: a signed message with the offer's nonce and no intents spends the nonce, so the offer can't settle even after the vault leaves Intents and comes back; one not cancelled does | `contracts/tests/intents.test.ts` ("cancelling an open offer") |
| Each button's transactions, planned from the chain as it is (any step already done is left out), then sent as a wallet sends them beside `social.near`'s own wasm (hash-checked): list, fund only the shortfall, settle and take the vault out in one transaction, cash out, cancel, and a cancel after a sale reverting whole | `packages/sdk/src/offers.ts` (`listingTransactions`, `purchaseFunding`, `purchaseTransactions`, `cancelTransactions`, `takeBackTransactions`, `cashOutTransactions`); `contracts/tests/intents.test.ts` ("the site's buttons"), `contracts/tests/fixtures/social_db.wasm` |
| Every button planned read-only from mainnet's real state with throwaway keys; the real Verifier refuses to simulate them | `contracts/tests/spike/intents-buttons.mainnet.ts` (`pnpm spike:buttons`), report in `contracts/tests/spike/reports/intents-buttons-*.json` |
| On the site: a mainnet wallet of its own, and on each vault page Sell, Cancel, Take it back or Buy, with the offer checked again and simulated before the purchase; the 10 USDC cap | `apps/web/src/lib/mainnet/wallet.ts`, `apps/web/src/components/mainnet/mainnet-trade.tsx`, `apps/web/src/lib/mainnet/sale.ts` (`PRICE_CAP`); `apps/web/src/lib/__tests__/mainnet-sale.test.ts`, `mainnet-trade-panel.test.ts` |

**NEAR AI, with attestation fetched with a fresh nonce and verified.**

| What | Where |
|---|---|
| Inference at `cloud-api.near.ai`, attested before every answer | `apps/web/src/lib/nearai/attest.ts` (`fetchReport`, `attestModel`), `apps/web/src/lib/nearai/risk-note.ts`, `apps/web/src/app/api/risk-note/route.ts` |
| The seven checks: fresh nonce in every report, Intel TDX quote via DCAP, debug off, the published compose bound to the quote, NVIDIA GPU attestation JWT verified against NVIDIA's keys, signing address bound to the nonce, reply signature recovered to that address | the header comment and code of `attest.ts` |
| In the critical path: "Is it safe to accept?" before buying, claiming or taking a vault | `apps/web/src/lib/nearai/accept-check.ts` (live facts: seal, signatures, holder, contents, contracts' locks read with `view_access_key_list`), `apps/web/src/app/api/accept-check/route.ts`, shown in the buy sheet, on `/claim` and on every sealed vault's page (`components/vault/accept-check.tsx`) |
| One path for every question: attest with a fresh nonce, ask, verify the reply's signature | `apps/web/src/lib/nearai/ask.ts` (`askAttested`) |
| Real answers, saved with their evidence | `apps/web/scripts/reports/accept-check-46-*.json` (sealed and funded: accept), `accept-check-12-*.json` (opened: decline), `risk-note-27-*.json`; re-run with `pnpm --filter web check:accept -- <vault>` |
| Where people see it | the buy sheet, `/claim`, every sealed vault's page, and a loan request's risk note; "Check the enclaves" runs the attestation live |

## User-Ownership (30%)

| What | Where |
|---|---|
| No custody: the coins sit at the vault's own derived addresses, and only the vault's owner can direct a signature | `contracts/bearer/src/withdraw_*.rs`: `ERR_NOT_OWNER` before any `sign` request |
| No admin: the contract has no owner, admin or upgrade method, and all eight contracts are locked (no access keys) | `contracts/bearer/src/lib.rs` (`new`: "No owner, admin or upgrade methods exist"); `contracts/res/SHA256SUMS`; `.github/workflows/locked-contracts.yml` rebuilds each and checks its code hash on chain; `scripts/verify.mjs` (`LOCKED`) |
| The seal: a sealed vault can be transferred but never signed for; breaking the seal is one-way, and an opened vault can't be transferred | `contracts/bearer/src/transfer.rs` (`assert_transferable`: `ERR_VAULT_OPENED`), `contracts/bearer/src/seal.rs` (`break_seal`: `ERR_ALREADY_OPENED`), `withdraw_*.rs` (`ERR_VAULT_SEALED`); fuzzed in `contracts/bearer/tests/seal_fuzz.rs`, which checks I1 to I4 after every step of random sequences, in CI, and catches each of nine broken copies of the contract (`scripts/seal-mutants.sh`; [FUZZING.md](FUZZING.md)) |
| Keys the user holds: wallets through near-connect, or a Bearer link whose key never leaves the browser | `apps/web/src/lib/vault/bearer-link.ts` (the key lives after the `#`, which browsers never send, then in this tab's `sessionStorage`; transactions are built and signed in the browser) |
| Proving you hold a vault without handing anything over: a NEP-413 signed message, checked on the server, nothing stored | `apps/web/src/app/api/holders/route.ts`, `apps/web/src/lib/holders/nep413.ts` |
| Permissions the user can take back | the switch (`contracts/switch`: take it back), the schedule (cancellable if set so), standing payments (stoppable if set so) |
| Portable: a standard NEP-171 NFT, and an SDK to read and move vaults | `contracts/bearer/src/transfer.rs` (NEP-171), `packages/sdk` |
| Anyone can check a vault before taking it, without trusting Bearer's site: one call, from public endpoints, with each fact's source | `packages/sdk/src/seal.ts` (`checkSeal`, tested in `seal.test.ts`), served as `/api/seal/<id>` and `/badge/<id>.svg` (`apps/web/src/lib/seal/`), and to AI agents by `packages/mcp` ([features/seal-check.md](features/seal-check.md)) |

## Privacy & Confidentiality (30%)

| What | Where |
|---|---|
| "Ask privately": a question about a vault, encrypted in the browser with NEAR AI's E2EE v4 (secp256k1 ECDH, HKDF-SHA256, AES-256-GCM, Padme) to an enclave key the browser attests itself; Bearer's server relays only ciphertext and the answer's signature is checked over the encrypted bytes | `apps/web/src/lib/nearai/e2ee.ts` (tested byte for byte against NEAR AI's published v4 vectors in `e2ee.test.ts`), `private-ask.ts`, `private-ask-browser.ts`, `relay.ts`, `app/api/private-ask/route.ts`; the encryption key's binding in `attest.ts` (`encryptionKeyBound`); live run in `apps/web/scripts/reports/private-ask-46-*.json` (`pnpm --filter web check:private`); [docs/features/private-ask.md](features/private-ask.md) |
| A sealed note travels with a link, encrypted in the sender's browser (AES-256-GCM, key derived by HKDF from the link's own secret and the vault's number) and stored as ciphertext in SocialDB by the link's own account; only the link's holder can open it | `apps/web/src/lib/vault/sealed-note.ts` (`sealNote`, `openNote`, `noteCall`, `fetchSealedNote`), written in `components/claim/claim-view.tsx` (`writeNote`) and by "Send as a link" (`lib/vault/send-link.ts`, `writeLinkNote`), shown by `SealedNote`; proven on testnet by `pnpm --filter web check:note` (`apps/web/scripts/sealed-note-check.mts`) |
| A Bearer link's key is never sent to any server | `apps/web/src/lib/vault/bearer-link.ts`, `docs/features/bearer-links.md` |
| A wallet holder sends a vault as a link: the key is made in their browser, one approval funds the link and moves the vault into it, and the recipient needs no wallet or account | `apps/web/src/lib/vault/send-link.ts`, `components/vault/send-link-sheet.tsx`; proven on testnet by `pnpm --filter web check:send-link` (`apps/web/scripts/send-link-check.mts`) |
| No third-party analytics, trackers or scripts in the web app. Bearer's own count of funnel steps is a name and a day: no account, vault, page, cookie or id, and none for a browser that asks not to be tracked | `apps/web/package.json` (no analytics dependency); `apps/web/src/lib/usage/`, `docs/features/usage.md` |
| The only user input sent to a model goes to a TEE whose attestation is verified first, and only public chain facts are sent | `apps/web/src/lib/nearai/risk-note.ts` (`loanFacts`: the loan's on-chain terms and the vault's public state) |
| Holder checks are signatures verified on the server and discarded | `apps/web/src/app/api/holders/route.ts` |

Honest limits: a vault's balances, addresses and transfers are public on their chains by design;
that's what lets anyone check a seal. Bearer doesn't hide amounts or parties. A sealed note's
ciphertext is public; its words aren't.

## Agent API: why standing payments are a contract

The criteria name NEAR's Agent API for agent permissioning, spending limits and policy-bound
wallets. Bearer has no agent: no AI or bot is ever given spending power. Standing payments
(`contracts/standing`) are a fixed schedule set by the vault's giver: who collects, how much, how
often, for how long, with a capped network fee. They're a contract because of where the money is:
the coins sit at the vault's own derived addresses, and only the vault's owner can ask the Bearer
contract for a signature on them (`ERR_NOT_OWNER`). So the rule has to live in the account that owns
the vault. The standing-payments contract owns it for the plan's life, asks for exactly one payment
per period (`payment`, `collect`, with `ERR_FEE_TOO_HIGH` and `checked_address`), and is locked like
the rest. See `docs/features/standing.md`.

What agents do get is the other side of a hand-over: `packages/mcp` is an MCP server with two
read-only tools, `check_vault` and `vaults_held_by`, so an agent receiving a vault from someone it
doesn't know checks, live, that nobody who held it before can take its coins out. It holds no key
and can't send anything (`packages/mcp/src/protocol.ts`, 7 tests in CI).

## Real execution, not simulation

- The web app runs against the locked `bearer.testnet` by default. A simulated mode exists for
  offline demos and says "Running on simulated chains" on every page.
- `pnpm verify` checks 74 claims against NEAR testnet, Bitcoin testnet4, Base Sepolia and Solana
  devnet; CI runs it (`.github/workflows/claims.yml`).
- The attack lab sends five real attacks to testnet and shows each refusal
  ([vault No. 0001](https://bearervault.xyz/v/1#attack-lab)).

## The NFT track brief, item by item

The track asks for "NFTs as accounts: assets that own money, earn royalties, hold inventory, and
carry credentials, memberships or access rights", and its example brief lists what a judge should
find. Each item, where it is, and how far Bearer goes:

| The brief asks for | In Bearer | Status |
|---|---|---|
| An NFT that owns money | A vault is a NEP-171 token that controls its own native Bitcoin, Base and Solana addresses through Chain Signatures (`contracts/bearer/src/lib.rs`, `withdraw_{btc,evm,sol}.rs`) | Met |
| Selling the NFT moves the wallet, its balance and its rights | One NEAR transaction moves the vault; nothing moves on the other chains; only the holder can ever get a withdrawal signed (`transfer.rs`, `seal.rs`) | Met |
| The README explains how control passes on transfer and what stops the old owner keeping access | [The seal](../README.md#the-seal), [How Bearer works](../README.md#how-bearer-works) and [The hidden pre-signed transaction](../README.md#the-hidden-pre-signed-transaction) | Met |
| A threat model of every way a seller could try to keep the money | [THREAT_MODEL.md](../THREAT_MODEL.md), with the full model in [docs/THREAT_MODEL.md](THREAT_MODEL.md) | Met |
| Tests for the transfer path, including a sale in the middle of a payout | `transfer_rejected_during_pending_signature` (T5), `a_signature_in_flight_blocks_the_sale` and `a_deposit_during_a_pending_sale_belongs_to_the_buyer` (`contracts/tests/market.test.ts`), with T1–T6 in `vault.test.ts` | Met |
| A history view per NFT: what it earned, what it paid out, who held it | Each vault's *History* tab lists the deposits observed at its addresses, every withdrawal and every holder ([vault No. 0001](https://bearervault.xyz/v/1#history)), and every sale, loan, schedule and switch it went through, with the prices, terms and dates the escrow contracts logged ([docs/features/history.md](features/history.md)) | Met |
| Earning: payments that accrue to the holder | Anyone can pay into a vault's addresses at any time, and whatever arrives belongs to whoever holds it when it's opened, so selling a sealed vault sells future payments too. `/v/[id]/pay` turns that into a shareable payment request with wallet-ready QR codes, and shows what has arrived ([docs/features/pay.md](features/pay.md)). And anyone can stream NEAR to a vault over a term (`contracts/earn`): it accrues every second, and whoever holds the vault claims it, sealed or not, like a bearer bond's coupons; hand the vault on and the stream goes with it, and the old holder's claims are refused. On testnet a 0.3 NEAR stream paid vault No. 0041's holders exactly 0.3 NEAR, alice's claim after handing it to bob was refused, and a stopped stream kept what had accrued for the vault ([docs/features/earn.md](features/earn.md)). Reproducibly built and locked. No royalty split: that would have to be in the locked Bearer contract or market | Met |
| A gated page only current holders can open | `/v/[id]/holders`: the holder signs a NEP-413 message, and the server checks the signature, that the key is a full-access key of the account, and that the account holds the vault now; anyone else, a former holder included, is refused ([docs/features/holders.md](features/holders.md), `apps/web/src/app/api/holders/route.ts`) | Met |
| An NFT that does something on its own: pays from its own wallet on a schedule | A vault pays a fixed amount to a named payee every period, from its own coins (`contracts/standing`). The payee collects; the contract, holding the vault, asks Bearer to sign exactly that payment; the giver can make it unstoppable. Two payments on Base Sepolia from vault No. 0037, one period apart ([NEAR](https://testnet.nearblocks.io/txns/4WpbZyGjXaxxwTs2HSb1RyMEDSAxA2ZyrfoRKz8uLgaq), [Base](https://sepolia.basescan.org/tx/0x39297f516c04f6f73e6aed05aa7e708125aca17b5ba3753ad177e88bef813037); [docs/features/standing.md](features/standing.md)). Reproducibly built and locked | Met |
| Dynamic NFTs | NEP-177 metadata whose media is a live image of the vault's seal (`lib.rs`) | Met |
| NEAR AI (Grand Prize) | On a loan request, an open model in NEAR AI Cloud's confidential enclaves writes a risk note on the loan's public facts. Bearer's server verifies every enclave first (Intel TDX quote with DCAP against Intel, NVIDIA's signed GPU verdict, the published compose, our nonce and the signing key in the quote) and shows the note only if the reply's signature recovers to that key over the exact bytes ([docs/features/risk-note.md](features/risk-note.md); `pnpm --filter web check:nearai` runs the checks live). A real note on vault No. 0027's loan is saved with its evidence and re-checks offline (`-- --verify apps/web/scripts/reports/risk-note-27-2026-11-18.json`). The same checks gate "Is it safe to accept?", and "Ask privately" runs them in the visitor's browser (see the criteria above) | Met |
| Sub-accounts, Top Level Account names | A vault can rent a NEAR account of its own under a TLA, such as `vault-0038.bearer-tla.testnet`, through House of Stake's TLA contracts (`contracts/names`). The account has no keys and anyone can pay NEAR to it by name; only the holder of the opened vault can take it out, so it goes with a sealed vault. On testnet the names come from a copy of House of Stake's fleet deployed by Bearer from their own code, because their testnet deployment's price feed stopped ([docs/features/names.md](features/names.md)). The names contract is reproducibly built and locked, and so is Bearer's TLA fleet, council included, after renewing the TLA to 2127; a name still has to be renewed, and runs House of Stake's shared wallet code (N8, N10). In a sandbox, `contracts/tests/names.test.ts` runs the locked names contract against House of Stake's own TLA code and wallet, hash-checked. A Bearer link is still an implicit account made from a key | Met |
