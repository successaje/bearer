/**
 * A vault's name as it may be shown. The locked contract checks only a name's length, so a name can
 * carry control characters and Unicode direction overrides that make it read as something else in a
 * wallet or on a page (internal audit A4). Those are removed; joiners stay, since emoji need them.
 */
const HIDDEN = /[\u0000-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function cleanName(name: string | null | undefined): string | null {
  if (name == null) return null;
  const clean = name.replace(HIDDEN, "").trim();
  return clean || null;
}
