import type { ChainTag } from "@bearervault/sdk";

/**
 * The vault's own picture: a banknote-style guilloché rosette, drawn from the vault's keys and
 * coloured by what's inside it. Pure and deterministic (the same vault always draws the same), a
 * plain SVG string with no fonts unless `micro` is given, so the web card, the token's `media`
 * that wallets show and the link-preview image all draw it with this one function.
 *
 * The pattern is seeded by the vault's derived keys, which nobody chooses: a copy can reuse a
 * vault's name and finish, but not its rosette.
 */

/** Ink per chain, as on the chain icons; Solana's is its purple-to-green gradient. */
export const CHAIN_INK: Record<ChainTag, string> = { btc: "#F7931A", evm: "#3B76FF", sol: "#9945FF" };
/** Deeper inks for the light finishes (champagne, ivory), where the bright ones wash out. */
const CHAIN_INK_ON_LIGHT: Record<ChainTag, string> = { btc: "#B35A00", evm: "#1C47C9", sol: "#6E24D6" };
const SOL_GRADIENT: [string, string] = ["#9945FF", "#14F195"];
const SOL_GRADIENT_ON_LIGHT: [string, string] = ["#6E24D6", "#0B9A5E"];
const ORDER: ChainTag[] = ["btc", "evm", "sol"];

/** What's inside, in USD per chain. `null` while it isn't known yet. */
export type Contents = Partial<Record<ChainTag, number>> | null;

/** A 53-bit string hash (cyrb53), then a small PRNG (mulberry32) seeded from it. */
function hash(s: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) * 4294967296 + (h1 >>> 0);
}

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** One closed polar curve, ρ(θ) = base + a·sin(nθ), in a 100-unit box. */
function wave(base: number, a: number, n: number, steps: number) {
  let d = "";
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = base + a * Math.sin(n * t);
    d += `${i ? "L" : "M"}${f1(r * Math.cos(t))} ${f1(r * Math.sin(t))}`;
  }
  return `${d}Z`;
}

/** A short, stable id for a string, for SVG ids that must differ between vaults on one page. */
export const shortId = (s: string) => hash(s).toString(36).slice(0, 8);

interface Band {
  /** The one wave this band repeats. */
  d: string;
  /** How many copies, each turned by `step` degrees: together they weave the band's lattice. */
  copies: number;
  step: number;
  width: number;
}

const cache = new Map<string, { bands: Band[] }>();

/**
 * The rosette's shape for a seed: three woven bands and a scalloped rim. Each band is one sine wave
 * round a circle, repeated by turning it a fraction of a lobe, which is how a guilloché lathe cuts
 * the lattice on a banknote; only the wave is stored, so the drawing stays a few kilobytes.
 */
export function rosettePaths(seed: string) {
  let paths = cache.get(seed);
  if (!paths) {
    if (cache.size > 300) cache.clear();
    cache.set(seed, (paths = drawPaths(seed)));
  }
  return paths;
}

function drawPaths(seed: string) {
  const rand = prng(hash(seed));
  const pick = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const band = (base: number, a: number, n: number, copies: number, width: number): Band => ({
    d: wave(base, a, n, Math.max(120, n * 10)),
    copies,
    step: 360 / n / copies,
    width,
  });
  const rim = pick(36, 52);
  return {
    bands: [
      band(pick(68, 72), pick(11, 15), pick(9, 15), 4, 0.75),
      band(pick(42, 46), pick(8, 11), pick(6, 10), 3, 0.7),
      band(pick(18, 21), pick(5, 7), pick(4, 7), 3, 0.65),
      { d: wave(88, 1.6, rim, rim * 6), copies: 2, step: 180 / rim, width: 0.55 },
    ],
  };
}

/** A pie slice from `a0` to `a1` (radians, clockwise from the top), wide enough to cover the rosette. */
function wedge(a0: number, a1: number) {
  const R = 110;
  const p = (a: number) => `${f1(R * Math.sin(a))} ${f1(-R * Math.cos(a))}`;
  return `M0 0L${p(a0)}A${R} ${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}Z`;
}

/** Each chain's share of the value, in a fixed order; empty if nothing is inside (or not known). */
export function shares(contents: Contents) {
  if (!contents) return [];
  const total = ORDER.reduce((s, c) => s + Math.max(0, contents[c] ?? 0), 0);
  if (total <= 0) return [];
  return ORDER.filter((c) => (contents[c] ?? 0) > 0).map((c) => ({ chain: c, share: (contents[c] as number) / total }));
}

