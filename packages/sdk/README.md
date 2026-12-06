# @bearervault/sdk

**For:** wallets, apps, scripts and agents that read, check or move Bearer vaults, and the web app.

| Import | What it gives you |
|---|---|
| `@bearervault/sdk/seal` | `checkSeal(id)`: whether a vault is safe to accept, with reasons and sources, from public reads only; `vaultsHeldBy(account)` ([docs/features/seal-check.md](../../docs/features/seal-check.md)) |
| `@bearervault/sdk` | The types that mirror the contract's JSON views (`src/types.ts`), and `TestnetBearerClient`: read vaults and their coins, then create, transfer, list, buy, schedule, lend, pay and withdraw through a connected wallet |
| `@bearervault/sdk/intents` | A sealed vault sold for USDC through NEAR Intents on mainnet: the intents, NEP-413 signing, fees and the calls ([docs/features/intents.md](../../docs/features/intents.md)) |
| `@bearervault/sdk/link` | Bearer links (`/claim#<key>`): make and read a link's key, send a vault as a link (`sendLinkTransactions`, `moveVaultIntoLink`), and `keyWallet(key, rpc)`, which signs and sends NEAR transactions with an ed25519 key, for a link or any account whose key you hold. The site and the MCP server both use it |

Everything runs on `fetch`, in browsers, Node and edge runtimes, against public endpoints. Nothing
imports a framework: the web app consumes the SDK, never the other way round.

The rules every vault keeps, the view and the events are in the spec,
[Sealed Transferable Token](../../docs/SPEC.md).

```bash
pnpm --filter @bearervault/sdk test                    # unit tests
pnpm --filter @bearervault/sdk example:accept -- 46    # check vault No. 0046 live, as an app would before accepting it
```

Version 0.3.0, used inside this repository; it isn't published to npm yet.
