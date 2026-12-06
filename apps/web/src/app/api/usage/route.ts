/**
 * Counts how often each step of Bearer's funnel happens, and nothing about who did it.
 *
 * POST <event name>  The body is one name from a fixed list (lib/usage/events) as plain text.
 *                    Anything else is refused, so there is nowhere to send an account, a vault or a
 *                    link's key. Nothing from the request is kept: no address, no headers, no cookie.
 *
 * The caller's address is used only to slow down junk, in memory, as on the NEAR AI routes.
 */
import { IS_SIMULATED } from "@/lib/config";
import { rateLimit } from "@/lib/nearai/rate-limit";
import { isUsageEvent } from "@/lib/usage/events";
import { recordUsage } from "@/lib/usage/store";

/** The longest event name is far shorter; a body past this isn't one. */
const MAX_BODY = 64;
const allow = rateLimit(60, 3_000);

const done = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request) {
  if (IS_SIMULATED) return done(204);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return done(413);
  const name = (await request.text().catch(() => "")).slice(0, MAX_BODY + 1);
  if (!isUsageEvent(name)) return done(400);
  if (!allow(request)) return done(429);
  await recordUsage(name);
  return done(204);
}
