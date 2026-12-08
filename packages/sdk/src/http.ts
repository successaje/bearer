/**
 * `fetch` with a time limit. Without one, a connection that stalls holds a read, or a withdrawal
 * between its request and its broadcast, for minutes until the operating system gives up.
 *
 * Errors say which kind they are, so callers can tell "no answer yet" from "refused": a timeout's
 * message starts `TIMEOUT:` and a connection failure's `NETWORK:`. After either, a request that
 * changes state (sending a transaction) may or may not have arrived, so check before repeating it.
 */

/** How long any one request may take, headers and body together. */
export const REQUEST_TIMEOUT_MS = 20_000;

export async function timedFetch(url: string, init: RequestInit = {}, ms = REQUEST_TIMEOUT_MS): Promise<Response> {
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url.slice(0, 60);
    }
  })();
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    const name = (e as { name?: string } | null)?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new Error(`TIMEOUT: ${host} didn't answer within ${ms / 1000} s`);
    throw new Error(`NETWORK: couldn't reach ${host} (${String((e as Error)?.message ?? e).slice(0, 120)})`);
  }
}
