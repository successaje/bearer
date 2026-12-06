import { IS_SIMULATED } from "@/lib/config";
import type { UsageEvent } from "./events";

/** A visitor who has asked not to be tracked isn't counted at all. */
function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

/**
 * Counts one step of the funnel. The whole request is the event's name: there is no field to put an
 * account, a vault or a link in. Never throws and never waits, so a count can't break or slow what
 * it counts. The simulated demo isn't counted.
 */
export function track(name: UsageEvent): void {
  try {
    if (IS_SIMULATED || typeof navigator === "undefined" || optedOut()) return;
    const body = new Blob([name], { type: "text/plain" });
    if (!navigator.sendBeacon?.("/api/usage", body)) {
      void fetch("/api/usage", { method: "POST", body: name, keepalive: true, credentials: "omit" }).catch(() => undefined);
    }
  } catch {
    // Counting is never worth an error.
  }
}

/** Counts a step once per tab, however often the page that reports it is shown. */
export function trackOnce(name: UsageEvent): void {
  try {
    const key = `bearer:usage:${name}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // No storage (a private window, say): count it anyway.
  }
  track(name);
}
