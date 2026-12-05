/**
 * Bearer's MCP server: two read-only tools an AI agent calls before it accepts a Bearer vault from
 * anyone (a sale, a link, a prize, another agent).
 *
 * MCP, the Model Context Protocol, is JSON-RPC 2.0; over stdio each message is one line of JSON.
 * This file is the whole protocol surface: `initialize`, `ping`, `tools/list` and `tools/call`, with
 * no dependency but @bearer/sdk, so it can be read in a few minutes.
 *
 * Read-only by construction: the tools call public view methods and public balance endpoints. There
 * is no key here, and nothing that could send a transaction.
 */
import { isAccountId, type SealCheck, type SealCheckOptions } from "@bearer/sdk/seal";

export const SERVER_INFO = { name: "bearer", title: "Bearer seal check", version: "0.1.0" };
/** Newest first. A client asking for one of these gets it; any other gets the newest. */
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
/** How many of an account's vaults `vaults_held_by` checks. */
export const HELD_LIMIT = 20;

export interface Deps {
  checkSeal(id: string, opts?: SealCheckOptions): Promise<SealCheck>;
  vaultsHeldBy(account: string): Promise<string[]>;
}

const INSTRUCTIONS = [
  "Bearer vaults are NEAR NFTs that control native Bitcoin, ETH and SOL at their own addresses.",
  "Before accepting one from anyone, call check_vault.",
  'Accept only on verdict "pass"; on "caution", read the reasons first; on "fail", don\'t accept it.',
  "A pass means nobody who held the vault before can take its coins out. It says nothing about what they're worth, and these are testnet coins.",
].join(" ");

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

export const TOOLS = [
  {
    name: "check_vault",
    title: "Check a Bearer vault before accepting it",
    description:
      "Reads, live from NEAR testnet and the vault's own chains: whether the vault is sealed, how many withdrawal signatures were ever requested for it (0 means none, on any chain, ever), who holds it and why, whether the contracts are locked, and the BTC, ETH and SOL at its addresses. Returns a verdict (pass, caution or fail), the reasons in plain words, and every fact with its source. Read-only: no wallet, no key, nothing sent.",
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
      properties: { account: { type: "string", description: "A NEAR account id, such as alice.testnet, or a 64-character implicit account." } },
      required: ["account"],
      additionalProperties: false,
    },
    annotations: { title: "List an account's Bearer vaults", ...READ_ONLY },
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
    lines.push(`Contents: ${c.contents.map((x) => `${x.confirmed} ${x.asset} on ${x.network}`).join("; ")}. Testnet coins have no market value.`);
  if (c.pageUrl) lines.push(`The same facts for a person: ${c.pageUrl}`);
  return lines.join("\n");
}

function args(params: unknown): Record<string, unknown> {
  const a = isObject(params) ? params.arguments : undefined;
  if (a === undefined) return {};
  if (!isObject(a)) throw new ParamsError("arguments must be an object");
  return a;
}

export function createHandler(deps: Deps) {
  async function callTool(params: unknown) {
    const name = isObject(params) ? params.name : undefined;
    const a = args(params);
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
          return ok(id, { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
        }
        case "ping":
          return ok(id, {});
        case "tools/list":
          return ok(id, { tools: TOOLS });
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
