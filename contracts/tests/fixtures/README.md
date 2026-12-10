# Test fixtures

## `intents_verifier.wasm`

The NEAR Intents Verifier, exactly as deployed at `intents.near` on mainnet, so `intents.test.ts`
can run a whole vault sale against its own code in a sandbox. Intents has no testnet deployment;
this is the only way to run it without mainnet.

| | |
|---|---|
| Source | [near/intents](https://github.com/near/intents) 0.4.5, commit `16d04f6ec4401263f8914638710260da50bb46b0`, `contracts/defuse` (from the account's NEP-330 metadata) |
| Read from | `intents.near` on mainnet, `view_code`, at block 227,692,567 |
| Size | 1,297,551 bytes |
| Code hash (NEAR's, base58 SHA-256) | `BtA1BEFNS619KkvXFsgcpQ21Tb5yMm32aaUkn7xNothk` |
| SHA-256 (hex) | `a1afab98916d9f213746544dcf8e4e6bdb22c0be6bc5dfbd8ea8814c9922b547` |

`intents.test.ts` checks the file against that code hash before using it, and checks the sandbox
account it's deployed to reports the same hash.

When `intents.near` is upgraded, `node fixtures/fetch-intents.mjs` reads the new code, and writes
it only if it hashes to the code hash the chain reports (it takes another account and file too, as
below). Then update the hash in the test and here,
and run the test again.

This file is third-party code, used only inside the sandbox. The repository it's built from,
near/intents, is published under the MIT License.

## `social_db.wasm`

SocialDB, exactly as deployed at `social.near` on mainnet, where sellers publish offers
(`<seller>/bearer/offers/<vault>`). `intents.test.ts` runs the site's batches against it, so the
storage deposit a first-time seller attaches is tested against SocialDB's own rules.

| | |
|---|---|
| Source | [NearSocial/social-db](https://github.com/NearSocial/social-db) 0.12.0 (`get_version`) |
| Read from | `social.near` on mainnet, `view_code`, at block 228,446,900 |
| Size | 320,180 bytes |
| Code hash (NEAR's, base58 SHA-256) | `B5Yf5EquM36fGu3JNAD2K83fT6L4dpzcx8mYLnkjJJbS` |
| SHA-256 (hex) | `95befc8e058e5ec3267a0e5d4ca88a4a365636d3074c801f4fbe195266796619` |

Re-read it with `node fixtures/fetch-intents.mjs social.near social_db.wasm`. SocialDB is released
into the public domain (its repository's LICENSE).

## `tla_*.wasm`

House of Stake's Top Level Account contracts (houseofstake/tla-contracts), so `names.test.ts` can run
vault names against their own code. Each is read from NEAR testnet and pinned by code hash, the same
hashes `spike/tla-testnet.ts` pins:

| File | Read from | Bytes | Code hash |
|---|---|---|---|
| `tla_registrar.wasm` | `bearer-tla.testnet` (House of Stake's `d12a84b`) | 182,008 | `FDJaArRGydBTN5XyvnViokgXE4Qn81rhupNA81xXKhuv` |
| `tla_registry.wasm` | `registry.bearer-tla.testnet` (`d12a84b`) | 530,476 | `DYKXJSzjoAbJHfN9bpR3u3ggAaZoMA8hp1bWaswcUak6` |
| `tla_extension.wasm` | `ext.bearer-tla.testnet` (`d12a84b`) | 228,938 | `FYqeTgwQXv6Q7y1vcF63S6QB3YqVMpJYakGB32Ln7qZt` |
| `tla_recovery.wasm` | `rec.bearer-tla.testnet` (`7def42e`) | 264,164 | `GqFi2eCNZ3K6VZphTe9E3nJkTfKPvVQyDAunhebbiZAm` |
| `tla_wallet.wasm` | the global contract `impl.hosdemo.testnet` publishes, which every rented name runs | 413,568 | `8gueEtsn973VMQWYENe75XgrFg3if1NSLGCz7SVQSkbH` |

`node fixtures/fetch-tla.mjs` reads them again, writing each only if it matches its hash, and
`names.test.ts` checks every file and every sandbox account against the same hashes. Third-party
code, used only inside the sandbox.
