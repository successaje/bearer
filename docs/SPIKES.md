# Spikes

**For:** whoever builds the next contract or SDK piece. What has been proven on testnet, with
measured numbers (N stated) and links you can check. Newest first.

## 2026-11-29 · Vault earnings locked

`pnpm spike:earn setup|lock` (report:
[`testnet-earn-lock-2026-11-29T22-38-33.166Z.json`](../contracts/tests/spike/reports/testnet-earn-lock-2026-11-29T22-38-33.166Z.json)):

- **Reproducible build.** `contracts/earn` at `b96ec26`, built twice from plain clones with the
  official cargo-near 0.22.0 release (checksum `55bd219c…8c8a`) in the pinned image: sha256
  `78d21f94…0b3a` both times, 176,129 bytes, code hash `98dkxYWp…daqf`, now
  `contracts/res/earn.wasm`. The 6 sandbox tests passed on those bytes. The contract's source was
  unchanged since the local build it replaced and no streams were open, so the redeploy kept its
  state; its source metadata names `b96ec266…`.
- **Locked**, its only key deleted ([tx](https://testnet.nearblocks.io/txns/ECHEujFh6BraPRt2mYRjhbqZiwWvGPRMMnzQoXAvSQKo)).
  `pnpm verify` now has 74 claims, 4 of them for this contract.

## 2026-11-29 · Vault earnings on testnet

`pnpm spike:earn setup|run`, then `finish 41`, against the locked `bearer.testnet` (report:
[`testnet-earn-2026-11-29T17-02-42.180Z.json`](../contracts/tests/spike/reports/testnet-earn-2026-11-29T17-02-42.180Z.json)):

- **The contract:** `bearer-earn.testnet`, created through testnet's registrar, runs a local build of
  `contracts/earn` (code hash `EuEfc9N7…kyMF`, 214,501 bytes); it was replaced by the reproducible
  build and locked the same day (above).
- **Gas:** funding 7.0 Tgas; a claim 9.8–12.9 Tgas (the largest closed two streams); a refused claim
  6.7 Tgas; a stop 5.0 Tgas. In the sandbox, a claim over 32 streams burns 10.3 Tgas in its callback,
  which is given 60.
- **The story:** carol streamed 0.3 NEAR over five minutes to alice's sealed vault No. 0041. alice
  claimed 0.065712 NEAR with the vault still sealed; bob, not holding it, was refused; alice handed
  the vault to bob sealed and was refused after; bob claimed 0.042558 NEAR. carol streamed 0.2 NEAR
  more, stoppable, and stopped it half a minute in: 0.007037 NEAR stayed with the vault, 0.192963 went
  back. A stream to a vault that doesn't exist was refunded. After five minutes bob claimed 0.198767
  NEAR, and both streams closed. The first stream paid its holders exactly 0.3 NEAR. Links for each
  step are in [docs/features/earn.md](features/earn.md#on-testnet).
- **A hiccup:** carol was funded with 0.6 NEAR, which left too little for a stop's gas allowance
  after two streams. The run stopped there; carol was topped up with 0.4 testnet NEAR and
  `finish 41` completed it on the same vault and streams.
- **Funding the run:** 3 testnet NEAR came from spare balances of two superseded test deployments,
  `v3a.bearer-1108-ffb3.testnet` (1) and `bearer-v2.testnet` (2, then 0.4 for carol).

## 2026-11-29 · Two signed spends of one Bitcoin coin (T10, on testnet4)

`BEARER_CONTRACT_ID=bearer.testnet pnpm spike:testnet same-coin 11`, against the locked contract
(report: [`testnet4-same-coin-2026-11-29T01-21-07.066Z.json`](../contracts/tests/spike/reports/testnet4-same-coin-2026-11-29T01-21-07.066Z.json)):

- **The coin:** vault No. 0011's only coin, 716 sats ([`edaa…924c:1`](https://mempool.space/testnet4/tx/edaa764536522f06c680f3205c38145941587bbce364b06ff0928bf97357924c)).
  No other vault fit: the ones holding more are held by the owner's own wallets, are the judges'
  sealed links, or are in escrow.
- **Two signed spends:** the vault's holder asked for two withdrawals of that same coin back to the
  vault, as a retry could leave them, with different fees so they're different transactions:
  withdrawal 15, 496 sats + 220 fee ([NEAR](https://testnet.nearblocks.io/txns/HbivNeBUqEKLujtoBGCZBT8XhigdPk84L8e2nsy6gHVM)), and
  withdrawal 16, 386 sats + 330 fee ([NEAR](https://testnet.nearblocks.io/txns/BUnAD5XbvgcraAtQuPqmx23smU1Co3m4dmbcyowMDdnV)). Both
  verified with bitcoinjs-lib. Spending the whole coin leaves no change output.
- **Broadcast together:** Esplora accepted both. The network kept the higher-fee one in its mempool
  (replace-by-fee) and testnet4 block 163,878 confirmed it ([ae23…f4a6](https://mempool.space/testnet4/tx/ae233d909b96a97e2da0fc0a5458404fe8472640d4cf1503a1fed611b154f4a6)), byte for byte the
  transaction the contract signed. The other ([a502…bb7d](https://mempool.space/testnet4/tx/a5029d3b2232d0b122fae49c2386cf4f1903b6fdde81738c881278635fa8bb7d)) never confirmed.
- **The wait:** withdrawal 16 was requested at 00:53 UTC and the spike saw the confirmation at
  01:21 UTC. The block's own header says 03:20 UTC: testnet4 headers may run ahead of real time.

Until now T10 was shown on Base Sepolia and, for Bitcoin, only on `demo:dry`'s simulated ledger.
`pnpm verify` re-checks both withdrawal records, the confirmed spend and that the other never
confirmed.

## 2026-11-29 · A receiver can't hand back a vault it opened (T6, on testnet)

`BEARER_CONTRACT_ID=bearer.testnet pnpm spike:testnet return-path`, against the locked contract
(report: [`testnet-return-path-2026-11-29T00-51-18.298Z.json`](../contracts/tests/spike/reports/testnet-return-path-2026-11-29T00-51-18.298Z.json)):

- **The receiver:** `receiver.bearer-1108-ffb3.testnet` runs `contracts/mock-receiver` (code hash
  `8arJHK2L…bysp`). With `msg` "open-then-return", its `nft_on_transfer` calls `break_seal` on the
  vault it was just sent, then answers `true`: give it back. That is the one way the resolve step of
  `nft_transfer_call` could hand an opened vault on.
- **Opened, then asked back:** alice sent sealed vault No. 0039 with that message
  ([tx](https://testnet.nearblocks.io/txns/FVmwkdVv66RkuR1Npv2GKaaaWwkiYfJNf19qSUKDos7G)). The receiver broke the seal, asked for
  it back, and kept it: `nft_transfer_call` returned `true`, the vault is opened by the receiver, and
  its custody reads alice, then the receiver, and nothing after. No receipt failed.
- **Alice can't touch it:** her `break_seal` was refused with `ERR_NOT_OWNER`
  ([tx](https://testnet.nearblocks.io/txns/BKtxmrkyz6w7MYrojTyBAg5EjPH1j9JPeaX8nZc4EDSU)), and her `nft_transfer` back to herself
  with `ERR_VAULT_OPENED` ([tx](https://testnet.nearblocks.io/txns/BnXWMTemjhgjPCfZAJRvLZrBLALofgVssoeJx25QMoF4)): the gate checks the
  seal before the owner, so an opened vault can't move for anyone.
- **The honest case:** sealed vault No. 0040, sent with "return", came straight back to alice,
  still sealed with 0 signatures ([tx](https://testnet.nearblocks.io/txns/GBHhduzCUCdnBBEJDVghbszydG8Y7KaVDUpXkmUEXYnE)).

This was in the sandbox since 10 Nov (`resolve_keeps_opened_vault_with_receiver`, against the same
wasm); now it's on the deployed contract too. `pnpm verify` re-checks all four transactions and both
vaults.

## 2026-11-18 · Vault names locked, and Bearer's TLA fleet with them

`pnpm spike:tla renew|lock` and `pnpm spike:names setup|refusal|lock` (reports in
`contracts/tests/spike/reports/testnet-tla-renew-*`, `testnet-tla-lock-*` and `testnet-names-lock-*`):

- **Reproducible build.** `contracts/names` at `adfc12a`, built twice from plain clones with the
  official cargo-near 0.22.0 release (checksum `55bd219c…8c8a`) in the pinned image: sha256
  `6b25f674…f7d1` both times, code hash `8DGCVLJV…zMxc`, now `contracts/res/names.wasm`. The contract's
  source was unchanged since the local build it replaced, so the redeploy kept its state. The refusal
  checks ran again on the new code: a naming by a non-holder refunded
  ([tx](https://testnet.nearblocks.io/txns/FrKBq6nJF1bWD89tAv5JRSwPXqdjXSG83oQWZervZjoK)) and another vault's label refused
  ([tx](https://testnet.nearblocks.io/txns/FBU9ghcCXsPSdj5F4TuroDGDLwNR2mieQxPCt34cWEUs)).
- **The names contract locked**, its only key deleted
  ([tx](https://testnet.nearblocks.io/txns/7TBFWa5Wo8xCb3AFRPU56ERs5fWkKTjUyzJpNbYfzwT9)).
- **The TLA renewed for good.** The council called `renew_tla` 100 times, 0.0002 NEAR and 2.26 Tgas
  each (0.02 NEAR in all), in three transactions
  ([1](https://testnet.nearblocks.io/txns/Fhn9AENXorLt98G5g5657jSTSxykm1ERMACTB4E2M1XZ),
  [72](https://testnet.nearblocks.io/txns/9xdFqYUEAFtdrzaQMD1dE6sCvRXguhpq1JGgrWfiPiAW),
  [27](https://testnet.nearblocks.io/txns/Bc6H6x9rgbSKuuSYtf5BG48n2iGHCAMh17SHydb2bY2Z)). `bearer-tla.testnet` now ends on
  25 Oct 2127, a year after the registry's NEAR/USD rate goes stale on 25 Oct 2126 (set on 18 Nov
  2026, with a 100-year maximum age). Every renewal, of the TLA or of a name, prices its rent at that
  rate, and only the council could refresh it, so 2126 is the last time anything can be renewed and
  the TLA outlasts any name's last year. The registry held no refund for the council afterwards.
- **The fleet locked.** Before deleting anything, `spike:tla lock` checked that every account runs
  House of Stake's pinned code; that the registry's only admin and its price oracle are the council,
  its only recovery authority is `rec.` (whose watchers' keys were thrown away), and no upgrade is
  approved; that it isn't paused; and that the TLA had been renewed. Then it deleted every key:
  `bearer-tla.testnet` ([tx](https://testnet.nearblocks.io/txns/A4U59yad3fa35Bh17rLhCyie2BoxDXpkZdeMt55fgtue)), `registry.`
  ([tx](https://testnet.nearblocks.io/txns/9HmAcnvaqjftNTTZWs8CV7QZHpEVzhf96n6Wj3Vo4poA)), `ext.`
  ([tx](https://testnet.nearblocks.io/txns/CwnQnti793ioNJMbztAxsRzH9HQsE49GCJ8cS1Z1x55X)), `rec.`
  ([tx](https://testnet.nearblocks.io/txns/CrTZogQo5iZz5KZDufhURN4LRAPJgm8jRcQi6CRB7iqD)) and the council last
  ([tx](https://testnet.nearblocks.io/txns/6kRoSYoCihjdyUQfQTKR744q5j5Eag5FjF93ruTSDqYf)). Afterwards a name still quotes
  0.0103158 NEAR and vault No. 0038's lease is still the names contract's, Active until 18 Nov 2027.
- **What's left.** Every name runs House of Stake's shared wallet, published by
  `impl.hosdemo.testnet`, whose account still has two full-access keys. That's theirs, not Bearer's.

## 2026-11-18 · Vault names on a copy of House of Stake's TLA fleet

`pnpm spike:tla fleet` and `pnpm spike:names setup|run|refusal|reclaim`, against the locked
`bearer.testnet` (reports in `contracts/tests/spike/reports/testnet-tla-fleet-*` and
`testnet-names-*`):

- **House of Stake's own testnet fleet can't rent.** `hosdemo.testnet` runs the official code
  (`d12a84b`), but its NEAR/USD rate comes from `partner.hostla.testnet`, which stopped updating on
  27 Aug 2026, so `rent_sub_account` fails with `rate_stale`. `hostla.testnet` runs a prototype fork.
- **The fleet:** `bearer-tla.testnet` with `council.`, `registry.`, `ext.` and `rec.` under it, each
  running the bytes read from the matching hosdemo account, checked by hash before deploying.
  Initialised ([registry](https://testnet.nearblocks.io/txns/3VLanMWDbyzUKuEQ2yWLBMS3gQ5XqdSMuEJr5mcXA129),
  [extension](https://testnet.nearblocks.io/txns/J8fy6PEQPne9zDUyzryA9mw8ejkz9j7VTAhCYxYSYz7g),
  [recovery, with unusable watchers](https://testnet.nearblocks.io/txns/4JtVzeT7CLRvzQ6BP93Dn5LMbNzbZ5qbkXgmpqJ3CTJZ)),
  given a fixed rate ([tx](https://testnet.nearblocks.io/txns/ACATDaTvz4xiNtvWiDHQcFrpoEDsCmrtZfa11o8eZK1Z))
  that stays valid for 100 years and testnet rents
  ([tx](https://testnet.nearblocks.io/txns/5LSGBuo6cTaartLJJ46Cp7Z63CAu9ph35FLXCANeMTT8)), and the TLA
  registered and activated as an open TLA
  ([tx](https://testnet.nearblocks.io/txns/DAtbENaMhtaVaQgwphXUck29hvs5gpvKoNJ6gQ6M7rAT),
  [tx](https://testnet.nearblocks.io/txns/79t73KWNpyAXCsPHg5Aw4DEu6KUWGANiweQLapDiLPEV)), leased until
  18 Nov 2027 (since renewed to 2127, above).
- **A name costs 0.0103158 NEAR** quoted: 0.01 kept for the account's storage, and 0.000316 of rent,
  of which the registry charges 0.0003 and keeps the 5.27% padding for the payer to claim.
- **Naming took 33.9 Tgas** in all (vault No. 0038,
  [tx](https://testnet.nearblocks.io/txns/5tGASDYDFemcPVFzLkeMj9SPXsdYsYkrCFf6oHzy8ZGV)), with 240
  Tgas attached: the vault check, the rent (which creates the account), the read-back and the
  settlement. A transaction with 300 Tgas attached needs more NEAR up front than the test accounts
  held, so each call attaches what it needs: naming 240, withdrawing 100, an early refusal 30.
- **Taking NEAR out took 11.8 Tgas**, and a refused attempt 6.8 Tgas. Bob took 0.02 NEAR out of
  each name: 0.11 → 0.09 (vault No. 0001, opened) and 0.04 → 0.02 (vault No. 0038, after Alice handed
  it to him sealed and he broke the seal). Before that, five attempts were refused: a non-holder, the
  holder while sealed, the former holder after the hand-over, the new holder while still sealed, and
  a second naming (`ERR_ALREADY_NAMED`).
- **The registry keeps refunds.** After the two namings it held 0.0000316 NEAR for
  `bearer-names.testnet`: the padding, recorded for `claim_refund` rather than sent back. That led to
  `reclaim`, which brought it back in 7.7 Tgas
  ([tx](https://testnet.nearblocks.io/txns/4t1uPcpZx4bX7K4HAF6xuRBwcwAY1wuRZF9vGppj15g2)), and to
  refunds that never fail a callback. A refused naming was then refunded in the same transaction, 9.8
  Tgas ([tx](https://testnet.nearblocks.io/txns/EShAqq2Kvz8hYxKpdWZhEr2wEanXtvaE96ci2hcvB723)).
- **What a name is:** 0 access keys, House of Stake's shared wallet (`impl.hosdemo.testnet`, a global
  contract by account, whose account has two full-access keys), extensions `bearer-names.testnet` and
  `ext.bearer-tla.testnet`, 383 bytes of storage. Once a lease ends, anyone can call the registry's
  `reclaim_sweep_near` to send the name's NEAR to its payout account, the names contract; after the
  7-day grace period, `reclaim_finalize` takes the name back (read from `reclaim.rs` at `d12a84b`, not
  run).

## 2026-11-18 · NEAR AI Cloud's enclaves, verified on Bearer's server

`pnpm --filter web check:nearai`, and **Check the enclaves now** on vault No. 0027 through the app,
against `z-ai/glm-5.3-flash` on `cloud-api.near.ai`, with no API key:

- **Three instances**, each with its own Intel TDX quote (version 4, 5,006–5,010 bytes), all signing
  as `0x3b753b4406613c5e70ae640508632b600424fa0c`.
- **Intel:** every quote verified with DCAP against Intel's certification service, status
  `UpToDate`, no advisories; about 3.5 s each, in parallel. Phala's PCCS didn't answer from here.
- **Report data:** bytes 0–31 the signing address zero-padded, bytes 32–63 our nonce, in every quote.
  Debug bit off.
- **Code:** each quote's `mr_config_id` is `0x01 ‖ sha256(app_compose) ‖ 0×15`; the instances run
  three composes (dstack-nvidia 0.5.11 and 0.5.12). The event log replays to RTMR3 once empty digests
  are computed as `sha384(event_type LE32 ‖ ":" ‖ event ‖ ":" ‖ payload)`.
- **NVIDIA:** 8 Hopper GPUs per instance, 24 in all, passed by NRAS with our nonce as `eat_nonce`, in
  about 1.4 s. Its ES384 tokens verify against NVIDIA's JWKS only with high-S signatures allowed
  (`lowS: false` in @noble/curves); Node's own crypto agrees.
- Whole check: 4.8–7.7 s. Tamper tests caught: another nonce, a changed compose, the debug bit set
  (Intel: "ISV enclave report signature is invalid"), an unbound signing address.

**A real note**, with a key: on vault No. 0027's loan, rated "higher" risk; the attestation passed
first, then the reply's signature (`provider_tee`) recovered to the attested key over
`z-ai/glm-5.3-flash:sha256(request):sha256(reply)`; 26.8 s in all. Small calls: 2.8 s for a reply, 0.7 s
for its signature. At GLM's default reasoning effort the note took 74.5 s (817 of 1,044 completion
tokens were reasoning; one earlier run passed 90 s and timed out); with `reasoning_effort: "low"`,
11.7 s on a short prompt. `chat_template_kwargs.enable_thinking` and `thinking.type` were ignored. Saved
as `apps/web/scripts/reports/risk-note-27-2026-11-18.json`; `check:nearai -- --verify` re-checks it
offline, and an edited copy fails.

## 2026-11-18 · Standing payments: a vault paying on Base Sepolia, then locked

`bearer-standing.testnet` (faucet-created) runs `contracts/res/standing.wasm`, the reproducible build
of `f4420f1` with cargo-near 0.22.0 (the official release, checksum checked against its own
`.sha256` and `sha256.sum`): two builds from fresh clones gave identical bytes (265,090 bytes, sha256
`9acd6a44…5095`); on-chain code hash `BRHTRhTM…LNck`, which matches. It was first deployed from the
`build.sh` wasm of `853211f` (code hash `4d9yeQhS…5M63`) and initialised with
`nft_contract = bearer.testnet` and a 0.01 NEAR plan deposit
([tx](https://testnet.nearblocks.io/txns/6gdJ9BomfUGQfVH9yuTsNUBvSz5qBqzx6Gz4S7VcVYFq)); the run below
used that build. The same contract source was then rebuilt reproducibly and redeployed over it: the
15 sandbox tests passed on the reproducible wasm first, vault No. 0037's plan read back unchanged
afterwards, and `bob.` collecting from the ended plan was refused `ERR_ENDED`
([tx](https://testnet.nearblocks.io/txns/BZVEhVXZ5fxyK4zGt9mKZHLhsuXwMuKMFFUeCPUb8Qxx)).

**Locked**, with the owner's go-ahead: `CONFIRM_LOCK=bearer-standing.testnet pnpm spike:standing lock`
checked the deployed code hash against `contracts/res/standing.wasm`, then deleted the only key, a
full-access key ([tx](https://testnet.nearblocks.io/txns/AomwgGxHemBz2St6vCoRooPnSje7ZnGr2cYsfUkrrviX)). Afterwards three RPCs (rpc.testnet.near.org,
test.rpc.fastnear.com, archival-rpc.testnet.fastnear.com) reported 0 keys and the same code hash.
Report: [`testnet-standing-lock-2026-11-18T17-12-52.553Z.json`](../contracts/tests/spike/reports/testnet-standing-lock-2026-11-18T17-12-52.553Z.json).

`pnpm spike:standing`, on the first build:

- **Funded.** `alice.` created vault No. 0037, sealed. `bob.` paid 0.0002 Base Sepolia ETH into it
  from his opened vault No. 0001 ([NEAR](https://testnet.nearblocks.io/txns/5pzt1wUNBQMRv86hEV6trJFido5deLratupu1QbraaBA),
  [Base](https://sepolia.basescan.org/tx/0xbd5148a5b175c54e75f67881dd2b8301d3bbf26ddaa0679cab4d05c20b126265)).
- **Planned.** `alice.` sent it to the contract: 0.00005 ETH every 120 s to vault No. 0001's
  address, payee `bob.`, 3 payments, cancellable, fee at most 21,000 gas × 0.05 gwei; 9.403 Tgas
  ([tx](https://testnet.nearblocks.io/txns/12svmfvGeVUCAfBEM5LkQikEyrhk5SVsNnV2tkS3WSkS)).
- **Payment 1.** `bob.` collected: one NEAR transaction broke the seal, Bearer signed, the plan
  counted it (events `vault_opened`, `withdrawal_requested`, `withdrawal_signed`, `paid`), 24.988 Tgas
  ([NEAR](https://testnet.nearblocks.io/txns/4WpbZyGjXaxxwTs2HSb1RyMEDSAxA2ZyrfoRKz8uLgaq)). Broadcast and
  confirmed ([Base](https://sepolia.basescan.org/tx/0x39297f516c04f6f73e6aed05aa7e708125aca17b5ba3753ad177e88bef813037));
  the address received exactly 50,000,000,000,000 wei.
- **Refusals** (2.2–2.3 Tgas each): `alice.` collecting `ERR_NOT_PAYEE`; a fee one wei per gas over
  the cap `ERR_FEE_TOO_HIGH`; a second payment in the same period `ERR_NOT_DUE`; `alice.` taking the
  opened vault back `ERR_VAULT_OPENED`; `alice.` moving it on Bearer `ERR_VAULT_OPENED`; `bob.`
  stopping the plan `ERR_NOT_GIVER`.
- **Payment 2**, once the next period began, 22.761 Tgas
  ([NEAR](https://testnet.nearblocks.io/txns/FtmfgmqHdJn8hpYptZCA8fnadPfyneABuF3n63rbVT1U),
  [Base](https://sepolia.basescan.org/tx/0x481ea868bb1080300326e20544b1d02f067ea9c9e7c0c19401d0193f89abb2bb)):
  again exactly 50,000,000,000,000 wei.
- Nobody collected the third within its period, so the plan ended after two payments, as the
  contract's rule says.

Reports: `contracts/tests/spike/reports/testnet-standing-{plan,collect,refusals}-2026-11-18T*.json`.

## 2026-11-12 · If I go quiet: the dead man's switch, on the locked contract

`bearer-switch.testnet` (faucet-created) runs `contracts/res/switch.wasm`, the reproducible build of
`c74b2c8`: two builds from a clean checkout gave identical bytes (194,274 bytes, sha256
`6efa0f8b…1cf8`); on-chain code hash `8UD16nKp…nFhh`, which matches. It was initialised with
`nft_contract = bearer.testnet` and a 0.01 NEAR switch deposit
([tx](https://testnet.nearblocks.io/txns/6NWnmL9gCzQScr5HM9AjXtqK8obYrfmjtwkw23GVAxg6)). It was locked after the run (below).

**Locked**, with the owner's go-ahead: `CONFIRM_LOCK=bearer-switch.testnet pnpm spike:switch lock`
checked the deployed code hash against `contracts/res/switch.wasm`, then deleted the only key, a
full-access key ([tx](https://testnet.nearblocks.io/txns/GyLmqGMPoCNf83WzN7BWvsy9EtK3KLxsDeQpvdtUfbnZ)). Afterwards three RPCs (rpc.testnet.near.org,
test.rpc.fastnear.com, archival-rpc.testnet.fastnear.com) reported 0 keys and the same code hash.
Report: [`testnet-switch-lock-2026-11-12T00-53-14.870Z.json`](../contracts/tests/spike/reports/testnet-switch-lock-2026-11-12T00-53-14.870Z.json).

`pnpm spike:switch run` put three fresh vaults of alice's in the switch:

- **Taken back.** No. 0028, for bob, a year between check-ins. alice breaking its seal was refused
  (`ERR_NOT_OWNER`), so was bob checking in for her (`ERR_NOT_OWNER`), and so was a stranger
  handing it over early (`ERR_NOT_SILENT`). alice checked in
  ([tx](https://testnet.nearblocks.io/txns/6yCCN9mqFirKXXnpy1j41tes2276LrDF6KNsYwg7nSEr)), changed the interval to two years
  ([tx](https://testnet.nearblocks.io/txns/3LYpUAtRVisPyzq9GfVdG8crRSiLqY2JnzZzBSbKpc5i)) and took it back
  ([tx](https://testnet.nearblocks.io/txns/3gBk1Q7hqFHToDXLfghuTqsG4LwdzMV8FEt7B7hFuPWS)): it came back sealed.
- **Handed on.** No. 0029, for bob, 70 s between check-ins. alice went quiet; after the interval a
  stranger (the parent test account) called `release` and the vault went to bob
  ([tx](https://testnet.nearblocks.io/txns/5pL3cBmmJuPaPo6cr3qk1szzkxFrq8JV6SjteN25b4cW)), sealed with 0 signatures; custody shows
  alice, then the switch, then bob. alice signed nothing meanwhile, and her balance rose by exactly
  her 0.01 NEAR deposit.
- **No such heir.** No. 0030, for `ghost.bearer-1108-ffb3.testnet`, an account nobody has created.
  After the interval the stranger's `release` sent the 1-yoctoNEAR probe, which failed; the switch
  emitted `beneficiary_missing` and kept the vault, sealed
  ([tx](https://testnet.nearblocks.io/txns/9nM1Au5mwka3kTLw1uxkde6nUpD8zdyefxkS8DubirGt)). alice then took it back
  ([tx](https://testnet.nearblocks.io/txns/HBey72Mruo2PMXgjzWkrhcjoTcPuBwURS53h4Kj1oTmw)).

Putting a vault in the switch took 9.3 Tgas, a check-in 2.4, an update 2.4, taking it back 11.5, a
hand-over 15.3 and the refused hand-over 5.6, one run each. The run stopped once, after the
refused hand-over: the script had counted the probe's expected failure as an error. The contract
had already done the right thing, so the run was finished from there (`SWITCH_QUIET=29,30`)
instead of minting three more vaults. Both parts are kept:
[`testnet-switch-part1-2026-11-12T00-36-29Z.log`](../contracts/tests/spike/reports/testnet-switch-part1-2026-11-12T00-36-29Z.log)
(console output up to the stop) and
[`testnet-switch-2026-11-12T00-38-05.963Z.json`](../contracts/tests/spike/reports/testnet-switch-2026-11-12T00-38-05.963Z.json).

```bash
cd contracts/tests
pnpm spike:switch setup
pnpm spike:switch run
```

## 2026-11-11 · Borrowing against a vault, on the locked contract

`bearer-lend.testnet` (faucet-created) runs `contracts/res/lend.wasm`, the reproducible build of
`883873d`: two builds from a clean checkout gave identical bytes (194,457 bytes, sha256
`79c7cf83…7ec3`); on-chain code hash `9CP3cAHg…GmyU`, which matches, and `contract_source_metadata`
names the image, the command and the commit. It was initialised with `nft_contract =
bearer.testnet` and a 0.01 NEAR loan deposit. The first run (below) was on a regular
`contracts/build.sh` build of the same commit (code hash `9UHt8QL5…HRET`); the account was then
redeployed in place with the reproducible build, run again, and locked.

**Locked**, with the owner's go-ahead: `CONFIRM_LOCK=bearer-lend.testnet pnpm spike:lend lock`
checked the deployed code hash against `contracts/res/lend.wasm`, then deleted the only key, a
full-access key ([tx](https://testnet.nearblocks.io/txns/Cia5mDdMobJJCPWUx6kgcAhuNDiYhBxBPukb1XW4ZFuX)). Afterwards three RPCs (rpc.testnet.near.org,
test.rpc.fastnear.com, archival-rpc.testnet.fastnear.com) reported 0 keys and the same code hash.
Report: [`testnet-lend-lock-2026-11-11T22-24-16.569Z.json`](../contracts/tests/spike/reports/testnet-lend-lock-2026-11-11T22-24-16.569Z.json).

`pnpm spike:lend run` on the reproducible build, just before locking, pledged three fresh vaults
of alice's for 0.1 NEAR, to be repaid with 0.105 NEAR. (A first attempt created the vaults, then
stopped: alice couldn't cover the gas reserved for the deposit call. bob sent her 0.5 NEAR and
`LEND_VAULTS=24,25,26` reused them.)

- **Repaid.** No. 0024 for a day. bob's `fund` naming another repayment was refused
  (`ERR_TERMS_CHANGED`); then bob funded it and alice's balance rose by exactly 0.1 NEAR
  ([tx](https://testnet.nearblocks.io/txns/AWvRDE73S6Yu1c8JSnU14arDDbE5xhVmAz7jKQb9KZXg)). alice breaking the pledged vault's
  seal was refused (`ERR_NOT_OWNER`), and so was bob taking it early (`ERR_NOT_DUE`). alice
  repaid ([tx](https://testnet.nearblocks.io/txns/Gp9hNSiPPakGMsgdZNetdjp4v2kECLsKsEa66Jfhj9v5)): the vault came back sealed
  with 0 signatures, and bob's balance rose by exactly 0.105 NEAR.
- **Foreclosed.** No. 0025 for 70 s. After the due date alice's repayment was refused
  (`ERR_PAST_DUE`) and bob took the vault
  ([tx](https://testnet.nearblocks.io/txns/5bG4HKRSUbgb24oEbdR4ee1HUPKZyq5T25wpJRw5FffK)). It arrived sealed with 0
  signatures; custody shows alice, then the lending contract, then bob; alice's balance rose by
  exactly her 0.01 NEAR deposit.
- **Taken back.** No. 0026 was pledged and taken back before anyone lent
  ([tx](https://testnet.nearblocks.io/txns/5h5fFpBGBvvtTgs8VzBs27aszf9LKHtesmCW2ZWafZdi)).

Pledging took 9.3 Tgas, funding 5.1, repaying 14.2, foreclosing 11.5 and taking back 11.5, one run
each. Report:
[`testnet-lend-2026-11-11T22-23-49.567Z.json`](../contracts/tests/spike/reports/testnet-lend-2026-11-11T22-23-49.567Z.json).

The first run, on the regular build, did the same with vaults No. 0021 (repaid,
[tx](https://testnet.nearblocks.io/txns/CuucQzSwChsvt4Q4hGGcCX6t9nx48Yvu7WjpFzQR1UFp)), No. 0022 (foreclosed,
[tx](https://testnet.nearblocks.io/txns/8HTjZHfHiTuTwQpVsLPpUXNywbPbqoJBAHQ1HHF5PVmB)) and No. 0023 (taken back), with the same
exact balance changes, the same refusals and 9.4, 5.2, 14.4 and 11.7 Tgas. Report:
[`testnet-lend-2026-11-11T18-06-39.294Z.json`](../contracts/tests/spike/reports/testnet-lend-2026-11-11T18-06-39.294Z.json).

```bash
cd contracts/tests
pnpm spike:lend setup
pnpm spike:lend run
```

## 2026-11-10 · Bearer links: sealed vaults sent as links, opened with no wallet

`pnpm spike:links` on `bearer.testnet`, with the parent test account, and the page at `/claim`
on a local build against testnet. Read back from the chains:

| Step | Result | Tx |
|---|---|---|
| The treasury, vault No. 0011 (opened, held by the parent), is funded | `takaba.testnet` withdrew 80,000 sats from opened vault No. 0006 through its wallet; confirmed in testnet4 block 160,394 | [d85f0245…](https://blockstream.info/testnet4/tx/d85f024546bb3c07cf683b90ea66dff708f549cd54e07fad2c29e1567187e87a) |
| 7 links are minted (vaults No. 0012 to No. 0018) | each: a sealed vault created by the parent, a fresh key's implicit account funded with 0.2 NEAR, the vault handed to it, 10,000 sats paid from the treasury (fee 282 sats each), the payments chained on unconfirmed change; all 7 confirmed in block 160,395 | e.g. [b2c73cc2…](https://blockstream.info/testnet4/tx/b2c73cc2698aa75d94a95413abab252ccc1a072f98041f71c68ad1a7d4df74a9) |
| Link 2 is opened in a browser with no wallet; the vault page treats it as the owner | the page signed `break_seal` + `withdraw_btc` in one NEAR transaction with the link's key: 46.4 Tgas, 0.0016 NEAR burnt, plus the 0.01 NEAR withdrawal deposit | [HDeV3xPn…](https://testnet.nearblocks.io/txns/HDeV3xPnpxn24NbcA3ja45hZyqty8wVbrPBmo3DZrZA) |
| The signed Bitcoin spend | 9,718 sats from No. 0012 back to the treasury, fee 282 sats; confirmed in testnet4 block 160,397 | [4c3191e9…](https://blockstream.info/testnet4/tx/4c3191e9c2c9177654dab2a7b43459ed5800040e41fa0279eae0e81f6a3d3519) |
| Vault No. 0010 is passed on as a new link twice, then sent to an account | custody: parent → link → new link → newer link → parent; still sealed, 0 signatures. Each earlier link then read "This link is empty" | |
| A pass-on is interrupted (T19) | the page reloaded mid-move, after the new link was funded and before vault No. 0019 moved; reopening the old link showed the same new link and finished the move. A mint stopped after creating its vault was finished by a plain rerun | |

Measured along the way: NEAR takes a call's gas up front at about ten times the base price (a 30
Tgas `nft_transfer` needed 0.031 NEAR available), and charges a transfer to an implicit account
about 0.0076 NEAR up front; both are refunded in part. The six links still sealed are kept,
owner-only, for judges. N = 1 for each flow.

## 2026-11-09 · Bitcoin that changed hands without a Bitcoin transaction, with real coins

On `bearer.testnet`, through the owner's own wallets on the live site:

| Step | Result | Tx |
|---|---|---|
| The owner funds sealed vault No. 0006 | 684,666 sats at `tb1qqtlw…g4g` (testnet4 block 160,224), 1 SOL, 0.001 ETH | [address](https://blockstream.info/testnet4/address/tb1qqtlwr0xlr8ex8qldu3nea5s2kc4ajzrsnd2g4g) |
| `finishr.testnet` creates vault No. 0009, "1st Son College Fund" | sealed, keys set | [7YMBr4VB…](https://testnet.nearblocks.io/txns/7YMBr4VBUJW99szKvjFg1aXJXeqF7RU1HTC2BnHSpQT8) |
| `finishr.testnet` hands sealed No. 0006 to `takaba.testnet` | one NEAR transaction, 4.2 Tgas. Nothing on Bitcoin: until the withdrawal below, which spends that same coin, the address held only that deposit (`def9e35c…:0`) | [H3XPWh2n…](https://testnet.nearblocks.io/txns/H3XPWh2n5cvDKaqKS8pY4kSCjXDCaPgG3fp6E8beJJYj) |
| `takaba.testnet` breaks the seal and asks for a Bitcoin withdrawal, in one transaction | events `vault_opened`, `withdrawal_requested` and `withdrawal_signed`; 17.2 Tgas | [3vEJFVpA…](https://testnet.nearblocks.io/txns/3vEJFVpAM5TQjNRz57mmFHsnHPs8QUi65SyQFR4tMpQQ) |
| The signed Bitcoin spend | 300,000 sats to No. 0009's `tb1qw7v4…tzct`, 384,384 sats change back to No. 0006, 282 sats fee. Confirmed in testnet4 block 160,228 | [6002c967…](https://blockstream.info/testnet4/tx/6002c967889d8185b4457837db9c44369b06af0208998cb445a64cea2b5e1e23) |
| `takaba.testnet` asks for a Solana withdrawal | 14.8 Tgas | [4dABcJcu…](https://testnet.nearblocks.io/txns/4dABcJcuWaHzzJA4Z2kaGLqR1qT1c4A9wgjW3bQEqekp) |
| The signed Solana transfer | 0.5 SOL to No. 0009's `2xrCWyaN…diuDW`, fee 5,000 lamports. Finalized in devnet slot 520,527,063 | [5FQ1wbWQ…](https://explorer.solana.com/tx/5FQ1wbWQrcLEpb4aqBgpCb3KC5D1UQvPR1aWFjaeEfLBW3eNqFQp2aLMxMKd4NwSeBy86sznnyDvAgoXe4T5XSqm?cluster=devnet) |

No. 0009 is now a sealed vault holding testnet Bitcoin and SOL, with 0 signatures. N = 1.

## 2026-11-09 · Every flow through browser wallets, including a funded withdrawal

The owner used the live site with two of their own testnet wallets. Read back from the chain:

| Step | Result | Tx |
|---|---|---|
| `finishr.testnet` schedules vault No. 0006 for `takaba.testnet`, cancellable | `deposit_for_schedule` (0.01 NEAR), then `nft_transfer_call` to `bearer-schedule.testnet`; event `scheduled` | [deposit](https://testnet.nearblocks.io/txns/3Kapx6YPAhsAp5HK7sWhQqFYWzE5RsaH8Q4kSEedGPCE), [schedule](https://testnet.nearblocks.io/txns/FcWrDXuxvEWdu7nxyVm3vcWvbGESDUtGKvYxspJ3QXUn) |
| `finishr.testnet` cancels it two minutes later | the vault came back sealed, and the 0.01 NEAR deposit with it; event `cancelled` | [HK2Si4jG…](https://testnet.nearblocks.io/txns/HK2Si4jGa4YBg4DbCUBxEBhXbg74wj68tfLwa8zGiBdf) |
| `takaba.testnet` buys vault No. 0005, listed by `finishr.testnet` at 2 NEAR | event `sold` (price 2 NEAR); the vault moved to the buyer, then the market paid `finishr.testnet` 2.01 NEAR, the price plus the listing deposit | [2wReQN8A…](https://testnet.nearblocks.io/txns/2wReQN8Ajer7Cx93KYFnZyxFncpo2KVQFBT3vTsxnmxm) |

| `takaba.testnet` hands vault No. 0005 back to `finishr.testnet` with `nft_transfer` | 3.8 Tgas; the vault arrived sealed with 0 signatures. Its custody log reads `finishr.testnet` → market → `takaba.testnet` → `finishr.testnet` | [ER7uyXcZ…](https://testnet.nearblocks.io/txns/ER7uyXcZiQsHnz7QoiAGepwx5gJKd4nYZasRHY1BwSxf) |

| `finishr.testnet` breaks the seal on vault No. 0005 and withdraws 0.0002 ETH to `0x9384…edda`, in one transaction | events `vault_opened`, `withdrawal_requested` and `withdrawal_signed`; 16.6 Tgas. The vault is opened, with 1 signature | [9ioTWzeb…](https://testnet.nearblocks.io/txns/9ioTWzebJRgkTaRLG9ZVNQzFKdyX9RSqkxMKwjN4UKwf) |
| The signed transaction on Base Sepolia | from the vault's address `0x9df2…6d4b` to `0x9384…edda`, 0.0002 ETH, nonce 0. Confirmed in block 56,685,109; fee 0.000000126 ETH. The vault's address then held 0.00029987 ETH | [0x1678…5017](https://sepolia.basescan.org/tx/0x167897cae482d693f5a321ec459c3204270efcd735d11bb5ff95c0ea0ab65017) |

Through a wallet, every flow is now done: creating, listing, buying, transferring, scheduling,
cancelling, breaking the seal and withdrawing. It's also the first funded withdrawal from the final
contract to a separate address.

The seller had no way to see the sale on the site, which is why the notifications bell and the
account page exist (docs/features/account.md).

## 2026-11-09 · Two signatures for one nonce on Base Sepolia (T10)

Vault No. 0001 on `bearer.testnet` (opened, held by bob's test account) got 0.0005 Base Sepolia
ETH from the owner. `BEARER_CONTRACT_ID=bearer.testnet pnpm spike:testnet same-nonce 1` then:

1. requested two `withdraw_evm` for nonce 0, paying the vault's own address 1,000 and 2,000 gwei
   (withdrawals 15 and 16, [signed](https://testnet.nearblocks.io/txns/45FpKwNt4KrjSLJiudXC94tEoFpupx6cMxKWHq5199Qj)
   [twice](https://testnet.nearblocks.io/txns/7bW2Nvxza4zZhMyMAb1eGkpLnESdvd6Ns3398TtNDahE)), as a
   retry after a timeout could leave them;
2. broadcast both at once. Base Sepolia accepted the first and confirmed it in block 56,635,535
   ([0xcda9…ed00](https://sepolia.basescan.org/tx/0xcda94fc2657424ccc34d972c4015e517f12a75bfaca0aeeeea52d7b89ffded00));
   it refused the second (`0xec7e7f86…8b60`, "replacement transaction underpriced");
3. 17 s later the second, read again from the contract's public view, was sent again: "nonce too
   low: next nonce 1, tx nonce 0". It can never confirm.

The vault's nonce went from 0 to 1, and its balance fell by the fee only (126,000,000,095 wei),
since it paid itself. N = 1. Report:
[`base-same-nonce-2026-11-09T18-29-49.254Z.json`](../contracts/tests/spike/reports/base-same-nonce-2026-11-09T18-29-49.254Z.json).

## 2026-11-09 · A sealed handover: time to final and cost

`BEARER_CONTRACT_ID=bearer.testnet pnpm spike:testnet handover 7 6` handed sealed vault No. 0007
between alice's and bob's test accounts six times with `nft_transfer`. N = 6:

- **Final after** a median 4.6 s (4.0–5.8 s), timed on a laptop from sending the signed
  transaction to the RPC answering with `wait_until: FINAL`. That includes the round trip to the
  RPC, so the chain itself is faster.
- **Gas** 3.97–4.04 Tgas each (it grows slightly as the custody log fills up), which is 0.0004 NEAR
  at testnet's gas price of 100,000,000 yoctoNEAR per gas.
- After every handover the vault was sealed with 0 signatures requested. Nothing moved on Bitcoin,
  Base or Solana, so there was no fee there.

Report: [`testnet-handover-2026-11-09T18-05-40.934Z.json`](../contracts/tests/spike/reports/testnet-handover-2026-11-09T18-05-40.934Z.json).

## 2026-11-09 · Scheduled handover, on the locked contract

`bearer-schedule.testnet` (faucet-created) runs `contracts/res/schedule.wasm`, the reproducible
build of `47b5d25`: two builds from a clean checkout gave identical bytes (sha256
`83c2ea97…a247`); on-chain code hash `9sLo27AU…JSkE`, which matches. It sells nothing: it holds a
sealed `bearer.testnet` vault until a date, then hands it to the recipient chosen at scheduling.
Locked the same day (S10): `CONFIRM_LOCK=bearer-schedule.testnet pnpm spike:schedule lock`
checked the code hash, then deleted its one full-access key
([tx](https://testnet.nearblocks.io/txns/6wAyfjD218s7DvCwuzK7nEtAdLDQK5eZujY3caDJRekx)). Afterwards
three RPCs (rpc.testnet.near.org, test.rpc.fastnear.com, archival-rpc.testnet.fastnear.com)
reported 0 keys and the same code hash. Report:
[`testnet-schedule-lock-2026-11-09T16-11-33.926Z.json`](../contracts/tests/spike/reports/testnet-schedule-lock-2026-11-09T16-11-33.926Z.json).

`pnpm spike:schedule run`:
- A cancellable schedule (No. 0008) was cancelled and the vault returned.
- An early release was refused (`ERR_TOO_EARLY`).
- Cancelling an irrevocable schedule was refused (`ERR_NOT_CANCELLABLE`).
- The giver breaking the seal on a scheduled vault was refused (`ERR_NOT_OWNER`).
- On the date, a third account released No. 0007 to bob ([tx](https://testnet.nearblocks.io/txns/76eGYPzRDspJi3YXLXVGU1zDnj8wcNF14kSz8Vu2HUpt)):
  - it arrived sealed with 0 signatures;
  - custody shows alice, then the schedule, then bob;
  - alice's balance rose by exactly the 0.01 NEAR deposit.
- No. 0002, scheduled for an unregistered name, stayed put on release (`recipient_missing`,
  [tx](https://testnet.nearblocks.io/txns/zaDjCK5w2x8MQG87vhQ3pL6VWdQPSymutSGDKL5NqUZ)), and went to that account once it existed
  ([tx](https://testnet.nearblocks.io/txns/9fVdTyuJWyabMsZMbe17p1t2wv2MqJYwMUmooxbFBisB)).

Release took 15.2 Tgas and scheduling 9.0–9.3 Tgas, one run each. Report:
[`testnet-schedule-2026-11-09T14-37-57.715Z.json`](../contracts/tests/spike/reports/testnet-schedule-2026-11-09T14-37-57.715Z.json).

An earlier attempt the same day also handed No. 0002 to bob and showed No. 0004 waiting for
`nobody.…` until that account was created; its script stopped on the expected failed account
check before saving a report, so it isn't counted as evidence.

## 2026-11-09 · First vaults created and listed through a browser wallet

The owner used their own testnet account, `finishr.testnet`, on https://bearer-near.vercel.app
(near-connect, testnet mode, against `bearer.testnet` and `bearer-market.testnet`). Read back from
the chain afterwards:

| Step | Result |
|---|---|
| Create | Two `create_vault` calls ([No. 0005](https://testnet.nearblocks.io/txns/J8a6kuCnezWVEQerAvJTkY1pnnGjabRm39ZgbRhTNJHo), [No. 0006](https://testnet.nearblocks.io/txns/76ZVYp3sHgJ6sduZ7zLz5RqWDSsRAqsVrHejZ5TeB1d9)). Both vaults sealed, with the signer's keys stored |
| List | `deposit_for_listing` (0.01 NEAR, [tx](https://testnet.nearblocks.io/txns/6EYwtNXGeJ8TLLMyZs6ExXDqEC6AvkxUj8PXaGFaBDPf)), then `nft_transfer_call` to the market at 2 NEAR ([tx](https://testnet.nearblocks.io/txns/8GBRkYobpx3JiQHkrgKjmMYWfKCYXfE5ocgS8i6u7mX1)), 1.8 s apart: the site asks the wallet for both in one request |
| After | Vault No. 0005 ("Obsidian") held by the market for `finishr.testnet`, sealed, 0 signatures, for sale at 2 NEAR |

This is the first time a human wallet, rather than a key-backed test account, signed Bearer
transactions through the site. Not yet done through a wallet: transfer, breaking the seal,
withdrawing, buying.

## 2026-11-09 · The attack lab's attacks, as real transactions on the locked contract

`pnpm spike:testnet attacks` sent each of the attack lab's five attacks to `bearer.testnet` from
the test accounts, with the normal deposits and 100 Tgas so that each one reaches the check it
targets. Vault No. 0001 is opened and bob's; No. 0004 is sealed and bob's (bought on the market);
alice held both before him.

| Attack | Sent by | Answer | Tx |
|---|---|---|---|
| Former owner withdraws: `withdraw_evm(vault 1)` | alice | `ERR_NOT_OWNER` | [F9X8pHP1…](https://testnet.nearblocks.io/txns/F9X8pHP1m2dKZq1JqZixnC9uao9gLL9YusifzEeo8RHz) |
| Former owner breaks the seal: `break_seal(vault 4)` | alice | `ERR_NOT_OWNER` | [2BQmo5kJ…](https://testnet.nearblocks.io/txns/2BQmo5kJmdRxMyaRUbT8zvT56jGMsh3ZZCCexqCPA6Zm) |
| Transfer an opened vault: `nft_transfer(vault 1)` | bob | `ERR_VAULT_OPENED` | [6GutSDN8…](https://testnet.nearblocks.io/txns/6GutSDN8MNpS4vq1FGAHeusLehLSpgz7aS4f9VUpA7Ed) |
| Withdraw from a sealed vault: `withdraw_evm(vault 4)` | bob | `ERR_VAULT_SEALED` | [44XdgiB2…](https://testnet.nearblocks.io/txns/44XdgiB2NDJYBrh5mx2PJZd5Z3hRfJR5gVPhXWFMKPP8) |
| Ask for a raw signature: `sign(32 bytes)` | bob | `MethodNotFound` | [4FA4AK5p…](https://testnet.nearblocks.io/txns/4FA4AK5psEtSx1h8fW2P5DRM43HV5AnWYwMmhi88QLHv) |

None of the transactions has a receipt on `v1.signer-prod.testnet`, and both vaults' owners,
seals and signature counts are unchanged afterwards. 1.4–2.3 Tgas each. Report:
[`testnet-attacks-2026-11-09T12-34-55.181Z.json`](../contracts/tests/spike/reports/testnet-attacks-2026-11-09T12-34-55.181Z.json).
The site's attack lab on testnet re-reads these five transactions from FastNEAR's archival RPC in
the visitor's browser (regular nodes forget transactions after a few epochs), so the refusals it
shows are the chain's, not a copy.

## 2026-11-09 · The market's first sale, on the locked contract

`bearer-market.testnet` (faucet-created) runs `contracts/res/market.wasm`, the reproducible build of
`579df21`: two builds from a clean checkout gave identical bytes (sha256 `641ce46c…71ce`); on-chain
code hash `7joKh4WS…qt7P`, which matches. It was initialised with `nft_contract = bearer.testnet` and
a 0.01 NEAR listing deposit ([tx](https://testnet.nearblocks.io/txns/WoVQHNTwGGRzMUqPdcNrh8QzdMikeVneAaDN1Zt3JHZ)).
It was locked after the sale (below), so nothing about it can change.

| Step | Result |
|---|---|
| Listing deposit | alice, 0.01 NEAR ([tx](https://testnet.nearblocks.io/txns/8j5C1Xiw3NUHAZABBJnaLTqzAYkkDtwLDuFdnt6rh4uT)) |
| List | alice sent vault No. 0004 (sealed) with `nft_transfer_call`, price 0.1 NEAR: 8.9 Tgas, events `nft_transfer`, `listed`, no failed receipts ([tx](https://testnet.nearblocks.io/txns/75Gdpx1BKNyi2qWGn7XuGVmQ9yH1mkYi3K3B4QRPoGk8)) |
| Buy | bob attached 0.1 NEAR: 11.5 Tgas, events `nft_transfer`, `sold`, no failed receipts ([tx](https://testnet.nearblocks.io/txns/GCuy9zAFHGeN8ZsjgvUyaF8Uzz4xvW4UvNessKMMYv6F)) |
| After | Vault No. 0004: owner bob, sealed, 0 signatures; custody alice → market → bob; no listing left |
| Seller paid | alice's balance rose by exactly 0.11 NEAR (price + deposit), read once pending receipts had landed; she signed nothing in between |

One run each (N = 1). Report:
[`testnet-market-sale-2026-11-09T12-21-46.716Z.json`](../contracts/tests/spike/reports/testnet-market-sale-2026-11-09T12-21-46.716Z.json).
The script first recorded a "final after" time that also included waiting for alice's balance to
settle, so it measured nothing useful; it was removed from the report and the script now times the
purchase to finality only.

```bash
cd contracts/tests
pnpm spike:market setup
pnpm spike:market sale 4 0.1
```

**Locked**, with the owner's go-ahead: `CONFIRM_LOCK=bearer-market.testnet pnpm spike:market lock`
checked the deployed code hash against `contracts/res/market.wasm`, then deleted the only key, a
full-access key ([tx](https://testnet.nearblocks.io/txns/G8t9cc9xKa7ymc84hCtk8xeRG2JKBao8auFLKLg1SHVK)). `view_access_key_list` returns no keys on both
`rpc.testnet.near.org` and `test.rpc.fastnear.com`. Report:
[`testnet-market-lock-2026-11-09T13-01-47.736Z.json`](../contracts/tests/spike/reports/testnet-market-lock-2026-11-09T13-01-47.736Z.json).

## 2026-11-09 · `bearer.testnet` locked

With the owner's go-ahead, `CONFIRM_LOCK=bearer.testnet BEARER_CONTRACT_ID=bearer.testnet
BEARER_WASM=../res/bearer.wasm pnpm spike:testnet lock` checked that the deployed code hash was
the reproducible build's (`PEsHBVDK…Vq1S`), then deleted the account's only access key, a
full-access key, in one transaction ([tx](https://testnet.nearblocks.io/txns/J87dPH7D1LG7PLwvyzqwFbBKMsQ7pAd7Nxfn1DrvsaVT)).
Afterwards `view_access_key_list` returns no keys, read from both `test.rpc.fastnear.com` and
`rpc.testnet.near.org`; the code hash, settings, `base_uri` and the four vaults are unchanged.
Nobody can change the code, settings or `base_uri` again, or move the account's NEAR. Report:
[`testnet-lock-2026-11-09T11-42-33.968Z.json`](../contracts/tests/spike/reports/testnet-lock-2026-11-09T11-42-33.968Z.json).

The hosted site now reads this contract; its measured runs and landed withdrawals stay labelled as
the spike contract's.

## 2026-11-09 · `bearer.testnet`: the final contract, reproducibly built, deployed and checked

`bearer.testnet` was created through NEAR's testnet faucet service (10 NEAR), initialised with
the spike's settings and `base_uri` `https://bearer-near.vercel.app/nft` (each token's media is
the site's live image of its seal), then redeployed in place with the reproducible build:

| | |
|---|---|
| Source | commit [`71f194e`](https://github.com/successaje/bearer/tree/71f194ec6a5ade7fd8f3bc37b30b11c47981652d), `contracts/bearer` |
| Build | `cargo near build reproducible-wasm --manifest-path contracts/bearer/Cargo.toml` (cargo-near 0.22.0) in `sourcescan/cargo-near:0.22.0-rust-1.98.1@sha256:90cf2abe…cb8a` |
| Output | `contracts/res/bearer.wasm`, 344,850 bytes, sha256 `05b2750673387a0328157935c7238cc810016bb081a1bf639782a50e59248619` |
| Rebuilt | twice, each from a fresh clone in a fresh container: identical bytes |
| On chain | code hash `PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S` = base58(sha256(wasm)); `contract_source_metadata` names the image, command, commit and standards (NEP-171, 177, 181, 297, 330) |

Locked afterwards (above). Same signer
(`v1.signer-prod.testnet` 3.18.0) and RPC as the spike; same test accounts. Checks on the
reproducible build:

| Check | Result |
|---|---|
| Keys at creation | Vault No. 0003: keys visible 5.9 s after submitting (N = 1), 25.3 Tgas ([tx](https://testnet.nearblocks.io/txns/FDWrG7iFQDVAj8gLU63LJttfSgVFVESy8o9headRkVKU)) |
| Parity | All three stored keys equal the signer's own `derived_public_key`; the stored Base address equals viem's |
| Base, through the contract | 5 of 5 signed, **median 7.6 s** (N = 5, range 6.9–8.6 s). Each recovers to the vault on chain 84532, nonces 0–4. 14.4 Tgas each, 16.6 with `break_seal`. Not broadcast: the vault's Base address holds no ETH |
| Ed25519, called directly | 5 of 5 verify, **median 7.5 s** (N = 5, range 6.9–8.2 s), 8.5 Tgas each |
| Gas floor | 40 Tgas refused with `ERR_GAS` (panic messages survive this build); 44 Tgas stored the keys of vault No. 0004 ([tx](https://testnet.nearblocks.io/txns/FxzNc9taGhXY1nJH3ZVZqanQmqgfDHi1DqvZEzLkVhB3)) |
| Bitcoin, joined signatures | Vault No. 0001: 1–4 inputs signed in 7.4–8.2 s (one run each), 14.9–42.4 Tgas, callback 2.7–4.3 Tgas; every spend checked with bitcoinjs-lib. Made-up inputs, never broadcast |
| Solana | Vault No. 0001: signed in 7.7 s (N = 1), 14.6 Tgas, checked with `@solana/web3.js`; devnet's simulation stops at `AccountNotFound` because the vault holds no SOL |

```bash
cd contracts/tests
BEARER_CONTRACT_ID=bearer.testnet BEARER_WASM=../res/bearer.wasm pnpm spike:testnet redeploy
BEARER_CONTRACT_ID=bearer.testnet pnpm spike:testnet run
```

Raw numbers:
[`testnet-sign-2026-11-09T11-36-50.011Z.json`](../contracts/tests/spike/reports/testnet-sign-2026-11-09T11-36-50.011Z.json),
[`testnet-btc-joined-2026-11-09T11-39-24.300Z.json`](../contracts/tests/spike/reports/testnet-btc-joined-2026-11-09T11-39-24.300Z.json),
[`testnet-sol-withdraw-2026-11-09T11-39-37.556Z.json`](../contracts/tests/spike/reports/testnet-sol-withdraw-2026-11-09T11-39-37.556Z.json).
The same checks passed earlier that day on the first deploy, the `build.sh` wasm (code hash
`BwzhMbAg…RMLG`, empty `build_info`), which made vaults No. 0001 and 0002:
[`testnet-sign-2026-11-09T09-00-46.070Z.json`](../contracts/tests/spike/reports/testnet-sign-2026-11-09T09-00-46.070Z.json),
[`testnet-btc-joined-2026-11-09T09-03-48.362Z.json`](../contracts/tests/spike/reports/testnet-btc-joined-2026-11-09T09-03-48.362Z.json),
[`testnet-sol-withdraw-2026-11-09T09-04-10.188Z.json`](../contracts/tests/spike/reports/testnet-sol-withdraw-2026-11-09T09-04-10.188Z.json).

Withdrawals land on other chains only once these vaults' addresses hold funds.

## 2026-11-09 · First Solana withdrawal broadcast from an opened vault

After the human funded vault No. 0002's Solana address with 0.5 devnet SOL, `pnpm spike:testnet
sol-withdraw 2` signed a new withdrawal and broadcast it:

| | |
|---|---|
| Withdrawal | `withdraw_sol` by `bob.` on vault No. 0002 (opened): 1,000 lamports from the vault to itself, with a fresh finalized blockhash |
| Signed after | 7.7 s from submitting, through NEAR's MPC Ed25519 domain; checked in the callback with `env::ed25519_verify` (N = 1) ([NEAR tx](https://testnet.nearblocks.io/txns/7K7pbrjU9h7vXZHzuJkjTgVoga53NvMrFnjgAsFW3bBt)) |
| Gas | 14.7 Tgas for the whole transaction |
| Checked before broadcast | `@solana/web3.js`: signature valid, the vault pays the fee, exactly one instruction |
| Transaction | **[`jQCk6nNL…grmt`](https://explorer.solana.com/tx/jQCk6nNLGvbAfkrxGizGhvqiUpnUZeA4b58tU3SEFdNA3La2g5PqTY6uod3zWMJk7yB9wfvZebVzFa73oEdgrmt?cluster=devnet)** on Solana devnet |
| Result | **Finalized** in slot 520,280,234 (2026-11-09 05:43 UTC), no error. One system transfer, the vault the only signer, fee 5,000 lamports. Devnet reported it finalized 1.4 s after `sendTransaction` (N = 1, polled every second) |

Read back with `getTransaction` at `finalized` commitment, independently of the script. With this,
withdrawals from opened vaults have landed on all three chains: Base, Bitcoin and Solana. Raw
numbers: [`testnet-sol-withdraw-2026-11-09T05-43-03.639Z.json`](../contracts/tests/spike/reports/testnet-sol-withdraw-2026-11-09T05-43-03.639Z.json).

## 2026-11-08 · First Bitcoin withdrawal from an opened vault

The full Bitcoin story on testnet4, run by `pnpm spike:testnet btc-withdraw 4` as soon as the
human's deposit confirmed:

1. Vault No. 0004, sealed and held by `alice.`, received 0.00265715 tBTC
   ([funding tx](https://mempool.space/testnet4/tx/408c696c0f5b892b03500e08905fca15657fa12d457aa157108212331a2994aa),
   confirmed in block 159,945).
2. `alice.` transferred the vault to `bob.`
   ([NEAR tx](https://testnet.nearblocks.io/txns/BdKaeEoa14LRBG2W9YXAPEZVwVihUTMiQSUHusWTiHjk)). Nothing
   moved on Bitcoin.
3. `bob.` broke the seal and withdrew in **one NEAR transaction**
   ([NEAR tx](https://testnet.nearblocks.io/txns/hVm36gP4mzWCETMMtuXEg33hGCnuj1aAdrzxeF9iW9F)): one coin in,
   132,716 sats to the destination (the vault's own address, for this test) and 132,717 sats change
   back to the vault, fee 282 sats (2 sat/vB, 141 vB). NEAR's MPC signed it 6.5 s after submitting
   (N = 1); 17.4 Tgas for the whole transaction.
4. bitcoinjs-lib verified the spend; Blockstream's Esplora accepted the broadcast:
   **[`ce01f9ff…58b6`](https://mempool.space/testnet4/tx/ce01f9fffdf0f362641a4f6882257295ae63de6146c5a3478704ef809bf958b6)**
   ([alt](https://blockstream.info/testnet4/tx/ce01f9fffdf0f362641a4f6882257295ae63de6146c5a3478704ef809bf958b6)).
5. **Confirmed** in testnet4 block 159,948 (2026-11-08 23:49 UTC).

This meets D3's checkpoint in brief 7.2: a real Bitcoin withdrawal signed and broadcast. Raw
numbers: [`testnet-btc-withdraw-2026-11-08T23-32-00.077Z.json`](../contracts/tests/spike/reports/testnet-btc-withdraw-2026-11-08T23-32-00.077Z.json).

## 2026-11-08 · Solana: a withdrawal signed through the contract

`withdraw_sol` on vault No. 0002 (opened, held by `bob.`), with a fresh devnet blockhash: a
1,000-lamport transfer from the vault to itself. NEAR's MPC signed it with its Ed25519 domain and
the callback checked the signature with `env::ed25519_verify` (N = 1).

| | |
|---|---|
| Signed after | 8.3 s from submitting ([tx](https://testnet.nearblocks.io/txns/AWiMXRvuX3sRdVEmbcQ76TfEJahjuRE3yZssj26hpsvu)) |
| Gas | 14.8 Tgas for the whole transaction |
| Checked | `@solana/web3.js`: signature valid, the vault pays the fee, exactly one transfer |
| Devnet simulation (`sigVerify: true`) | Passed signature checks; stopped at `AccountNotFound` because the vault holds no SOL yet |

Devnet's RPC airdrop is closed ("Request test SOL at https://faucet.solana.com"), so funding
needed the human. **Funded and done** (see "First Solana withdrawal" above): once
`Dgx8782F7YJYYYYsKuk1uhdyPbvnu2DNRFrfKKGKgUKn` holds devnet SOL,

```bash
cd contracts/tests && pnpm spike:testnet sol-withdraw 2
```

signs a new withdrawal and broadcasts it. Raw numbers:
[`testnet-sol-withdraw-2026-11-08T22-51-57.356Z.json`](../contracts/tests/spike/reports/testnet-sol-withdraw-2026-11-08T22-51-57.356Z.json).

## 2026-11-08 · Bitcoin: joined signatures on the real signer (spike 1, Bitcoin part)

`withdraw_btc` asks for one signature per input and joins the requests with `Promise::and` into a
single callback, which checks every signature against the vault's key before assembling the
transaction. Run on vault No. 0002 (opened, held by `bob.`) against `v1.signer-prod.testnet`
3.18.0, one request per input count (N = 1 each). The inputs were made up: the contract can't see
UTXOs, so the signer is exercised exactly as for real coins, and these transactions are never
broadcast. Each signed spend was checked with bitcoinjs-lib (every BIP143 sighash) and noble
(every DER signature, low S).

| Inputs | Signed after | Whole transaction | Callback | Spend size | NEAR tx |
|---|---|---|---|---|---|
| 1 | 8.4 s | 15.1 Tgas | 2.8 Tgas | 141 vB | [6sgH…DfBUg](https://testnet.nearblocks.io/txns/6sgHQHE1ZF7oyANs12vo51ZjBKAwbft4ZLdSod8DfBUg) |
| 2 | 6.6 s | 24.2 Tgas | 3.3 Tgas | 209 vB | [ERyC…ivbsDp](https://testnet.nearblocks.io/txns/ERyCn7csjhWSHAFGW4e7R1628K9SkQxPCSsa6PivbsDp) |
| 3 | 7.8 s | 33.4 Tgas | 3.9 Tgas | 277 vB | [CcfM…AhHWJ](https://testnet.nearblocks.io/txns/CcfMaWKDeUKCw2HYQ9Ku7yFU8gw5KHuSNkgTkidAhHWJ) |
| 4 | 7.1 s | 42.6 Tgas | 4.4 Tgas | 345 vB | [36qY…dkE3g](https://testnet.nearblocks.io/txns/36qY45goGQa5ugznPh9ixF2ENVLshfY9ZnYcG23dkE3g) |

Each extra input adds about 9.2 Tgas (the signer's `sign` 4.2 + 3.4 on resume, plus the contract's
share). Four inputs use 42.6 of the 300 Tgas a transaction may carry, so `max_btc_inputs` stays at
4 with plenty of room; `GAS_FOR_BTC_CALLBACK` (30 Tgas) covers the measured 4.4 several times over.
Raw numbers: [`testnet-btc-joined-2026-11-08T22-26-24.540Z.json`](../contracts/tests/spike/reports/testnet-btc-joined-2026-11-08T22-26-24.540Z.json).

**Funded and done** (see "First Bitcoin withdrawal" above). Vault No. 0004 was sealed and held by `alice.`; its Bitcoin address,
`tb1qf6fqncrezc8qu8lpg5pqqssv3jaxkxkpjkxqjp`, was checked three ways (contract, signer's derived
key, bitcoinjs-lib). Once it holds confirmed testnet4 coins:

```bash
cd contracts/tests && pnpm spike:testnet btc-withdraw 4
```

transfers it to `bob.`, has bob break the seal and withdraw in one NEAR transaction, verifies the
spend and broadcasts it. `mempool.space` didn't answer from this machine, so the script uses
Blockstream's testnet4 Esplora API (`ESPLORA_API` to change it).

## 2026-11-08 · First Base withdrawal broadcast from an opened vault

Vault No. 0002 on `v3a.bearer-1108-ffb3.testnet` was opened by `bob.bearer-1108-ffb3.testnet`, and
its withdrawal #0 was signed by NEAR's MPC network (section below). After the human funded the
vault's Base address with 0.0001 ETH, the stored transaction was read from the contract's public
`withdrawals` view, checked to recover to the vault's address, and broadcast:

| | |
|---|---|
| Transaction | [`0xb347…20e3`](https://sepolia.basescan.org/tx/0xb347d755df6105ef2deb58158533f31fa5687586992308ee2fed0e4622ee20e3) on Base Sepolia, block 56,270,095 |
| From → to | `0xc1ABcBdD132e2D965772351FA1193688Db162939` (the vault) → itself, 0.000001 ETH |
| Result | Success, 21,000 gas, nonce 0 → the vault's nonce is now 1 |
| Receipt | 2.0 s after `eth_sendRawTransaction` (N = 1) |

```bash
cd contracts/tests && pnpm spike:testnet broadcast 2 0
```

This meets D2's acceptance in brief 7.2: one real Base withdrawal from an opened vault. The vault
still holds signed transactions for nonces 1–4, which anyone can broadcast in order.

## 2026-11-08 · Signing on testnet (brief 7.3, spikes 1, 4 and 5)

**Setup.** Contract `v3a.bearer-1108-ffb3.testnet` (spike account, not locked), the real MPC signer
`v1.signer-prod.testnet`, RPC `https://test.rpc.fastnear.com`. Accounts `alice.` and
`bob.bearer-1108-ffb3.testnet` play the sender and recipient. Script:
[`contracts/tests/spike/testnet-sign.ts`](../contracts/tests/spike/testnet-sign.ts); raw numbers:
[`testnet-sign-2026-11-08T21-40-03.590Z.json`](../contracts/tests/spike/reports/testnet-sign-2026-11-08T21-40-03.590Z.json).

```bash
cd contracts/tests
pnpm spike:testnet setup    # subaccounts, deploy, init (skips what exists)
pnpm spike:testnet run      # create, transfer, 5 × break/withdraw, 5 × Ed25519
pnpm spike:testnet gas-floor
```

### Results

| Check | Result |
|---|---|
| Signer pointers (brief 4.2) | `version` 3.18.0. Domain 0 is secp256k1 (CaitSith), domain 1 Ed25519 (Frost). `derived_public_key({path, predecessor, domain_id})` and `sign({request: {path, payload_v2, domain_id}})` take the shapes the contract sends. |
| **Spike 4:** keys at creation | `create_vault` fetched all three derived keys by cross-contract call. Keys visible 6.5 s after submitting (N = 1). Whole transaction 24.2 Tgas; each `derived_public_key` 5.29–5.37 Tgas; `on_derived_keys` 2.03 Tgas; `create_vault` itself 4.69 Tgas. Storage: 1,060 bytes for a vault with a 32-byte name and one custody entry. [tx](https://testnet.nearblocks.io/txns/HVMgfMrjDH5QPycMKYt4BmiLFdSSvWzf87LT3N2kJ5Kn) |
| **Spike 5:** parity | The stored Bitcoin, Base and Solana keys equal the signer's own `derived_public_key(contract, path)` for all three. The stored `evm_address` equals viem's address for the stored key. |
| **Spike 1:** domain 0 through the contract | 5 of 5 `withdraw_evm` requests signed. Run 1 sent `break_seal` and `withdraw_evm` as two actions in one transaction. **Median 7.7 s** from submitting to the signed transaction showing in `withdrawals` (N = 5, range 7.4–8.4 s). Every signed transaction recovers to the vault's address, on chain 84532, type 2, nonces 0–4. Gas per withdrawal 14.5 Tgas (16.7 with `break_seal`): contract 3.0, signer `sign` 4.27 + 3.46 on resume, `on_evm_signed` 2.5. |
| **Spike 1:** domain 1, called directly | 5 of 5 Ed25519 signatures verify against `derived_public_key(alice, path, 1)`. **Median 8.0 s** to the final outcome (N = 5, range 7.4–8.1 s). 8.5 Tgas each. |
| Base Sepolia accepts the format | `eth_sendRawTransaction` with run 1's transaction was refused only for balance: `insufficient funds for gas * price + value: have 0 want 43000000000000`. So the encoding and signature parse, and the sender recovers as the vault. |
| **Spike 3**, protocol level | `break_seal` + `withdraw_evm` in one transaction works and is atomic in the sandbox test. Wallet support through near-connect is not tested yet. |

Latency is measured by polling the RPC every 500 ms, so each figure includes up to half a second
of polling. An earlier, aborted run through `rpc.testnet.near.org` took 16.2–16.8 s for the same
step before that endpoint rate-limited it (HTTP 429); no report was saved from it.

### What changed because of it

- `GAS_FOR_DERIVED_KEY` went from 5 to 8 Tgas: the real signer burns more than 5, and the first run
  only worked because spare gas was shared out.
- `create_vault` now refuses less than 44 Tgas with `ERR_GAS`, so a wallet can't mint a vault whose
  key requests run short. Checked on testnet after redeploying: 40 Tgas refused, 44 Tgas stored the
  keys ([tx](https://testnet.nearblocks.io/txns/62WxydYMo6shiAwGfgH4C86e5Yn2547A71j7nNAWDi4i)).
  Sandbox test `create_vault_requires_gas_for_keys`.
- The SDK's testnet adapter must attach at least 44 Tgas to `create_vault` and 50 Tgas to each
  `withdraw_evm`.

### Still open from 7.3

- ~~**Spike 1, Bitcoin part**~~: done (joined signatures, above).
- ~~**Spike 2**~~: decided against omni-transaction; Bitcoin is hand-rolled like EVM (docs/DECISIONS.md).
- **Spike 3** through real wallets (near-connect).
- **Spike 5** against chainsig.js: compared with the signer's view here; the chainsig.js check
  comes with the SDK's `deriveAddresses`.
- ~~**Spike 6, faucets**~~: Base Sepolia ETH, testnet4 BTC and devnet SOL were all funded by the
  human, and each chain has a confirmed withdrawal (above).
