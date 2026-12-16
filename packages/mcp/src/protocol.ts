/**
 * Bearer's MCP server. Two read-only tools an AI agent calls before it accepts a Bearer vault from
 * anyone (a sale, a link, a prize, another agent); on mainnet, two more that find and check the
 * vaults offered for sale through NEAR Intents, read-only too; and, when the server is given a NEAR
 * testnet account to act for, three that mint a vault and hand one over.
 *
 * MCP, the Model Context Protocol, is JSON-RPC 2.0; over stdio each message is one line of JSON.
 * This file is the whole protocol surface: `initialize`, `ping`, `tools/list` and `tools/call`, with
 * no dependency but @bearervault/sdk, so it can be read in a few minutes.
 *
 * The read tools call public view methods and public balance endpoints. The write tools exist only
 * when `Deps.writer` does (writer.ts, from BEARER_ACCOUNT_ID); this file never sees a key. Every
 * write is checked here first: a vault is handed over only if it's sealed and the account holds it.
 */
import type { Finish, Network } from "@bearervault/sdk";
import { USDC_DECIMALS, USDC_MAINNET } from "@bearervault/sdk/intents";
import type { OfferCheck, VaultOffer } from "@bearervault/sdk/offers";
import { isAccountId, normalizeVaultId, type SealCheck, type SealCheckOptions } from "@bearervault/sdk/seal";

export const SERVER_INFO = { name: "bearer", title: "Bearer vaults", version: "0.4.0" };
/** Newest first. A client asking for one of these gets it; any other gets the newest. */
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
/** How many of an account's vaults `vaults_held_by` checks. */
export const HELD_LIMIT = 20;
/** How many offers `list_offers` checks. */
export const OFFERS_LIMIT = 20;
/** bearervault.xyz trades offers of at most 10 USDC while the contracts are unaudited. */
export const SITE_PRICE_CAP = 10_000_000n;
const MAINNET_CONTRACT = "bearervault.near";
const VERIFIER = "intents.near";

/** One NEAR testnet account acting for the agent. Its key stays in writer.ts. */
export interface Writer {
  accountId: string;
  accountExists(id: string): Promise<boolean>;
  createVault(input: { name?: string; finish: Finish }): Promise<{ tokenId: string; btc: string | null; evm: string | null; sol: string | null; txHashes: string[] }>;
  transfer(tokenId: string, receiverId: string): Promise<{ txHashes: string[] }>;
  sendAsLink(tokenId: string): Promise<{ link: string; linkAccount: string; keyFile: string; txHashes: string[] }>;
}

export interface Deps {
  /** The network the read tools check: `testnet` unless given. The write tools are testnet only. */
  network?: Network;
  checkSeal(id: string, opts?: SealCheckOptions): Promise<SealCheck>;
  vaultsHeldBy(account: string): Promise<string[]>;
  /** Mainnet only: the offers published for vaults in NEAR Intents, and the buyer's check of one. */
  offers?: Offers | null;
  writer?: Writer | null;
}

/** Reads of the mainnet offers (@bearervault/sdk/offers). Nothing here signs. */
export interface Offers {
  readOffers(): Promise<VaultOffer[]>;
  parseOffer(value: unknown): VaultOffer | null;
  checkOffer(offer: VaultOffer, opts?: { contents?: boolean }): Promise<OfferCheck>;
}

export const FINISHES: Finish[] = ["obsidian", "champagne", "graphite", "ivory", "midnight", "sage"];
export const MAX_NAME_BYTES = 32;

const instructionsFor = (network: Network) =>
  [
    "Bearer vaults are NEAR NFTs that control native Bitcoin, ETH and SOL at their own addresses.",
    "Before accepting one from anyone, call check_vault.",
    'Accept only on verdict "pass"; on "caution", read the reasons first; on "fail", don\'t accept it.',
    "A pass means nobody who held the vault before can take its coins out. It says nothing about what they're worth.",
    network === "mainnet"
      ? "This server checks vaults on NEAR mainnet (bearervault.near), where a vault holds Base ETH and SOL. Bitcoin isn't supported on mainnet: never send Bitcoin to a vault's address, and never tell anyone to."
      : "This server checks vaults on NEAR testnet, whose coins have no market value.",
  ].join(" ");

