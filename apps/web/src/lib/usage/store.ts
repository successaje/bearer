import { USAGE_EVENTS, usageDay, type UsageEvent } from "./events";

/**
 * Where counts are kept: one hash per UTC day, one field per event, in a Redis reached over REST
 * (Upstash, which Vercel's KV integration provides). Without one configured, a count is only a line
 * in the server's log.
 */
function store(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

const dayKey = (day: string) => `bearer:usage:${day}`;

async function command(s: { url: string; token: string }, args: string[]): Promise<unknown> {
  const response = await fetch(s.url, {
    method: "POST",
    headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error(`usage store answered ${response.status}`);
  return ((await response.json()) as { result?: unknown }).result;
}

/** Adds one to today's count for `name`. Never throws: a lost count is better than a failed request. */
export async function recordUsage(name: UsageEvent, now = new Date()): Promise<void> {
  const day = usageDay(now);
  console.log(JSON.stringify({ bearer_usage: name, day }));
  const s = store();
  if (!s) return;
  await command(s, ["HINCRBY", dayKey(day), name, "1"]).catch(() => undefined);
}

export type UsageDay = { day: string; counts: Partial<Record<UsageEvent, number>> };

/** The counts for the last `days` UTC days, oldest first. Null when no store is configured. */
export async function readUsage(days: number, now = new Date()): Promise<UsageDay[] | null> {
  const s = store();
  if (!s) return null;
  const out: UsageDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = usageDay(new Date(now.getTime() - i * 86_400_000));
    const flat = ((await command(s, ["HGETALL", dayKey(day)])) as string[] | null) ?? [];
    const counts: UsageDay["counts"] = {};
    for (let j = 0; j + 1 < flat.length; j += 2) {
      const name = flat[j] as UsageEvent;
      if ((USAGE_EVENTS as readonly string[]).includes(name)) counts[name] = Number(flat[j + 1]) || 0;
    }
    out.push({ day, counts });
  }
  return out;
}
