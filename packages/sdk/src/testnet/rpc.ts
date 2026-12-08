/** Plain JSON-RPC and REST over `fetch`, so the adapter runs in browsers, Node and edge runtimes alike. */
import { timedFetch } from "../http";

export class RpcError extends Error {
  constructor(
    readonly method: string,
    readonly detail: unknown,
  ) {
    super(`${method}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }
}

/**
 * At most this many requests in flight to one endpoint. A page of a dozen vaults asks each chain about
 * every one of them at once, and public testnet endpoints (Solana devnet's above all) answer such a
 * burst with 429s; queued, the same reads finish a moment later instead of failing.
 */
const MAX_IN_FLIGHT = 4;
/** A 429 is retried this many times, waiting longer each time. */
const RETRIES_ON_429 = 4;
const lanes = new Map<string, { active: number; waiting: (() => void)[] }>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function inLane<R>(url: string, run: () => Promise<R>): Promise<R> {
  const key = new URL(url).host;
  let lane = lanes.get(key);
  if (!lane) lanes.set(key, (lane = { active: 0, waiting: [] }));
  if (lane.active < MAX_IN_FLIGHT) lane.active++;
  else await new Promise<void>((r) => lane.waiting.push(r)); // the slot is handed over, not re-counted
  try {
    return await run();
  } finally {
    const next = lane.waiting.shift();
    if (next) next();
    else lane.active--;
  }
}

/** Fetches in the endpoint's lane, with a time limit, retrying a 429 after a growing, jittered wait. */
async function politeFetch(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await inLane(url, () => timedFetch(url, init));
    if (res.status !== 429 || attempt >= RETRIES_ON_429) return res;
    await sleep(500 * 2 ** attempt + Math.random() * 400);
  }
}

export async function jsonRpc<T>(url: string, method: string, params: unknown): Promise<T> {
  const res = await politeFetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "bearer", method, params }),
  });
  const body = await res.json().catch(() => null);
  if (!body) throw new RpcError(method, `HTTP ${res.status}`);
  const err = body.error ?? body.result?.error;
  if (err) throw new RpcError(method, err);
  return body.result as T;
}

export async function getJson<T>(url: string): Promise<T | null> {
  const res = await politeFetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new RpcError(`GET ${url}`, await res.text());
  return (await res.json()) as T;
}

const decoder = new TextDecoder();
const encoder = new TextEncoder();
/** UTF-8, then base64, the same in browsers and Node (both have btoa). */
const toBase64 = (s: string) => btoa(Array.from(encoder.encode(s), (b) => String.fromCharCode(b)).join(""));

/** NEAR's view calls and account checks, read at `final` finality unless asked otherwise. */
export class NearRpc {
  constructor(readonly url: string) {}

  query<T>(params: Record<string, unknown>, finality: "final" | "optimistic" = "final") {
    return jsonRpc<T>(this.url, "query", { finality, ...params });
  }

  async view<T>(contractId: string, method: string, args: object = {}, finality: "final" | "optimistic" = "optimistic"): Promise<T> {
    const r = await this.query<{ result: number[] }>(
      { request_type: "call_function", account_id: contractId, method_name: method, args_base64: toBase64(JSON.stringify(args)) },
      finality,
    );
    return JSON.parse(decoder.decode(new Uint8Array(r.result))) as T;
  }

  async accountExists(accountId: string) {
    try {
      await this.query({ request_type: "view_account", account_id: accountId });
      return true;
    } catch (e) {
      if (e instanceof RpcError && /UNKNOWN_ACCOUNT|does not exist/i.test(JSON.stringify(e.detail))) return false;
      throw e;
    }
  }
}