const offerInstructions = [
  "Vaults are offered for sale on mainnet through NEAR Intents: list_offers finds them, and check_offer checks one before anyone pays.",
  'Buy only an offer check_offer calls "buyable", and only after reading its vault check. This server can\'t buy or sell: a person signs at the offer\'s page, in their own wallet.',
].join(" ");

const writeInstructions = (account: string) =>
  [
    `This server also acts for ${account} on NEAR testnet: create_vault mints a sealed vault it holds; transfer_vault hands one to a NEAR account; send_as_link puts one into a Bearer link for someone without an account.`,
    "Handing a vault over can't be undone by this server. A Bearer link is the vault itself: give it only to the person it's for, privately, and never post or log it.",
  ].join(" ");

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const GIVES_AWAY = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };

export const TOOLS = [
  {
    name: "check_vault",
    title: "Check a Bearer vault before accepting it",
    description:
      "Reads, live from NEAR and the vault's own chains: whether the vault is sealed, how many withdrawal signatures were ever requested for it (0 means none, on any chain, ever), who holds it and why, whether the contracts are locked, and the coins at its addresses (BTC, ETH and SOL on testnet; Base ETH and SOL on mainnet, where Bitcoin isn't supported). Returns a verdict (pass, caution or fail), the reasons in plain words, and every fact with its source. Read-only: no wallet, no key, nothing sent.",
    inputSchema: {
      type: "object",
      properties: {
        vault: { type: "string", description: 'The vault number, as "46", "0046" or "No. 0046".' },
        contents: { type: "boolean", description: "Also read the coins at the vault's three addresses. Default true.", default: true },
      },
      required: ["vault"],
      additionalProperties: false,
    },
    annotations: { title: "Check a Bearer vault", ...READ_ONLY },
  },
  {
    name: "vaults_held_by",
    title: "List the Bearer vaults an account holds",
    description: `Lists the vaults a NEAR account holds now, newest first, each with its seal check (the seal, not the balances); up to ${HELD_LIMIT}. Use it to find a vault someone just sent you. Read-only.`,
    inputSchema: {
      type: "object",
      properties: { account: { type: "string", description: "A NEAR account id, such as alice.near or alice.testnet, or a 64-character implicit account." } },
      required: ["account"],
      additionalProperties: false,
    },
    annotations: { title: "List an account's Bearer vaults", ...READ_ONLY },
  },
];

export const OFFER_TOOLS = [
  {
    name: "list_offers",
    title: "List the Bearer vaults offered for sale",
    description: `Lists the sealed vaults offered for sale on NEAR mainnet through NEAR Intents, each checked live as a buyer would check it: the signed offer (vault, price, deadline), that it isn't used or cancelled, that the seller holds the vault in Intents, and the vault's seal. Up to ${OFFERS_LIMIT}, cheapest first. Says for each whether bearervault.xyz will trade it (up to 10 USDC per offer while the contracts are unaudited) and where a person buys it. Read-only: nothing is signed or sent.`,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "List Bearer vaults for sale", ...READ_ONLY },
  },
  {
    name: "check_offer",
    title: "Check an offer to sell a Bearer vault",
    description:
      "Checks one offer before anyone pays for it: give the vault number to check the offer its seller published, or the offer itself (the JSON a seller or another agent gave you). Verifies the signature, that the signed message says exactly this vault for this price and nothing else, the deadline, that the nonce isn't spent, that the seller holds the vault in NEAR Intents, and the vault's seal and coins. Returns buyable or not, every problem in plain words, and what a buyer pays with the Verifier's fee. Read-only: nothing is signed or sent.",
    inputSchema: {
      type: "object",
      properties: {
        vault: { type: "string", description: 'The vault number, as "46", "0046" or "No. 0046". Checks the offer published for it.' },
        offer: { type: "object", description: "An offer someone gave you, as JSON (version 1, seller, vaultContract, tokenId, payToken, price, deadline, signed). Checked as given." },
      },
      additionalProperties: false,
    },
    annotations: { title: "Check a Bearer offer", ...READ_ONLY },
  },
];

