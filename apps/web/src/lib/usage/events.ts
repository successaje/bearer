/**
 * The only things Bearer counts about its own use: how many times each step of the funnel happened,
 * per day. An event is one of these names and nothing else. No account, no vault number, no address,
 * no page, no cookie and no id, so a count can never be traced to a person or a link.
 */
export const USAGE_EVENTS = [
  "visit",
  "wallet_connected",
  "create_opened",
  "vault_created",
  "vault_transferred",
  "link_sent",
  "link_opened",
  "link_passed_on",
  "seal_broken",
  "vault_listed",
  "vault_bought",
  "loan_requested",
  "loan_funded",
] as const;

export type UsageEvent = (typeof USAGE_EVENTS)[number];

export function isUsageEvent(name: unknown): name is UsageEvent {
  return typeof name === "string" && (USAGE_EVENTS as readonly string[]).includes(name);
}

/** The UTC day a count belongs to, `YYYY-MM-DD`. */
export function usageDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}
