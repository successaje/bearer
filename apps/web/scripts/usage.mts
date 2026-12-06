/**
 * Prints Bearer's usage counts for the last days (default 14), one row per UTC day:
 *   pnpm --filter web usage [days]
 * Reads the same store the site writes to, so it needs KV_REST_API_URL and KV_REST_API_TOKEN (or
 * the UPSTASH_REDIS_REST_ pair) in .env.local. Read-only. See docs/features/usage.md.
 */
import { USAGE_EVENTS } from "@/lib/usage/events";
import { readUsage } from "@/lib/usage/store";

const days = Math.min(Math.max(Number(process.argv[2]) || 14, 1), 90);
const usage = await readUsage(days);
if (!usage) {
  console.error("No usage store is configured: set KV_REST_API_URL and KV_REST_API_TOKEN. Until then counts are only lines in the server's log.");
  process.exit(1);
}
const used = USAGE_EVENTS.filter((name) => usage.some((d) => d.counts[name]));
if (!used.length) {
  console.log(`Nothing counted in the last ${days} days.`);
  process.exit(0);
}
const width = Math.max(...used.map((n) => n.length));
console.log(["day       ", ...used.map((n) => n.padStart(width))].join("  "));
for (const d of usage) console.log([d.day, ...used.map((n) => String(d.counts[n] ?? 0).padStart(width))].join("  "));
console.log(["total     ", ...used.map((n) => String(usage.reduce((sum, d) => sum + (d.counts[n] ?? 0), 0)).padStart(width))].join("  "));