const vaultParam = { type: "string", description: 'The vault number, as "46", "0046" or "No. 0046".' };

export const WRITE_TOOLS = [
  {
    name: "create_vault",
    title: "Create a sealed Bearer vault",
    description:
      "Mints a new Bearer vault on NEAR testnet, sealed, with 0 signatures, held by this server's account. Returns its number, its page, and its own Bitcoin testnet4, Base Sepolia and Solana devnet addresses, where anyone can send coins into it. Costs that account 0.05 NEAR for the vault's storage, plus gas.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: `A short name shown on the vault, at most ${MAX_NAME_BYTES} bytes. Public, on-chain.` },
        finish: { type: "string", enum: FINISHES, description: "The card's colour. Default obsidian.", default: "obsidian" },
      },
      additionalProperties: false,
    },
    annotations: { title: "Create a Bearer vault", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: "transfer_vault",
    title: "Hand a sealed vault to a NEAR account",
    description:
      "Hands a sealed vault this server's account holds to another NEAR account, in one transaction, with everything at its addresses. The receiver can check it with check_vault: sealed, 0 signatures, theirs. Only they can send it back. Refused before signing if the vault is opened (opened vaults never change hands), isn't held by this account, or the receiver account doesn't exist.",
    inputSchema: {
      type: "object",
      properties: {
        vault: vaultParam,
        receiver: { type: "string", description: "The NEAR account to give it to, such as alice.testnet." },
      },
      required: ["vault", "receiver"],
      additionalProperties: false,
    },
    annotations: { title: "Hand over a Bearer vault", ...GIVES_AWAY },
  },
  {
    name: "send_as_link",
    title: "Put a sealed vault into a Bearer link",
    description:
      "For a receiver with no NEAR account: puts a sealed vault this server's account holds into a new Bearer link (https://bearervault.xyz/claim#…) and returns it. The link IS the vault: whoever opens it first can take it, so give it only to the person it's for, in a private message, and never post or log it. 0.2 NEAR goes into the link for the receiver's fees. The link's key is saved on this machine before anything moves, so an interruption can't lose the vault.",
    inputSchema: {
      type: "object",
      properties: { vault: vaultParam },
      required: ["vault"],
      additionalProperties: false,
    },
    annotations: { title: "Send a Bearer vault as a link", ...GIVES_AWAY },
  },
];

type Id = string | number | null;
type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

class ParamsError extends Error {}

const ok = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A check as an agent should read it first: the verdict, why, and what's inside. */
export function describeCheck(c: SealCheck): string {
  const lines = [`${c.verdict.toUpperCase()}: ${c.summary}`];
  for (const r of c.reasons.slice(c.verdict === "fail" ? 1 : 0)) lines.push(`- ${r}`);
  if (c.holder) lines.push(`Held by ${c.holder.account} (${c.holder.label}).`);
  if (c.contents)
    lines.push(
      `Contents: ${c.contents.map((x) => `${x.confirmed} ${x.asset} on ${x.network}`).join("; ")}.${c.network === "testnet" ? " Testnet coins have no market value." : ""}`,
    );
  // On mainnet the vault's Bitcoin address is a testnet-format one: never a place to send Bitcoin.
  if (c.network === "mainnet") lines.push("Bitcoin isn't supported on mainnet: never send Bitcoin to this vault's address.");
  if (c.pageUrl) lines.push(`The same facts for a person: ${c.pageUrl}`);
  return lines.join("\n");
}

function args(params: unknown): Record<string, unknown> {
  const a = isObject(params) ? params.arguments : undefined;
  if (a === undefined) return {};
  if (!isObject(a)) throw new ParamsError("arguments must be an object");
  return a;
}

