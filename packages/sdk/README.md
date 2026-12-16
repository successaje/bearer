# @bearervault/sdk

**For:** wallets, apps, scripts and agents that read, check or move Bearer vaults, and the web app.

| Import | What it gives you |
|---|---|
| `@bearervault/sdk/seal` | `checkSeal(id)`: whether a vault is safe to accept, with reasons and sources, from public reads only; `vaultsHeldBy(account)` ([docs/features/seal-check.md](https://github.com/successaje/bearer/blob/main/docs/features/seal-check.md)) |
| `@bearervault/sdk` | The types that mirror the contract's JSON views (`types.ts` in the source), and `BearerVaultClient` (also `TestnetBearerClient`): read vaults and their coins, then create, transfer, list, buy, schedule, lend, pay and withdraw through a connected wallet, on testnet or mainnet |
| `@bearervault/sdk/intents` | A sealed vault sold for USDC through NEAR Intents on mainnet: the intents, NEP-413 signing, fees and the calls ([docs/features/intents.md](https://github.com/successaje/bearer/blob/main/docs/features/intents.md)) |
| `@bearervault/sdk/offers` | Offers to sell a sealed vault through NEAR Intents on mainnet: what the seller signs and publishes in SocialDB, `checkOffer` (the checks a buyer runs before signing: the signature, the nonce, the deadline, the vault in the seller's Intents balance, and its seal), the buyer's half, `simulateSale`, the cancel, and finding offers ([design](https://github.com/successaje/bearer/blob/main/docs/INTENTS_SALE.md)) |
| `@bearervault/sdk/link` | Bearer links (`/claim#<key>`): make and read a link's key, send a vault as a link (`sendLinkTransactions`, `moveVaultIntoLink`), and `keyWallet(key, rpc)`, which signs and sends NEAR transactions with an ed25519 key, for a link or any account whose key you hold. The site and the MCP server both use it |

Everything runs on `fetch`, in browsers, Node and edge runtimes, against public endpoints. Nothing
imports a framework: the web app consumes the SDK, never the other way round.

Adding vaults to a wallet: the four flows, with code, in
[Add Bearer vaults to your wallet](https://github.com/successaje/bearer/blob/main/docs/guides/wallets.md)
(`examples/wallet.ts`). The rules every vault keeps, the view and the events are in the spec,
[Sealed Transferable Token](https://github.com/successaje/bearer/blob/main/docs/SPEC.md).

```bash
npm install @bearervault/sdk
```

```ts
import { checkSeal } from "@bearervault/sdk/seal";

const check = await checkSeal("46"); // vault No. 0046 on bearer.testnet
if (check.verdict !== "pass") throw new Error(check.reasons.join(" "));
```

## Testnet or mainnet

Everything defaults to testnet and `bearer.testnet`, as before 0.4.0. Pass `network: "mainnet"` for
`bearervault.near`:

```ts
import { BearerVaultClient } from "@bearervault/sdk";
import { checkSeal } from "@bearervault/sdk/seal";

const check = await checkSeal(2, { network: "mainnet" }); // bearervault.near, Base and Solana
const client = new BearerVaultClient({ network: "mainnet", wallet }); // signs Base withdrawals for chain 8453
```

On mainnet a vault holds and withdraws Base ETH and SOL. Bitcoin is refused before anything is read
or sent: the locked build was made for Bitcoin testnet4, so a vault's `btc_address` on mainnet is a
testnet-format address and must never be shown as a place to send Bitcoin. `client.chains` and
`check.chains` list what the network supports. Mainnet Bitcoin comes with the next build. Bearer links
(`@bearervault/sdk/link`) open on a site that runs on testnet. `BearerVaultClient` is the same class as
`TestnetBearerClient`, under a name that fits both networks.

Every request gives up after 20 seconds, with an error that starts `TIMEOUT:` or `NETWORK:`. When the
answer to a sent transaction times out, the signer looks the transaction up instead of failing, so it
isn't sent twice.

### What changed in 0.5.1

- `offerProblems`, and so `checkOffer`, verify the offer's signature strictly (RFC 8032) and refuse
  a weak, small-order key. With the library's default (ZIP 215) rules, an all-zero key and
  signature verified for any message. `checkOffer` still refused such an offer, because no seller
  registers that key with `intents.near`; now the signature check says so itself.

### What changed in 0.5.0

- `@bearervault/sdk/offers`, new: everything a site needs to sell and buy a sealed vault through
  NEAR Intents, with no server and no key of its own. The transactions behind each button come
  ready for a wallet's `signAndSendTransactions`, leaving out any step already done:
  `listingTransactions`, `cancelTransactions`, `takeBackTransactions`, `purchaseFunding` and
  `purchaseTransactions`, and `cashOutTransactions`. Each runs in a sandbox against the code
  deployed at `intents.near` and `social.near`.
- `ftWithdrawCall` and `ftStorageDepositCall` in `@bearervault/sdk/intents`.
- Mainnet reads Solana through PublicNode (`solana-rpc.publicnode.com`): Solana's own public
  endpoint refuses browsers.

### What changed in 0.4.0

- `network` on the client, `checkSeal` and `vaultsHeldBy`; `MAINNET_ENDPOINTS`, `NETWORKS`,
  `endpointsFor` and `BASE_CHAIN_ID`; the client's `contractId` is now optional.
- `SealCheck.network` can be `"mainnet"`, and `SealCheck.chains` is new (required in the type).
- `HolderKind` gains `"intents"`: on mainnet, a vault deposited in NEAR Intents reads as held by its
  Verifier, which has access keys, so the check says caution.
- On mainnet, `observe` and `planReseal` leave Bitcoin out.
- Time limits on every request.

ES modules only, Node 20 or later. Source, tests and issues:
[github.com/successaje/bearer](https://github.com/successaje/bearer/tree/main/packages/sdk). Inside
that repository:

```bash
pnpm --filter @bearervault/sdk test                    # unit tests
pnpm --filter @bearervault/sdk example:accept -- 46    # check vault No. 0046 live, as an app would before accepting it
pnpm --filter @bearervault/sdk example:wallet -- show bob.bearer-1108-ffb3.testnet   # a wallet's view of an account's vaults
```

Bearer runs on testnet, with its locked contract on mainnet proven with real ETH on Base. Its
contracts aren't independently audited
([internal audit](https://github.com/successaje/bearer/blob/main/docs/AUDIT_INTERNAL.md)).
