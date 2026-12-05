# Where to find it in the code

**For:** judges, human or AI, checking Bearer against the NEAR Hackathon's Grand Prize criteria.
Every row points at code you can open or grep. Nothing here asks to be taken on trust: if a claim
isn't backed by the file next to it, it doesn't count.

Bearer in one line: a NEAR NFT that controls its own Bitcoin, Base and Solana addresses through
Chain Signatures, and can't get a withdrawal signed while it's sealed, so it can be handed to
anyone with nothing signed away first.

## NEAR AI or NEAR Intents (40%)

**Chain Signatures is Bearer's critical path.** Every vault's addresses are derived by NEAR's MPC
signer, and every withdrawal is a signature the Bearer contract asks it for.

| What | Where |
|---|---|
| A new vault asks the signer for its three derived keys | `contracts/bearer/src/lib.rs`: `create_vault`, `fetch_keys`, `on_derived_keys` (`derived_public_key` on `v1.signer-prod.testnet`) |
| A withdrawal is a `sign` request to the MPC signer, checked when it comes back | `contracts/bearer/src/withdraw_btc.rs`, `withdraw_evm.rs`, `withdraw_sol.rs` (each calls `"sign"`); `contracts/bearer/src/mpc.rs` (`parse_response`, `verify_ecdsa`, low-S) |
| Real execution, not a demo: confirmed withdrawals on all three chains, from the locked contract | README, "What has been demonstrated"; transaction links in `docs/SPIKES.md`; re-checked by `pnpm verify` (`scripts/verify.mjs`) |

**NEAR Intents: a sealed vault sold for USDC through `intents.near`.** Built in the SDK and
checked against the mainnet Verifier; the first real trade on mainnet hasn't run yet.

| What | Where |
|---|---|
| The whole sale: deposit (`nft_transfer_call`), the seller's and buyer's `token_diff` intents, NEP-413 payloads, the Verifier's fee closure, `execute_intents`, `nft_withdraw` | `packages/sdk/src/intents.ts` (`vaultSaleIntents`, `buyerDebit`, `nep413Hash`, `signedNep413`, `depositVaultCall`, `executeIntentsCall`, `withdrawVaultCall`) |
| Tested against the Verifier's own NEP-413 test vector and fee formulas | `packages/sdk/src/intents.test.ts` (`pnpm --filter @bearer/sdk test`, run in CI) |
| Checked against `intents.near` on mainnet with no funds: a signed sale passes every check up to the balances; a tampered signature and an unregistered key are refused | `contracts/tests/spike/intents-mainnet.ts` (`check`), report in `contracts/tests/spike/reports/intents-check-*.json` |
| The mainnet trade, each paid step behind `CONFIRM_MAINNET` | `contracts/tests/spike/intents-mainnet.ts` (`register`, `list`, `fund`, `swap`, `take`, `cashout`) |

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
| The seal: a sealed vault can be transferred but never signed for; breaking the seal is one-way, and an opened vault can't be transferred | `contracts/bearer/src/transfer.rs` (`assert_transferable`: `ERR_VAULT_OPENED`), `contracts/bearer/src/seal.rs` (`break_seal`: `ERR_ALREADY_OPENED`), `withdraw_*.rs` (`ERR_VAULT_SEALED`) |
| Keys the user holds: wallets through near-connect, or a Bearer link whose key never leaves the browser | `apps/web/src/lib/vault/bearer-link.ts` (the key lives after the `#`, which browsers never send, then in this tab's `sessionStorage`; transactions are built and signed in the browser) |
| Proving you hold a vault without handing anything over: a NEP-413 signed message, checked on the server, nothing stored | `apps/web/src/app/api/holders/route.ts`, `apps/web/src/lib/holders/nep413.ts` |
| Permissions the user can take back | the switch (`contracts/switch`: take it back), the schedule (cancellable if set so), standing payments (stoppable if set so) |
| Portable: a standard NEP-171 NFT, and an SDK to read and move vaults | `contracts/bearer/src/transfer.rs` (NEP-171), `packages/sdk` |

## Privacy & Confidentiality (30%)

| What | Where |
|---|---|
| "Ask privately": a question about a vault, encrypted in the browser with NEAR AI's E2EE v4 (secp256k1 ECDH, HKDF-SHA256, AES-256-GCM, Padme) to an enclave key the browser attests itself; Bearer's server relays only ciphertext and the answer's signature is checked over the encrypted bytes | `apps/web/src/lib/nearai/e2ee.ts` (tested byte for byte against NEAR AI's published v4 vectors in `e2ee.test.ts`), `private-ask.ts`, `private-ask-browser.ts`, `relay.ts`, `app/api/private-ask/route.ts`; the encryption key's binding in `attest.ts` (`encryptionKeyBound`); live run in `apps/web/scripts/reports/private-ask-46-*.json` (`pnpm --filter web check:private`); [docs/features/private-ask.md](features/private-ask.md) |
| A sealed note travels with a link, encrypted in the sender's browser (AES-256-GCM, key derived by HKDF from the link's own secret and the vault's number) and stored as ciphertext in SocialDB by the link's own account; only the link's holder can open it | `apps/web/src/lib/vault/sealed-note.ts` (`sealNote`, `openNote`, `noteCall`, `fetchSealedNote`), written in `components/claim/claim-view.tsx` (`writeNote`) and by "Send as a link" (`lib/vault/send-link.ts`, `writeLinkNote`), shown by `SealedNote`; proven on testnet by `pnpm --filter web check:note` (`apps/web/scripts/sealed-note-check.mts`) |
| A Bearer link's key is never sent to any server | `apps/web/src/lib/vault/bearer-link.ts`, `docs/features/bearer-links.md` |
| A wallet holder sends a vault as a link: the key is made in their browser, one approval funds the link and moves the vault into it, and the recipient needs no wallet or account | `apps/web/src/lib/vault/send-link.ts`, `components/vault/send-link-sheet.tsx`; proven on testnet by `pnpm --filter web check:send-link` (`apps/web/scripts/send-link-check.mts`) |
| No analytics, trackers or third-party scripts in the web app | `apps/web/package.json` (no analytics dependency) |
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

## Real execution, not simulation

- The web app runs against the locked `bearer.testnet` by default. A simulated mode exists for
  offline demos and says "Running on simulated chains" on every page.
- `pnpm verify` checks 74 claims against NEAR testnet, Bitcoin testnet4, Base Sepolia and Solana
  devnet; CI runs it (`.github/workflows/claims.yml`).
- The attack lab sends five real attacks to testnet and shows each refusal
  ([vault No. 0001](https://bearer-near.vercel.app/v/1#attack-lab)).