const refuse = (text: string) => ({ content: [{ type: "text", text }], isError: true });

/** An amount of the offer's token in plain words: USDC with its decimals, anything else as given. */
export function amountText(amount: bigint | string, token: string): string {
  if (token !== USDC_MAINNET) return `${amount} (smallest units) of ${token}`;
  const v = BigInt(amount);
  const unit = 10n ** BigInt(USDC_DECIMALS);
  const frac = (v % unit).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return `${v / unit}${frac ? `.${frac}` : ""} USDC`;
}

/** Why bearervault.xyz won't trade an offer, on top of the buyer's check; empty if it will. */
export function siteOfferProblems(offer: VaultOffer): string[] {
  const out: string[] = [];
  if (BigInt(offer.price) > SITE_PRICE_CAP) out.push("It asks more than the site's 10 USDC cap, which stays while Bearer's contracts are unaudited.");
  if (offer.payToken !== USDC_MAINNET) out.push("It isn't paid in USDC.");
  if (offer.vaultContract !== MAINNET_CONTRACT) out.push(`It's for a vault on ${offer.vaultContract}, not ${MAINNET_CONTRACT}.`);
  if (offer.signed.payload.recipient !== VERIFIER) out.push(`It's signed for ${offer.signed.payload.recipient}, not ${VERIFIER}.`);
  return out;
}

/** An offer and its check as JSON (no bigints), with the page where a person buys it. */
export function offerResult(offer: VaultOffer, c: OfferCheck) {
  const site = siteOfferProblems(offer);
  return {
    vault: offer.tokenId,
    vaultContract: offer.vaultContract,
    seller: offer.seller,
    payToken: offer.payToken,
    price: offer.price,
    priceText: amountText(offer.price, offer.payToken),
    buyerPays: c.buyerPays === null ? null : c.buyerPays.toString(),
    buyerPaysText: c.buyerPays === null ? null : amountText(c.buyerPays, offer.payToken),
    feePips: c.feePips === null ? null : Number(c.feePips),
    deadline: offer.deadline,
    buyable: c.buyable,
    problems: c.problems,
    onSite: site.length === 0,
    siteProblems: site,
    buyUrl: offer.vaultContract === MAINNET_CONTRACT ? `https://bearervault.xyz/mainnet/v/${offer.tokenId}` : null,
    seal: c.seal,
  };
}

type OfferResult = ReturnType<typeof offerResult>;

