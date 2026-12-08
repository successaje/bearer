# Add Bearer vaults to your wallet

**For:** wallet teams deciding whether to add vaults, and the engineers who'd build it. What a vault
lets your users do, the model we recommend, the code for the four flows, and what to tell users
before they rely on it.

**Code:** [`packages/sdk/examples/wallet.ts`](../../packages/sdk/examples/wallet.ts), every snippet
below, runnable against NEAR testnet · **Package:** [`@bearervault/sdk`](https://www.npmjs.com/package/@bearervault/sdk)

## What a vault is

A Bearer vault is an NFT on NEAR that controls its own native Bitcoin, Base and Solana addresses
through NEAR's Chain Signatures. It keeps one rule: it can change hands only while it's sealed, and
it can't get a single signature until it's opened. Opening is permanent. So a sealed vault has never
signed anything, and anyone can read that from the chain before accepting it.

## What it gives your users

Handing a vault over is one NEAR transaction, whatever it holds: Bitcoin, ETH and SOL together, in
any amount. The coins don't move; who controls them does. Each vault pays its own chains' fees twice:
once when it's funded, and once when someone opens it and withdraws. Every hand-over in between costs
only NEAR gas.

| | Sending directly | Through a vault |
|---|---|---|
| **B has no wallet on that chain** | Not possible until B sets one up | A Bearer link. B holds the coins with nothing installed, needs an address only to withdraw, and never if they pass it on |
| A pays B once, B spends it | 1 transaction | 2 on that chain (fund, withdraw) and 1 on NEAR. **Costs more** |
| The coins pass through 5 people before anyone spends them | 5 transactions | 2 on that chain and 5 on NEAR |
| BTC, ETH and SOL to one person | 3 transactions on 3 chains, and 3 addresses from them | 3 deposits, 1 NEAR hand-over, no addresses from them |
| B passes on a vault they were given | (no equivalent) | 1 NEAR transaction |

The first row is the one to build for: someone who has never held Bitcoin can receive it as a link,
check that it's clean, and either keep it, pass it on, or withdraw it once they have an address. On
testnet, a link opened with no wallet broke vault No. 0012's seal and withdrew 9,718 sats in one NEAR
transaction signed by the link's own key
([NEAR](https://testnet.nearblocks.io/txns/HDeV3xPnpxn24NbcA3ja45hZyqty8wVbrPBmo3DZrZA),
[Bitcoin](https://blockstream.info/testnet4/tx/4c3191e9c2c9177654dab2a7b43459ed5800040e41fa0279eae0e81f6a3d3519)).

## The model we recommend: notes

A sealed vault can't be split: paying part of one means opening it. So build vaults like banknotes,
in set sizes:

| Note | Holds |
|---|---|
| 0.001 BTC | exactly 0.001 BTC, from one deposit |
| 0.01 BTC | exactly 0.01 BTC, from one deposit |
| 0.1 BTC | exactly 0.1 BTC, from one deposit |

The same goes for ETH and SOL. Notes in set sizes look alike: a receiver prices one at a glance, and a
market can quote a 0.01 BTC note like any other. Paying is handing over whole notes. Making change
is breaking one: one on-chain transaction per note broken, to withdraw it or to fund smaller notes
(the site's Reseal moves an opened vault's coins into a new sealed one). That's how cash works.

Three rules keep notes honest:

- **Fund each note in one deposit.** One Bitcoin output means one input to withdraw: one signature,
  and one 0.01 NEAR withdrawal deposit.
- **Price a note by what the chain shows, never by its name.** A vault's name is its creator's text.
  Anyone can also send more coins to a vault's address, so a note can only be worth more than its
  size, never less, but `checkSeal` reads what's really there.
- **The face value is gross.** Withdrawing pays the chain's own fee out of the note, at the rate on
  the day.

## Set up

```bash
npm install @bearervault/sdk
```

The SDK runs on `fetch`, in an extension, a phone app or a server, and reads only public endpoints.
Everything below uses testnet; add `network: "mainnet"` to the client and to `checkSeal` for
`bearervault.near` (see [What to tell your users](#what-to-tell-your-users)).
It signs through your wallet: `WalletAdapter` is two functions, the signed-in account, and "sign and
send one transaction with these function calls, and resolve once it has executed":

```ts
import { TESTNET_ENDPOINTS, TestnetBearerClient, type WalletAdapter } from "@bearervault/sdk";

const CONTRACT = "bearer.testnet";
const RPC = TESTNET_ENDPOINTS.near;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const wallet: WalletAdapter = {
  accountId: () => signedInAccount,
  // Your signer: one NEAR transaction to receiverId, a FunctionCall action per call, in order.
  // returnValue is the last call's decoded JSON result (minting reads the new vault's number from it).
  send: (receiverId, calls) => yourSigner.signAndSend(receiverId, calls),
};

export function bearerClient(wallet: WalletAdapter) {
  return new TestnetBearerClient({
    contractId: CONTRACT,
    marketId: "bearer-market.testnet",
    lendId: "bearer-lend.testnet",
    scheduleId: "bearer-schedule.testnet",
    switchId: "bearer-switch.testnet",
    standingId: "bearer-standing.testnet",
    wallet,
  });
}
```

Naming Bearer's own contracts lets `transfer` refuse to hand a vault to one of them outside its flow,
where it would never reach a person.

## 1. Show the vaults an account holds

```ts
import { checkSeal, vaultsHeldBy } from "@bearervault/sdk/seal";

/** Each vault with its seal, holder and the coins at its three addresses, from public reads. */
export async function show(account: string) {
  const ids = await vaultsHeldBy(account, { limit: 20 }); // newest first
  const checks = [];
  for (const id of ids) checks.push(await checkSeal(id)); // one at a time: public endpoints rate-limit
  return checks;
}
```

Each result has `sealed`, `signaturesRequested`, `holder`, and `contents`: per chain, the confirmed
and pending balance, the address, and where the number came from. A vault is a NEP-171 token on
`bearer.testnet`, so a wallet that lists NFTs already sees it; this adds what's inside.

## 2. Check a vault before accepting it

```ts
/** Before giving anything for a vault: "fail" means someone who held it could still take its coins. */
export async function accept(vault: string) {
  const check = await checkSeal(vault);
  if (check.verdict === "fail") throw new Error(`Don't accept No. ${check.vault}. ${check.reasons.join(" ")}`);
  return check; // "pass", or "caution" with reasons to show the person
}
```

`pass` means sealed, no withdrawal signature ever requested on any chain, and the Bearer contract has
no access keys. `caution` is sealed and clean but worth a look (empty, or coins still unconfirmed);
show `reasons`. `fail` is opened or signed, and then nothing protects the receiver. Check before
anything is given in return: a payment, goods, a signature on your side.

## 3. Send as a vault

Mint a vault, fund its addresses from the wallet's own coins with your existing chain code, then hand
it over:

```ts
import { holderOf } from "@bearervault/sdk/link";

/** A new sealed vault. Fund its addresses from the wallet's own coins, with the wallet's own chain code. */
export async function mint(client: TestnetBearerClient, me: string, name: string) {
  const v = await client.createVault({ name, finish: "champagne" }, me); // waits for the three addresses
  return { vault: v.token_id, btc: v.btc_address, evm: v.evm_address, sol: v.sol_address };
}

/** Hands a sealed vault to a NEAR account: one NEAR transaction, whatever is inside. */
export async function send(client: TestnetBearerClient, me: string, vault: string, to: string) {
  await client.transfer(vault, to, me); // refuses an account that doesn't exist, and Bearer's own contracts
  // Public reads come from final blocks, a second or two behind the hand-over: wait for one that has it.
  for (let i = 0; i < 15 && (await holderOf(RPC, CONTRACT, vault, "final")) !== to; i++) await sleep(1000);
  return checkSeal(vault); // what the receiver will see
}
```

Minting costs 0.05 NEAR; the addresses arrive a few seconds later, and `createVault` waits for them.

For someone with no NEAR account, send it as a link. The link is the vault: whoever opens it first
holds it.

```ts
import { linkUrl, moveVaultIntoLink, nearSecretKey, newLinkKey, type KeyWallet } from "@bearervault/sdk/link";

export async function sendAsLink(wallet: KeyWallet, me: string, vault: string, save: (secretKey: string, account: string) => void) {
  const key = newLinkKey();
  save(nearSecretKey(key), key.accountId);
  // Two transactions: 0.2 NEAR to the link's account for its holder's fees, then the vault.
  await moveVaultIntoLink({ rpcUrl: RPC, contract: CONTRACT, tokenId: vault, from: me, link: key.accountId }, async (txs) => {
    for (const tx of txs) await wallet.sendActions(tx.receiverId, tx.actions);
  });
  return linkUrl(key); // https://bearervault.xyz/claim#<key>
}
```

`moveVaultIntoLink` hands your callback the transactions to send, in order. Each action is a
`transfer` (send that many yoctoNEAR) or a `call` (a function call); map them to your signer's
actions. It checks who holds the vault and whether the link is funded first, so after an
interruption, calling it again finishes the job. Keep the key (`save`) before anything moves, show
the link once, and never log it. The receiver opens it at `bearervault.xyz/claim`, where they can
keep it, pass it on as a new link, send it to an account, or open it and withdraw.

## 4. Open and withdraw

```ts
import type { WithdrawRequest } from "@bearervault/sdk";

/**
 * Breaks the seal (for good) and requests a withdrawal in one NEAR transaction, then sends the signed
 * transaction to its chain. Returns once it's there; a wallet then shows `explorerUrl`.
 */
export async function cashOut(client: TestnetBearerClient, me: string, vault: string, request: WithdrawRequest) {
  const v = await client.getVault(vault);
  if (!v) throw new Error(`There's no vault ${vault}.`);
  const w = v.state.kind === "sealed" ? await client.breakSealAndWithdraw(vault, request, me) : await client.withdraw(vault, request, me);
  return finish(client, vault, w.index);
}

/**
 * Takes a requested withdrawal to its chain: waits for the signature, then broadcasts it. After a
 * crash, call this again with the last index from `client.getWithdrawals(vault)`; never request anew.
 */
export async function finish(client: TestnetBearerClient, vault: string, index: number) {
  for (let sent = false, i = 0; i < 60; i++) {
    const p = await client.trackWithdrawal(vault, index); // NEAR's signers usually answer within a minute
    if (p.stage === "failed") throw new Error(p.error ?? "The withdrawal failed.");
    if (p.stage === "confirming" || p.stage === "confirmed") return p;
    if (p.stage === "broadcasting" && !sent) {
      await client.broadcast(vault, index); // anyone may send it; the coins go only where the holder chose
      sent = true;
    }
    await sleep(5000);
  }
  throw new Error("Still waiting for the signature. Check the vault's page.");
}
```

A request is `{ chain: "btc", to, amountSats }`, `{ chain: "evm", to, amountWei }` or
`{ chain: "sol", to, lamports }`. Breaking the seal and the first withdrawal go in one transaction,
so if the withdrawal is invalid, the seal stays intact. Each signature costs a 0.01 NEAR deposit,
plus gas; a Bitcoin withdrawal needs one signature per input. Ask the person to confirm before
opening: an opened vault can never change hands again.

If the app closes or the network drops between the request and the broadcast, don't request again:
that would sign a second transaction for the same coins. The first is stored on chain, signed or on
its way. Read `client.getWithdrawals(vault)` and call `finish` with the last one's index. Broadcasting
needs no key, so a server or another device can finish it too.

## What to tell your users

- **Bitcoin isn't on mainnet yet.** The locked build was made for Bitcoin's testnet and shows and
  accepts only testnet (`tb1`) addresses. That's a format check, not a network boundary, so never
  send mainnet BTC to a vault's address
  ([B3](../AUDIT_INTERNAL.md)). Bitcoin on mainnet comes in the next build, which ships after an
  independent security audit. On mainnet today,
  `bearervault.near` runs the same code as testnet, locked before its first vault existed: one vault
  holding real ETH on Base was handed over sealed and withdrawn, and one was sold for USDC through
  NEAR Intents ([mainnet](../features/mainnet.md), [Intents](../features/intents.md)). Solana hasn't
  run on mainnet yet.
- **The examples run on testnet; the SDK does both.** Since 0.4.0, `network: "mainnet"` (on the client
  and on `checkSeal`) switches to `bearervault.near`, mainnet endpoints and Base's chain id 8453. On
  mainnet a vault holds and withdraws Base ETH and SOL; Bitcoin is refused, and a vault's
  `btc_address` there must never be shown as a place to send Bitcoin (`client.chains` lists what's
  supported). Bearer links open on a testnet site only.
- **Who controls the coins.** The locked Bearer contract, which has no access keys, so nobody can
  change it, including us, and NEAR's signer network, which signs only what the contract asks. A user
  holding a vault trusts both. The contracts haven't had an independent audit, so vaults aren't for
  savings yet.
- **If NEAR's signer network is down, hand-overs still work, and withdrawals wait.** A hand-over is a
  NEAR transaction and never touches the signers. A withdrawal requested during an outage ends as
  failed (`ERR_SIGNER_FAILED`), and can be requested again once they're back. The vault stays
  opened meanwhile, so check the signers are answering before you open one.
- **Notes don't split.** A sealed vault is handed over whole; change means breaking a note, on chain.
- **Hand-overs are public.** Each is a NEAR transaction anyone can read. Vaults aren't a privacy tool.
- **A link is the vault.** Anyone holding a copy can take it. Store its key before anything moves,
  send it to one person, privately, and never log it.

## Checked

- `pnpm --filter @bearervault/sdk typecheck` covers `examples/wallet.ts`, in CI.
- On 7 Dec 2026, `pnpm --filter @bearervault/sdk example:wallet` ran on NEAR testnet:
  - `show` listed an account's vaults with their seal and coins;
  - `accept` passed vault No. 0046 and refused No. 0001 (opened);
  - `mint` made No. 0060, "🧪 Wallet guide test", with its three addresses;
  - `send` handed it to another account and back, sealed with 0 signatures;
  - `link` put it in a new link with 0.2 NEAR, and `claim`, signing as the link, handed it and the
    NEAR back.
- `cashOut` opened No. 0060, holding 0.001 Base Sepolia ETH, and withdrew 0.000999 ETH. The seal
  broke and the withdrawal was requested in one NEAR transaction, and NEAR's signers signed it. The
  command then crashed on a network read that timed out, before broadcasting. `finish 60 0` sent
  the signed transaction and it confirmed, the first ever sent from the vault's address (nonce 0)
  ([Base Sepolia](https://sepolia.basescan.org/tx/0x0f13c0e4b42f39bc68e95339e9b2e0e2c6062ae04804d9947057d247f9a70037),
  [the vault](https://bearervault.xyz/v/60)). `accept 60` now refuses it: it's opened.

The runs found three problems:
- **`send` reported the old holder.** It read the seal before a final block named the new one. It
  now waits for that block.
- **A crash between request and broadcast left the withdrawal half done.** `cashOut` is now a request
  and `finish`, and `finish` picks up where a crash left off.
- **The SDK's network requests had no time limit.** A stalled connection held the withdrawal run
  for minutes before it failed. Since 0.4.0 every request gives up after 20 seconds, with an error
  that starts `TIMEOUT:` or `NETWORK:`, and a transaction whose answer timed out is looked up rather
  than sent again; `finish` still resumes a withdrawal.
