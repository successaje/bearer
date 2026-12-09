---
NEP: not assigned (draft, not yet submitted)
Title: Sealed Transferable Token
Authors: Bearer (bearervault.xyz)
Status: Draft
Type: Standards Track
Category: Contract
Version: 1.0.0
Requires: 171, 177, 181, 297
---

# Sealed Transferable Token

The document integrators read instead of Bearer's code: what a sealed token is, the one rule it
keeps, the calls and events that show it, and how a receiver checks one before accepting it.
Version 1.0.0 describes the build locked on `bearer.testnet` exactly, so that contract conforms as
deployed: nothing here asks it for a method or event it doesn't have. The same rules, written as a
standard for any contract in NEAR's NEP template, are submitted to NEAR as a draft NEP:
[near/NEPs#671](https://github.com/near/NEPs/pull/671), discussed in
[#670](https://github.com/near/NEPs/discussions/670) (a copy: [NEP_DRAFT.md](NEP_DRAFT.md)).

## Summary

A sealed transferable token is an NEP-171 token that controls assets through a signing path, here
NEAR Chain Signatures, under one rule: **it can change hands only while sealed, and it can request
signatures only once opened**. Opening is one-way. While sealed, the token's count of signature
requests is zero, so a receiver who reads `sealed` and `0` from the contract knows no earlier holder
can have a signature that moves what it controls.

## Motivation

A key can be copied. Anyone who passes on a wallet, a seed phrase or a pre-funded account could
have kept a copy, or a signed transaction, and the receiver can't tell. NEAR Chain Signatures lets a
contract control addresses on other chains, so the control can belong to a token instead of a key:
whoever holds the token can have the contract sign. That alone doesn't help the receiver, because
an earlier holder could have had a signature made and kept it. The seal closes that gap. Signing and
transferring exclude each other, and the contract counts every signature it requests, so "sealed,
0 signatures" is a fact any receiver can read for themselves, from one view call, with no
trust in the sender.

## Specification

The key words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

### Terms

- **Token:** an NEP-171 token. Bearer calls it a vault.
- **Holder:** the token's `owner_id` under NEP-171.
- **Signature request:** a call the contract makes to a signer (Bearer: NEAR's MPC signer,
  `v1.signer-prod.testnet`, method `sign`) for a payload that moves assets the token controls.

### States

```
          create                break_seal (holder, 1 yoctoNEAR)
   ──────────────►  Sealed  ──────────────────────────────────────►  Opened { at_ns, by }
                    │    ▲                                                │
     transfers: yes │    │                                                │ transfers: never
     signatures: no └────┘                                                │ signatures: holder only
                                                                          ▼  (terminal)
```

A token is `Sealed` from the moment it's minted. `Opened` is terminal: no call leaves it.

### Rules

A conforming contract MUST keep all of these, on every code path:

1. **One-way seal.** `state` only ever changes from `Sealed` to `Opened`.
2. **Transfers need the seal.** Every change of holder observes `state == Sealed`: `nft_transfer`,
   `nft_transfer_call`, and the return of a token in `nft_resolve_transfer`. If the receiver opened
   the token during `nft_on_transfer`, the token stays with the receiver, even if it asked to send
   it back.
3. **Signatures need the holder and an open token.** Every signature request is made by a method
   that observed `state == Opened` and `predecessor == holder`.
4. **The count is honest.** `signatures_requested` is 0 whenever `state == Sealed`, and goes up by
   exactly the number of signature requests the contract makes.
5. **No approvals.** The contract MUST NOT implement NEP-178, and MUST refuse a transfer that
   carries an `approval_id`. An approved account could move the token without the holder.
6. **Paths belong to the contract.** Signing paths are built by the contract from the token ID and a
   fixed chain tag, are unique per token and chain, and never come from caller input.
7. **Payloads belong to the contract.** The contract builds every payload it asks to have signed
   from typed parameters. It MUST NOT sign bytes a caller supplies.
8. **No one above the rules.** No owner, admin, pause, upgrade or raw-sign method.

Rule 8 is only worth something if nobody can replace the code. A conforming deployment MUST have no
access keys on the contract account, and SHOULD publish a reproducible build whose code hash
matches the deployed code.

### Interface

**Standards.** NEP-171 (core), NEP-177 (metadata), NEP-181 (enumeration), NEP-297 (events), and
NEP-330 (source metadata) SHOULD be implemented.

**Change methods.**

```ts
// Opens the token, forever. Caller: the holder. Deposit: exactly 1 yoctoNEAR, so a function-call
// access key can't do it silently. Requests no signature itself.
// Fails: ERR_NOT_OWNER, ERR_ALREADY_OPENED.
function break_seal(token_id: string): void;
```

Withdrawal methods are implementation-specific, as long as they keep rules 3, 4, 6 and 7. Bearer's
are `withdraw_btc`, `withdraw_evm` and `withdraw_sol`; each fails with `ERR_VAULT_SEALED` on a
sealed token, and `ERR_NOT_OWNER` for anyone but the holder.

**The view.** One call returns both facts a receiver needs, read from the same block:

```ts
function vault(token_id: string): VaultView | null;

interface VaultView {
  token_id: string;
  owner_id: string;                 // the holder, as nft_token reports it
  state:
    | { kind: "sealed" }
    | { kind: "opened"; at_ns: string; by: string };   // U64 as a string; who opened it
  signatures_requested: number;     // u32; 0 while sealed (rule 4)
  // Implementation-specific fields MAY follow. Bearer's: withdrawal_count, keys, btc_address,
  // evm_address, sol_address, paths, custody (the last 16 holders), created_at_ns, name, finish.
}
```

`null` means there's no such token.

**Metadata hints.** These are for wallets, not for the check:

- NEP-177 `extra` SHOULD be the JSON string `{"state":"sealed"}`, rewritten to
  `{"state":"opened"}` by `break_seal`.
- NEP-177 `media` SHOULD be an image of the current state, so a wallet that shows the token's
  picture shows its seal. Bearer's is `{base_uri}/{token_id}.svg`, an SVG that reads the chain on
  each request (cached 30 seconds).

### Events

Every log is an NEP-297 `EVENT_JSON:` line, and `data` is an array with one object.

**Changes of holder** come from NEP-171 (`"standard": "nep171", "version": "1.0.0"`): `nft_mint` at
creation, and `nft_transfer` on every change of holder, including a token returned in
`nft_resolve_transfer`.

**The seal and signatures** come under `"standard": "bearer", "version": "3.0.0"`:

| Event | `data[0]` | When |
|---|---|---|
| `vault_created` | `token_id`, `owner_id` | With `nft_mint`. The token is sealed; sealing *is* minting, so there's no separate seal event |
| `vault_opened` | `token_id`, `by`, `at_ns` | `break_seal` |
| `withdrawal_requested` | `token_id`, `index`, `chain`, and `payload_hash` (one) or `payload_hashes` (Bitcoin: one per input) | Each request; `signatures_requested` went up by the number of hashes |
| `withdrawal_signed` | `token_id`, `index` | The signer answered and every signature was verified against the token's key |
| `withdrawal_failed` | `token_id`, `index`, `error` | The signer failed, or answered for the wrong key; the token stays opened and can retry |
| `keys_set`, `keys_failed` | `token_id` | Implementation-specific: Bearer reads the token's derived public keys after minting |

For example, from `break_seal` on token 6:

```
EVENT_JSON:{"standard":"bearer","version":"3.0.0","event":"vault_opened","data":[{"token_id":"6","by":"bob.testnet","at_ns":"1796428800000000000"}]}
```

An indexer can follow a token's whole life from these two standards: minted sealed, passed on
(`nft_transfer`), opened once (`vault_opened`), then signed for (`withdrawal_*`). An
`nft_transfer` after `vault_opened` for the same token would break rule 2; on a conforming contract
there is none.

### The receiver's check

Before accepting a token, read at one block (`finality: "final"`, or a pinned `block_id`):

1. **The contract can't change.** `view_access_key_list` on the contract account is empty, and its
   `code_hash` (`view_account`) equals the published reproducible build.
2. **The token is a clean seal.** `vault(token_id)` returns `state.kind == "sealed"` and
   `signatures_requested == 0`.
3. **It's the token you expect, from whom you expect.** `owner_id` is the sender before, and you
   after, once the transaction that moved it has finished. During an `nft_transfer_call`, the
   receiver shows as `owner_id` for a block or two even if the token is then sent back
   ([internal audit](AUDIT_INTERNAL.md) A1). So before paying on the strength of step 3, confirm the
   transfer's transaction has executed in full (every receipt, `nft_resolve_transfer` included), or
   ask the sender to use plain `nft_transfer`, which has no return path.

If all three hold, no one who held the token before you can sign for what it controls: no signature
exists for it, and none can be requested until you open it. The check is ready-made in three forms:
the SDK's `checkSeal`, `GET https://bearervault.xyz/api/seal/<id>` (JSON, CORS open), and the MCP
server's `check_vault` tool ([seal check](features/seal-check.md)).

**What the check doesn't tell you:**

- **What's inside.** Balances live on other chains and are observed from their public data, not
  stated by the contract.
- **Whether you'll be paid.** A seal proves what you receive, not that a counterparty pays for it.
  Escrow and NEAR Intents settlement are separate contracts.
- **Who else has a link.** A Bearer link is the key of an account that holds the token. Whoever sees
  the link can take the token first, like cash.
- **The coins' history.** The seal proves no pre-signed withdrawal exists, not that the coins have no
  past.

## Reference implementation

- **Contract:** [`contracts/bearer`](../contracts/bearer/), at commit `71f194e`. CI fails if its
  source ever differs from that commit.
- **Deployed and locked:** `bearer.testnet`, no access keys, code hash
  `PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S`, cargo-near 0.22.0's reproducible build
  ([`contracts/res/bearer.wasm`](../contracts/res/)).
- **Tests per rule:**
  - rule 1 is fuzzed with rules 2 to 4 ([FUZZING.md](FUZZING.md): 2,000 random call sequences on
    every push, 9 of 9 planted bugs caught);
  - rules 2 to 8 each have tests named in the [threat model](THREAT_MODEL.md) (T1 to T11, T17):
    sandbox tests against the locked wasm, plus unit tests for path uniqueness and payload building;
  - rule 8 has `no_privileged_methods`, which checks the wasm exports exactly the expected methods.
- **Clients:**
  - `@bearervault/sdk`: `checkSeal`, and the calls to create, transfer, open and withdraw;
  - the MCP server ([`packages/mcp`](../packages/mcp/));
  - the seal API and badge on the site.

## Security implications

The rules leave three things to trust:

- **The signer.** NEAR's MPC network, where a threshold of operators must agree, signs only what
  the contract asks for. A signer that signed without being asked would bypass every rule. The
  contract verifies each returned signature against the token's derived key before storing it (T17).
- **The contract account.** If it had a key, the code could be replaced. Rule 8's deployment
  requirement and the receiver's first check cover this.
- **The holder's account.** A token held by a contract is only as safe as that contract. The SDK's
  check flags a holding contract that has access keys.

Things the rules rule out, each with a test: an earlier holder withdrawing (T1), any path moving an
opened token (T2, T6), a signature kept from a sealed token (T3), a race between opening and
transferring (T4), selling a token mid-payout (T5), and signing arbitrary bytes (T7).

Two signatures can exist for one payment after a retry (T10). Both pay the same holder and spend the
same coins or nonce, so at most one confirms.

## Alternatives

- **Two views, `seal_status` and `signatures_requested`.** One view returns both from the same
  block, so a reader can't get one answer from before a `break_seal` and the other from after. The
  locked build has one, and a later version could add the two as conveniences.
- **A reversible seal.** If an opened token could be sealed again, `signatures_requested` couldn't
  go back to 0 without lying (rule 4), and a receiver couldn't tell a fresh seal from a reused one.
  [Reseal](features/reseal.md) moves an opened token's assets into a new token instead.
- **Approvals (NEP-178).** Marketplaces use them to transfer on a seller's behalf. Here an approval
  would be a second key to the token. Sales go through escrow contracts that hold the token, or
  through NEAR Intents.
- **Token-bound accounts (ERC-6551).** An NFT that owns an account passes on control, but nothing
  stops an earlier holder from leaving a signed transaction behind. The seal is the part that adds
  that guarantee.

## Fees

Version 1.0.0 has no protocol fee: the locked build charges only storage deposits (0.05 NEAR to
create, 0.01 NEAR per withdrawal record, 1 yoctoNEAR per signature request, forwarded to the
signer), fixed at `new`. A fee inside the token contract would be charged on every transfer and
withdrawal of every integrator. Fees belong in the contracts built on top, such as a market taking
a share of each sale, where using them is a choice.

## Versioning

This document follows semantic versioning:

- **Major:** any change to the rules or to a required field or event.
- **Minor:** additions, such as new optional views or events.
- **Patch:** wording.

Deployed contracts are locked, so they never change version. A new version ships as a new contract
beside the old one, and indexers key events by contract, `standard` and `version`. If this becomes
a numbered NEP, a later version will name the NEP's own `standard` string. Contracts already locked
keep emitting `bearer`, so indexers should accept both.

## Future possibilities

- **Mainnet Bitcoin.** The reference build shows and accepts only testnet4 (`tb1`) addresses, on
  purpose. Its Bitcoin signatures aren't tied to a network, though: that check guards against typos,
  not mainnet coins. Bitcoin on mainnet needs a new build, and with it a new version.
- **More chains.** Rules 6 and 7 apply per chain: each new chain needs a typed withdrawal method
  whose payload the contract builds.
- **A link to the live check in every token's metadata.** Then any wallet or marketplace that reads
  NEP-177 metadata could link to a live verification, with no integration. NEP-177 requires a
  `reference_hash` with any `reference`, so `reference` can't point at the live check itself, whose
  answer changes. The next build SHOULD instead:
  - point `reference` at a fixed JSON document per token, `{base_uri}/{token_id}.json`, naming the
    live check (`https://bearervault.xyz/api/seal/{token_id}`), the contract and this spec's version;
  - build those bytes itself at mint and store their sha256 as `reference_hash`, so the document
    can't change and anyone can check it;
  - set the contract-level `reference` the same way, to a document describing this standard.

  The locked build can't do any of this. It mints every token with no `reference`, and `new` takes
  no argument for one, so it needs a new build, and with it a new version. Until then, wallets get
  the live check through `media`: the drawing reads the seal and the signature count from the chain
  on every request.

## Copyright

Submitted as a NEP, this document would be released under CC0, as NEAR's standards are.
