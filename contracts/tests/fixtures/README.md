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
it only if it hashes to the code hash the chain reports. Then update the hash in the test and here,
and run the test again.

This file is third-party code, used only inside the sandbox. The repository it's built from,
near/intents, is published under the MIT License.
