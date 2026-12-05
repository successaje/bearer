# @bearer/mcp

**For:** anyone giving an AI agent the ability to accept Bearer vaults safely.

An MCP server with two read-only tools. Before an agent accepts a vault from anyone (a sale, a link,
a prize, another agent), it calls `check_vault` and learns, live from the chains, whether anyone who
held the vault before could still take its coins out.

| Tool | What it does |
|---|---|
| `check_vault` | Seal, signatures ever requested, holder and why, whether the contracts are locked, and the BTC, ETH and SOL at the vault's addresses. Returns `pass`, `caution` or `fail`, the reasons in plain words, and every fact with its source |
| `vaults_held_by` | The vaults a NEAR account holds now, newest first, each with a seal check (up to 20) |

Both read public data only: NEAR testnet's RPC and the vault's chains' public endpoints. There is no
key in the server and no tool that sends anything. The checks come from `@bearer/sdk/seal`
(`packages/sdk/src/seal.ts`); the protocol is `src/protocol.ts`, about 200 lines with no
dependencies.

## Run it

Needs Node 22.22+ and a clone of this repository with `pnpm install` run once.

Claude Code:

```bash
claude mcp add bearer -- node /path/to/bearer/packages/mcp/bin/bearer-mcp.mjs
```

Any client that takes a JSON config:

```json
{
  "mcpServers": {
    "bearer": { "command": "node", "args": ["/path/to/bearer/packages/mcp/bin/bearer-mcp.mjs"] }
  }
}
```

Optional environment: `BEARER_CONTRACT` (default `bearer.testnet`) and `BEARER_NEAR_RPC`.

## What a pass means, and doesn't

A pass means the vault is sealed, no withdrawal signature was ever requested for it on any chain,
and the Bearer contract has no access keys. So nobody who held it before can hold a signed
withdrawal against its coins. It says nothing about what the coins are worth or whether a price is
fair, and on testnet they have no market value.

## Checked

`pnpm --filter @bearer/mcp test` runs the protocol against fakes: version negotiation, pings,
notifications, unknown methods, bad arguments, both tools. Run live over stdio against testnet, it
passed vault No. 0009 (sealed, 0.003 BTC and 0.5 SOL), failed No. 0001 (opened, 30 signatures), and
listed `finishr.testnet`'s two vaults.
