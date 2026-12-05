# @bearer/sdk

**For:** wallets, apps, scripts and agents that read, check or move Bearer vaults, and the web app.

| Import | What it gives you |
|---|---|
| `@bearer/sdk/seal` | `checkSeal(id)`: whether a vault is safe to accept, with reasons and sources, from public reads only; `vaultsHeldBy(account)` ([docs/features/seal-check.md](../../docs/features/seal-check.md)) |
| `@bearer/sdk` | The types that mirror the contract's JSON views (`src/types.ts`), and `TestnetBearerClient`: read vaults and their coins, then create, transfer, list, buy, schedule, lend, pay and withdraw through a connected wallet |
| `@bearer/sdk/intents` | A sealed vault sold for USDC through NEAR Intents on mainnet: the intents, NEP-413 signing, fees and the calls ([docs/features/intents.md](../../docs/features/intents.md)) |

Everything runs on `fetch`, in browsers, Node and edge runtimes, against public endpoints.

```bash
pnpm --filter @bearer/sdk test                    # unit tests
pnpm --filter @bearer/sdk example:accept -- 46    # check vault No. 0046 live, as an app would before accepting it
```

Version 0.3.0, used inside this repository; it isn't published to npm yet.