/** One offer as an agent should read it first. */
export function describeOffer(r: OfferResult): string {
  const no = `No. ${r.vault.padStart(4, "0")}`;
  const lines = [
    r.buyable
      ? `BUYABLE: vault ${no} from ${r.seller} for ${r.priceText}${r.buyerPaysText ? ` (the buyer pays ${r.buyerPaysText} with the Verifier's fee)` : ""}, until ${r.deadline}.`
      : `NOT BUYABLE: the offer for vault ${no} from ${r.seller} at ${r.priceText}.`,
  ];
  for (const p of r.problems) lines.push(`- ${p}`);
  if (r.seal) {
    lines.push(`Vault check: ${r.seal.verdict}. ${r.seal.summary}`);
    if (r.seal.contents) lines.push(`Contents: ${r.seal.contents.map((x) => `${x.confirmed} ${x.asset} on ${x.network}`).join("; ")}.`);
  }
  if (r.buyable) {
    lines.push(
      r.onSite && r.buyUrl
        ? `A person buys it at ${r.buyUrl}, signing in their own wallet.`
        : `bearervault.xyz won't trade it: ${r.siteProblems.join(" ")}`,
    );
  }
  return lines.join("\n");
}

export function createHandler(deps: Deps) {
  const writer = deps.writer ?? null;
  const offers = deps.offers ?? null;
  const tools = [...TOOLS, ...(offers ? OFFER_TOOLS : []), ...(writer ? WRITE_TOOLS : [])];
  const base = instructionsFor(deps.network ?? "testnet");
  const instructions = [base, offers ? offerInstructions : "", writer ? writeInstructions(writer.accountId) : ""].filter(Boolean).join(" ");

  /** The vault to hand over, or why it can't be: it must exist, be sealed, and be held by the writer. */
  async function handOverProblem(w: Writer, vault: unknown): Promise<{ id: string; check: SealCheck } | { problem: string }> {
    if (typeof vault !== "string" && typeof vault !== "number") throw new ParamsError('vault is required: a vault number, such as "46"');
    const id = normalizeVaultId(vault);
    if (!id) throw new ParamsError(`"${String(vault).slice(0, 40)}" isn't a vault number`);
    const check = await deps.checkSeal(id, { contents: false });
    const no = `No. ${id.padStart(4, "0")}`;
    if (check.exists === false) return { problem: `There's no vault ${no}.` };
    if (check.exists === null) return { problem: `Couldn't read vault ${no}: ${check.summary}` };
    if (check.holder?.account !== w.accountId) return { problem: `${w.accountId} doesn't hold vault ${no}${check.holder ? `; ${check.holder.account} does` : ""}.` };
    if (!check.sealed) return { problem: `Vault ${no} is opened, and an opened vault can never change hands.` };
    return { id, check };
  }

  async function callWrite(w: Writer, name: string, a: Record<string, unknown>) {
    if (name === "create_vault") {
      if (a.name !== undefined && typeof a.name !== "string") throw new ParamsError("name must be text");
      const vaultName = typeof a.name === "string" ? a.name.trim() : "";
      if (new TextEncoder().encode(vaultName).length > MAX_NAME_BYTES) throw new ParamsError(`name must be at most ${MAX_NAME_BYTES} bytes`);
      const finish = a.finish ?? "obsidian";
      if (!FINISHES.includes(finish as Finish)) throw new ParamsError(`finish must be one of ${FINISHES.join(", ")}`);
      const r = await w.createVault({ name: vaultName || undefined, finish: finish as Finish });
      const no = `No. ${r.tokenId.padStart(4, "0")}`;
      const result = { vault: r.tokenId, holder: w.accountId, sealed: true, signaturesRequested: 0, addresses: { btc: r.btc, evm: r.evm, sol: r.sol }, pageUrl: `https://bearervault.xyz/v/${r.tokenId}`, txHashes: r.txHashes };
      const text = [
        `Created vault ${no}, sealed with 0 signatures, held by ${w.accountId}.`,
        r.evm ? `Its addresses: Bitcoin testnet4 ${r.btc}, Base Sepolia ${r.evm}, Solana devnet ${r.sol}.` : "Its addresses are still being derived; check_vault will show them in a moment.",
        `Page: ${result.pageUrl}`,
      ].join("\n");
      return { content: [{ type: "text", text }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
    }

    if (name === "transfer_vault") {
      if (typeof a.receiver !== "string" || !isAccountId(a.receiver)) throw new ParamsError("receiver must be a NEAR account id, such as alice.testnet");
      const receiver = a.receiver;
      const v = await handOverProblem(w, a.vault);
      if ("problem" in v) return refuse(`Not sent: ${v.problem}`);
      if (receiver === w.accountId) return refuse(`Not sent: ${receiver} already holds it.`);
      // A vault sent to an account that doesn't exist is stuck until someone creates that account.
      if (!(await w.accountExists(receiver))) return refuse(`Not sent: ${receiver} doesn't exist on NEAR testnet. A vault sent there would wait for whoever creates that account.`);
      const { txHashes } = await w.transfer(v.id, receiver);
      const after = await deps.checkSeal(v.id, { contents: false });
      const no = `No. ${v.id.padStart(4, "0")}`;
      const result = { vault: v.id, from: w.accountId, to: receiver, holder: after.holder?.account ?? null, sealed: after.sealed, signaturesRequested: after.signaturesRequested, verdict: after.verdict, pageUrl: after.pageUrl, txHashes };
      const text = after.holder?.account === receiver
        ? `Handed vault ${no} to ${receiver}. It's ${after.sealed ? "sealed" : "opened"} with ${after.signaturesRequested} signatures; their check: ${after.verdict}.`
        : `Sent, but the contract doesn't name ${receiver} as the holder yet. Check again with check_vault.`;
      return { content: [{ type: "text", text }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
    }

    if (name === "send_as_link") {
      const v = await handOverProblem(w, a.vault);
      if ("problem" in v) return refuse(`Not sent: ${v.problem}`);
      const r = await w.sendAsLink(v.id);
      const no = `No. ${v.id.padStart(4, "0")}`;
      // The link is the vault's key, so it appears once, in the text the agent reads, and not again in
      // the JSON copy or the structured result that clients log (internal audit G5).
      const result = { vault: v.id, linkAccount: r.linkAccount, keySavedAt: r.keyFile, txHashes: r.txHashes };
      const text = [
        `Vault ${no} is in a new Bearer link, sealed, with 0.2 NEAR for fees:`,
        r.link,
        "This link is the vault. Give it only to the person it's for, in a private message, and don't post or log it. Whoever opens it first can take the vault.",
        `Its key is also saved at ${r.keyFile}. This conversation's transcript holds the link too.`,
      ].join("\n");
      return { content: [{ type: "text", text }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
    }
    return null;
  }

  async function callTool(params: unknown) {
    const name = isObject(params) ? params.name : undefined;
    const a = args(params);
    if (writer && typeof name === "string" && WRITE_TOOLS.some((t) => t.name === name)) {
      try {
        const out = await callWrite(writer, name, a);
        if (out) return out;
      } catch (e) {
        if (e instanceof ParamsError) throw e;
        // The agent reads this: what failed, so it can check the vault before trying again.
        return refuse(`${name} failed: ${(e as Error).message?.slice(0, 300) ?? "unknown error"}. Check the vault with check_vault before trying again.`);
      }
    }
    if (name === "check_vault") {
      if (typeof a.vault !== "string" && typeof a.vault !== "number") throw new ParamsError("vault is required: a vault number, such as \"46\"");
      if (a.contents !== undefined && typeof a.contents !== "boolean") throw new ParamsError("contents must be true or false");
      const check = await deps.checkSeal(String(a.vault), { contents: a.contents !== false });
      return { content: [{ type: "text", text: describeCheck(check) }, { type: "text", text: JSON.stringify(check) }], structuredContent: check, isError: false };
    }
    if (name === "vaults_held_by") {
      if (typeof a.account !== "string" || !isAccountId(a.account)) throw new ParamsError("account must be a NEAR account id, such as alice.testnet");
      let ids: string[];
      try {
        ids = await deps.vaultsHeldBy(a.account);
      } catch (e) {
        return { content: [{ type: "text", text: `Couldn't read ${a.account}'s vaults: ${(e as Error).message}` }], isError: true };
      }
      const shown = ids.slice(0, HELD_LIMIT);
      const checks = await Promise.all(shown.map((id) => deps.checkSeal(id, { contents: false })));
      const vaults = checks.map((c) => ({ vault: c.vault, verdict: c.verdict, sealed: c.sealed, signaturesRequested: c.signaturesRequested, summary: c.summary, pageUrl: c.pageUrl }));
      const head = ids.length ? `${a.account} holds ${ids.length} vault${ids.length === 1 ? "" : "s"}${ids.length > shown.length ? `; the newest ${shown.length}:` : ":"}` : `${a.account} holds no vaults.`;
      const text = [head, ...vaults.map((v) => `- No. ${v.vault.padStart(4, "0")}: ${v.verdict}. ${v.summary}`)].join("\n");
      const result = { account: a.account, count: ids.length, vaults };
      return { content: [{ type: "text", text }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
    }
    if (offers && name === "list_offers") {
      let found: VaultOffer[];
      try {
        found = await offers.readOffers();
      } catch (e) {
        return refuse(`Couldn't read the offers on NEAR mainnet: ${(e as Error).message?.slice(0, 200)}`);
      }
      const shown = [...found].sort((x, y) => (BigInt(x.price) < BigInt(y.price) ? -1 : BigInt(x.price) > BigInt(y.price) ? 1 : 0)).slice(0, OFFERS_LIMIT);
      const results = await Promise.all(shown.map(async (o) => offerResult(o, await offers.checkOffer(o, { contents: true }))));
      const buyable = results.filter((r) => r.buyable).length;
      const head = found.length
        ? `${found.length} offer${found.length === 1 ? "" : "s"} published for vaults in NEAR Intents${found.length > shown.length ? `; the cheapest ${shown.length}` : ""}, ${buyable} buyable now:`
        : "No vaults are offered for sale on NEAR mainnet right now.";
      const text = [head, ...results.map(describeOffer)].join("\n\n");
      const result = { count: found.length, buyable, offers: results };
      return { content: [{ type: "text", text }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
    }
    if (offers && name === "check_offer") {
      if ((a.vault === undefined) === (a.offer === undefined)) throw new ParamsError("give either vault (a vault number) or offer (an offer's JSON), not both");
      let offer: VaultOffer | null;
      if (a.offer !== undefined) {
        offer = offers.parseOffer(a.offer);
        if (!offer) return refuse("That isn't a Bearer offer: it needs version 1, seller, vaultContract, tokenId, payToken, price, deadline and the signed half.");
      } else {
        if (typeof a.vault !== "string" && typeof a.vault !== "number") throw new ParamsError('vault must be a vault number, such as "46"');
        const id = normalizeVaultId(a.vault);
        if (!id) throw new ParamsError(`"${String(a.vault).slice(0, 40)}" isn't a vault number`);
        let found: VaultOffer[];
        try {
          found = await offers.readOffers();
        } catch (e) {
          return refuse(`Couldn't read the offers on NEAR mainnet: ${(e as Error).message?.slice(0, 200)}`);
        }
        offer = found.find((o) => o.tokenId === id) ?? null;
        if (!offer) {
          const result = { vault: id, offered: false };
          return { content: [{ type: "text", text: `No offer is published for vault No. ${id.padStart(4, "0")}: it isn't for sale through NEAR Intents now.` }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
        }
      }
      const r = offerResult(offer, await offers.checkOffer(offer, { contents: true }));
      const result = { offered: true, ...r };
      return { content: [{ type: "text", text: describeOffer(r) }, { type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
    }
    throw new ParamsError(`unknown tool: ${typeof name === "string" ? name.slice(0, 64) : "(none)"}`);
  }

  async function handle(msg: unknown): Promise<object | null> {
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map(handle))).filter((r): r is object => r !== null);
      return out.length ? out : null;
    }
    const m = (isObject(msg) ? msg : {}) as Message;
    const hasId = isObject(msg) && "id" in msg;
    const id: Id = typeof m.id === "string" || typeof m.id === "number" ? m.id : null;
    if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(id, -32600, "Invalid Request");
    if (!hasId) return null; // a notification, such as notifications/initialized: nothing to answer

    try {
      switch (m.method) {
        case "initialize": {
          const asked = isObject(m.params) ? m.params.protocolVersion : undefined;
          const protocolVersion = typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0];
          return ok(id, { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions });
        }
        case "ping":
          return ok(id, {});
        case "tools/list":
          return ok(id, { tools });
        case "tools/call":
          return ok(id, await callTool(m.params));
        default:
          return fail(id, -32601, `Method not found: ${m.method.slice(0, 64)}`);
      }
    } catch (e) {
      if (e instanceof ParamsError) return fail(id, -32602, `Invalid params: ${e.message}`);
      return fail(id, -32603, `Internal error: ${(e as Error).message?.slice(0, 200) ?? "unknown"}`);
    }
  }

  /** One line in, at most one line out. */
  async function handleLine(line: string): Promise<string | null> {
    if (!line.trim()) return null;
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      return JSON.stringify(fail(null, -32700, "Parse error"));
    }
    const out = await handle(msg);
    return out ? JSON.stringify(out) : null;
  }

  return { handle, handleLine };
}
