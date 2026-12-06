"use client";

import { useEffect } from "react";
import { trackOnce } from "@/lib/usage/track";

/** Counts one visit per tab. It reports no page: a page's address can carry a vault's number. */
export function VisitBeacon() {
  useEffect(() => trackOnce("visit"), []);
  return null;
}
