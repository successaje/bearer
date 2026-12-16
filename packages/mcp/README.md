# @bearervault/mcp

**For:** anyone giving an AI agent the ability to accept Bearer vaults safely, and to make and hand
them over.

An MCP server. Before an agent accepts a vault from anyone (a sale, a link, a prize, another agent),
it calls `check_vault` and learns, live from the chains, whether anyone who held the vault before
could still take its coins out. Given a NEAR testnet account to act for, the agent can also mint a
vault and hand one over: to an account, or as a Bearer link for someone without one. On mainnet it
can also find the vaults offered for sale through NEAR Intents, and check an offer before anyone
pays for it.

| Tool | What it does |
|---|---|
| `check_vault` | Seal, signatures ever requested, holder and why, whether the contracts are locked, and the BTC, ETH and SOL at the vault's addresses. Returns `pass`, `caution` or `fail`, the reasons in plain words, and every fact with its source |
| `vaults_held_by` | The vaults a NEAR account holds now, newest first, each with a seal check (up to 20) |
| `list_offers` | Mainnet only. The vaults offered for sale through NEAR Intents, cheapest first (up to 20), each checked as a buyer would: the signed offer, its nonce, the seller's Intents balance and the vault's seal and coins. Says whether bearervault.xyz will trade it (up to 10 USDC per offer before the audit) and where a person buys it |
| `check_offer` | Mainnet only. One offer, by vault number or as the JSON a seller gave you: `buyable` or not, every problem in plain words, and what the buyer pays with the Verifier's fee |
| `create_vault` | Mints a sealed vault held by the account, and returns its number and its Bitcoin, Base and Solana addresses. 0.05 NEAR plus gas |
| `transfer_vault` | Hands a sealed vault the account holds to another NEAR account, and returns the receiver's seal check |
| `send_as_link` | Puts a sealed vault the account holds into a new Bearer link (`https://bearervault.xyz/claim#…`) with 0.2 NEAR for the receiver's fees, and returns the link |

The first four read public data only: NEAR's RPC (testnet, or mainnet with `BEARER_NETWORK`), the
vault's chains' public endpoints, and on mainnet `social.near` (where sellers publish offers) and
`intents.near`. None of them signs: buying stays a person's step, in their own wallet, at the
offer's page. The offer checks come from `@bearervault/sdk/offers`.
The last three exist only when `BEARER_ACCOUNT_ID` is set; without it the server has no key and
nothing that sends. The checks come from `@bearervault/sdk/seal`, the signing from `@bearervault/sdk/link`; the
protocol is `src/protocol.ts`, with no dependencies but the SDK, and the key stays in `src/writer.ts`.

## Run it

In the [MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.successaje/bearer`, so
clients that browse it can add the server by name. Needs Node 20 or later. Claude Code, read-only:

```bash
claude mcp add bearer -- npx -y @bearervault/mcp
```

Checking vaults and offers on NEAR mainnet (`bearervault.near`), read-only:

```bash
claude mcp add bearer -e BEARER_NETWORK=mainnet -- npx -y @bearervault/mcp
```

Acting for a testnet account whose key near-cli saved in `~/.near-credentials/testnet/`:

```bash
claude mcp add bearer -e BEARER_ACCOUNT_ID=you.testnet -- npx -y @bearervault/mcp
```

Any client that takes a JSON config:

```json
{
  "mcpServers": {
    "bearer": {
      "command": "npx",
      "args": ["-y", "@bearervault/mcp"],
      "env": { "BEARER_ACCOUNT_ID": "you.testnet" }
    }
  }
}
```

From a clone of [the repository](https://github.com/successaje/bearer), with `pnpm install` run once, use
`node /path/to/bearer/packages/mcp/bin/bearer-mcp.mjs` in place of `npx -y @bearervault/mcp`: it runs
the TypeScript source.

Environment, all optional:

- `BEARER_NETWORK`: `testnet` (the default) or `mainnet`. On mainnet the two read tools check
  `bearervault.near`, where a vault holds Base ETH and SOL, and tell the agent never to send Bitcoin
  to a vault's address: the locked build supports Bitcoin on testnet only. Mainnet is read-only: the
  server won't start with `BEARER_ACCOUNT_ID` set.
- `BEARER_CONTRACT` (default: the network's) and `BEARER_NEAR_RPC`.
- `BEARER_ACCOUNT_ID` turns on the three write tools, acting for that account.
- `BEARER_PRIVATE_KEY` (`ed25519:…`) is that account's key. Without it, the key is read from
  `~/.near-credentials/testnet/<account>.json`, where near-cli keeps it.

Use an account made for the agent, holding only what you'd let it give away.

## What the write tools won't do

They're testnet only: the server refuses to start with a key for a contract that isn't a `.testnet`
account, with an RPC that doesn't answer as testnet, or with `BEARER_NETWORK=mainnet`.

Before anything is signed, a handover is refused if:
- the vault is opened (opened vaults never change hands);
- the account doesn't hold it;
- the receiver doesn't exist (a vault sent to a missing account would wait for whoever creates it).

They never open a vault or withdraw from one. Opening is irreversible and stays a human's decision,
on the vault's page.

A Bearer link is the vault itself: whoever opens it first can take it. `send_as_link` saves the
link's key to `~/.near-credentials/testnet/<link account>.json` (readable only by you) before
anything moves, so an interruption can't lose the vault. The tool and the server's instructions both
tell the agent to give the link only to the person it's for, privately, and never post or log it.

## What a pass means, and doesn't

A pass means the vault is sealed, no withdrawal signature was ever requested for it on any chain,
and the Bearer contract has no access keys. So nobody who held it before can hold a signed
withdrawal against its coins. It says nothing about what the coins are worth or whether a price is
fair, and on testnet they have no market value.

## Checked

`pnpm --filter @bearervault/mcp test` runs the protocol against fakes:
- version negotiation, pings, notifications, unknown methods and bad arguments;
- every tool, including each refusal before signing, and a failed write reported as a tool error;
- loading the key from the environment or near-cli's file.

Run live over stdio against testnet, the read tools:
- passed vault No. 0009 (sealed, 0.003 BTC and 0.5 SOL);
- failed No. 0001 (opened, 30 signatures);
- listed `finishr.testnet`'s two vaults.

`pnpm --filter @bearervault/mcp check:write` drives the real server over stdio as an agent would, acting
for the project's test account bob (report in `scripts/reports/`):
- **`create_vault`** made No. 0059, "🧪 MCP write test", sealed, with its three addresses. Later runs
  reuse it.
- **`transfer_vault` refused before signing:** an opened vault, someone else's vault, and an account
  that doesn't exist.
- **`transfer_vault` handed No. 0059 to alice:** her `check_vault` read sealed, 0 signatures. A second
  server acting for alice handed it back.
- **`send_as_link`** put it into a new link. The link's key was on disk (mode 600) before anything
  moved, and the contract named the link's account as the holder.
- **The link handed it back** to bob, with its NEAR. The round cost bob 0.0197 NEAR.

The first runs found two problems, both fixed:
- **The handover answer came too early.** It was given before a final block named the receiver, so
  the next seal check still read the old holder. The write tools now wait for that block.
- **The signing could be refused.** It used a block hash an RPC node behind the same address didn't
  know yet, which NEAR refuses as "Expired". It now uses a final block's hash, and retries once.
  The site's own link signing had the same flaw and gets the same fix, since it now uses this code.
