/**
 * A seal badge: "Bearer No. 0046 | sealed · 0 signatures", drawn from a live seal check, for a
 * market listing, a README, a prize page or a post. It shows the seal, not the contents: what it
 * says can't go stale in a way that matters, because a seal only ever breaks once.
 */
import type { SealCheck } from "@bearervault/sdk/seal";

const COLORS = { pass: "#2f7a4f", caution: "#a8741a", fail: "#9b3a32", unknown: "#6b6862" } as const;
const INK = "#1f1e1b";
const GOLD = "#d6b25e";

/** What the badge says, and in which colour. */
export function badgeText(check: SealCheck | null, id: string): { label: string; message: string; color: string } {
  const label = check?.exists ? `Bearer No. ${check.vault.padStart(4, "0")}` : "Bearer";
  if (!check) return { label, message: "not on a chain", color: COLORS.unknown };
  if (check.exists === null) return { label: `Bearer No. ${id.padStart(4, "0")}`, message: "couldn't read", color: COLORS.unknown };
  if (!check.exists) return { label, message: "no such vault", color: COLORS.unknown };
  if (!check.sealed) return { label, message: "opened · can't change hands", color: COLORS.fail };
  if (check.verdict === "fail") return { label, message: "don't accept", color: COLORS.fail };
  const sigs = `sealed · ${check.signaturesRequested} signatures`;
  return check.verdict === "pass" ? { label, message: sigs, color: COLORS.pass } : { label, message: `${sigs} · look first`, color: COLORS.caution };
}

/** Rough Verdana 11px advance widths; `textLength` then pins the text to exactly this width. */
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    if ("il.,:;'|!·".includes(ch)) w += 3.6;
    else if (ch === " ") w += 3.9;
    else if ("mwMW".includes(ch)) w += 10.2;
    else if (/[A-Z]/.test(ch)) w += 7.6;
    else if (/[0-9]/.test(ch)) w += 7;
    else if ("ftrj".includes(ch)) w += 4.4;
    else w += 6.6;
  }
  return Math.round(w);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function sealBadge(check: SealCheck | null, id: string): string {
  const { label, message, color } = badgeText(check, id);
  const lw = textWidth(label);
  const mw = textWidth(message);
  const left = 24 + lw + 8; // the seal ring, then the label
  const right = 8 + mw + 8;
  const width = left + right;
  const title = `${label}: ${message}`;
  const text = (s: string, x: number, w: number) =>
    `<text x="${x}" y="15" fill="#000" fill-opacity=".25" textLength="${w}">${esc(s)}</text><text x="${x}" y="14" textLength="${w}">${esc(s)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<linearGradient id="g" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-opacity=".08"/></linearGradient>
<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)"><rect width="${left}" height="20" fill="${INK}"/><rect x="${left}" width="${right}" height="20" fill="${color}"/><rect width="${width}" height="20" fill="url(#g)"/></g>
<circle cx="12" cy="10" r="5.2" fill="none" stroke="${GOLD}" stroke-width="1.6"/><circle cx="12" cy="10" r="2" fill="${GOLD}"/>
<g fill="#fff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" text-rendering="geometricPrecision">${text(label, 24, lw)}${text(message, left + 8, mw)}</g>
</svg>`;
}
