# The seal check, anywhere

**Where:** `/api/seal/<id>`, `/badge/<id>.svg`, a vault page's Technical tab ("Show this seal
anywhere"), `@bearervault/sdk/seal` and the MCP server in `packages/mcp` · **Code:**
`packages/sdk/src/seal.ts`, `apps/web/src/lib/seal/`, `packages/mcp/src/protocol.ts` ·
**Status:** built; checked live on testnet

**For:** wallets, markets, prize platforms and AI agents that receive Bearer vaults, and anyone who
wants to show a vault's seal somewhere other than Bearer's own site.

## What it is

Every vault's page has always shown *Sealed. Signatures ever requested: 0*, read live. The seal
check makes that one fact portable: the same check, in four forms, for whoever needs it.

- **One SDK call.** `checkSeal(46)` returns `pass`, `caution` or `fail`, the reasons in plain
  words, and every fact with its source: sealed or opened, signatures ever requested, who holds it
  and why (a person, a Bearer link, the market's escrow, a loan…), whether the Bearer contract and
  the holding contract are locked, and the coins at its three addresses.
- **JSON for any app.** `GET /api/seal/46` returns the same check, open to any origin, cached for
  5 seconds. `?contents=0` skips the three balance reads.
- **A badge for anywhere a picture goes.** `/badge/46.svg` reads "Bearer No. 0046 | sealed · 0
  signatures" in green, and "opened · can't change hands" once the seal is broken. It shows the
  seal, never the balances, so it can't go stale in a way that matters: a seal only breaks once.
  A vault's Technical tab gives it as Markdown or HTML, linked to the vault's page.
- **Two tools for AI agents.** `packages/mcp` is an MCP server, on npm as `@bearervault/mcp`
  (`npx -y @bearervault/mcp`) and in the MCP Registry as `io.github.successaje/bearer`, with
  `check_vault` and `vaults_held_by`, so an agent accepting value from someone it doesn't know runs
  the same check a person would, on testnet or, with `BEARER_NETWORK=mainnet`, on mainnet
  ([packages/mcp/README.md](../../packages/mcp/README.md)). Given a testnet account to act for,
  the same server also creates vaults and hands them over; every handover is checked first with
  this same seal check.

## What "pass" means

All three, read live:

1. The vault is sealed.
2. No withdrawal signature was ever requested for it, on any chain (`signatures_requested` is 0).
3. The Bearer contract has no access keys, so nobody can change the rule that makes 1 and 2 mean
   something.

Together: nobody who held the vault before can hold a signed withdrawal against its coins. That's
the whole claim. It says nothing about what the coins are worth or whether a price is fair.

**Caution** means sealed with 0 signatures, but something deserves a look first: it's empty, a
deposit is still pending, a chain didn't answer, its addresses aren't derived yet, or a contract's
lock couldn't be read. **Fail** means don't accept it: it's opened, a signature was requested, the
contract has keys, or there's no such vault.

## In an app

```ts
import { checkSeal } from "@bearervault/sdk/seal";

const check = await checkSeal(46); // public reads only: no wallet, no key, nothing sent
if (check.verdict === "fail") throw new Error(check.reasons.join(" "));
```

Or with no SDK at all:

```ts
const check = await fetch("https://bearervault.xyz/api/seal/46").then((r) => r.json());
```

The runnable example is `packages/sdk/examples/accept-a-vault.ts`
(`pnpm --filter @bearervault/sdk example:accept -- 46`).

## Checked

- **Unit tests,** in CI: 21 in the SDK (`seal.test.ts`: a pass, an opened vault, a contract with
  keys, a missing vault, an empty one, a pending deposit, a chain that doesn't answer, each holding
  contract, a Bearer link as holder, and a check with no balance reads), the badge's text and
  escaping in the web app (`badge.test.ts`), and 7 for the MCP protocol (`protocol.test.ts`).
- **Live, on testnet** (5 December 2026): the example passed vaults No. 0046 (held by the market,
  in escrow) and No. 0009, and failed No. 0001 (opened, 30 signatures) and No. 99999 (no such
  vault). The site's `/api/seal` gave the same answers, and the badges drew green, red and grey. The
  MCP server, driven over stdio, passed No. 0009 with its 0.003 BTC and 0.5 SOL, failed No. 0001,
  and listed `finishr.testnet`'s two vaults.

## Limits

- **Testnet.** The check reads `bearer.testnet`; its coins have no market value.
- **Balances can lag.** They come from public endpoints (Blockstream Esplora, Base Sepolia RPC,
  Solana devnet RPC), named in `sources`, and the contract never relies on them. The seal and the
  signature count come from the contract itself.
- **A pass is about now.** A sealed vault can still be opened by whoever holds it; that's why a
  check comes right before accepting, and why a hand-over is one transaction.
- **The SDK isn't on npm yet.** Apps outside this repository use `/api/seal`, or copy `seal.ts`
  with the three small files it imports (`types.ts`, `testnet/config.ts`, `testnet/rpc.ts`), which
  need nothing but `fetch`.