export interface RosetteOptions {
  seed: string;
  /** Where to draw it, in the host SVG's units. */
  cx: number;
  cy: number;
  r: number;
  contents: Contents;
  /** The finish's own ink, for an empty vault or one not read yet. */
  ink: string;
  /** Prefix for ids, unique per drawing on a page. */
  p: string;
  /** Faded: the vault was opened and can't change hands. */
  dim?: boolean;
  /** A light finish: deeper inks. */
  light?: boolean;
  /** Microprint around the rim; needs a font, so leave it out where none is available. */
  micro?: string | null;
  /**
   * The medallion at the centre, like the portrait on a banknote: the vault's emoji, or its initials.
   * Needs a font (and an emoji font), so leave it out where none is available.
   */
  portrait?: Portrait | null;
}

export type Portrait = { kind: "emoji" | "initials"; text: string };

/** The rosette as an SVG `<g>`, ready to drop into any `<svg>`. */
export function rosetteSvg({ seed, cx, cy, r, contents, ink, p, dim = false, light = false, micro = null, portrait = null }: RosetteOptions) {
  const { bands } = rosettePaths(seed);
  const parts = shares(contents);
  const known = contents !== null;
  const empty = known && parts.length === 0;
  const k = r / 100;
  const sol = light ? SOL_GRADIENT_ON_LIGHT : SOL_GRADIENT;
  // With a portrait, the innermost band makes way for it, as the portrait takes a banknote's centre.
  const shape = bands
    .map((b, i) => {
      if (portrait && i === 2) return "";
      const copies = Array.from({ length: b.copies - 1 }, (_, j) => `<use href="#${p}-b${i}" transform="rotate(${Math.round((j + 1) * b.step * 100) / 100})"/>`);
      return `<path id="${p}-b${i}" d="${b.d}" stroke-width="${b.width}"/>${copies.join("")}`;
    })
    .join("");

  // The shape is defined once and drawn per chain through a wedge, so a vault with 60% Bitcoin is
  // 60% orange around the dial; the finish's ink underneath keeps the pattern whole.
  const defs: string[] = [
    `<g id="${p}-r" fill="none">${shape}</g>`,
    `<linearGradient id="${p}-sol" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${sol[0]}"/><stop offset="1" stop-color="${sol[1]}"/></linearGradient>`,
  ];
  const layers: string[] = [`<use href="#${p}-r" stroke="${ink}" stroke-opacity="${empty ? 0.42 : known ? 0.22 : 0.34}"/>`];
  let a = 0;
  for (const { chain, share } of parts) {
    const color = chain === "sol" ? `url(#${p}-sol)` : (light ? CHAIN_INK_ON_LIGHT : CHAIN_INK)[chain];
    if (share >= 0.999) {
      layers.push(`<use href="#${p}-r" stroke="${color}" stroke-opacity="0.95"/>`);
      break;
    }
    const a1 = a + share * Math.PI * 2;
    defs.push(`<clipPath id="${p}-w-${chain}"><path d="${wedge(a, a1)}"/></clipPath>`);
    layers.push(`<use href="#${p}-r" stroke="${color}" stroke-opacity="0.95" clip-path="url(#${p}-w-${chain})"/>`);
    a = a1;
  }
  const microprint = micro
    ? `<path id="${p}-mp" d="M0 -93.5A93.5 93.5 0 1 1 -0.01 -93.5" fill="none"/><text font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="2.5" letter-spacing="0.35" fill="${ink}" fill-opacity="0.55"><textPath href="#${p}-mp">${escapeXml(fill(micro, 230))}</textPath></text>`
    : "";

  // The middle band never comes closer than 31 units, so a medallion of 20 sits clear of it.
  const medallion = portrait
    ? `<circle r="20" fill="${ink}" fill-opacity="0.06" stroke="${ink}" stroke-opacity="0.45" stroke-width="0.45"/><circle r="17.6" fill="none" stroke="${ink}" stroke-opacity="0.3" stroke-width="0.25" stroke-dasharray="0.6 0.9"/>${
        portrait.kind === "emoji"
          ? `<text y="1" text-anchor="middle" dominant-baseline="central" font-size="21">${escapeXml(portrait.text)}</text>`
          : `<text y="0.6" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif, -apple-system, Helvetica, Arial, sans-serif" font-size="13" font-weight="600" letter-spacing="0.6" fill="${ink}">${escapeXml(portrait.text)}</text>`
      }`
    : "";
  return `<g transform="translate(${f1(cx)} ${f1(cy)}) scale(${k})"${dim ? ' opacity="0.5"' : ""}><defs>${defs.join("")}</defs>${layers.join("")}${microprint}${medallion}</g>`;
}

/** Repeats `s` (with a separator) to about `chars` long, for microprint that wraps the rim. */
function fill(s: string, chars: number) {
  const unit = `${s} · `;
  return unit.repeat(Math.ceil(chars / unit.length)).slice(0, chars);
}

function escapeXml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
