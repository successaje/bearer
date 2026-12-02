/**
 * Marks on the card's face, as SVG in its 158.6 × 100 box: the paper band round a vault one of
 * Bearer's contracts holds, and the stamp on one whose loan is overdue. Shared by the web card and
 * the token's SVG.
 */

/** A kraft-paper band wrapped round the card, like a bank strap, saying which contract holds it. */
/** `withText: false` leaves the label off, for a renderer that draws words itself (no system fonts). */
export function bandSvg(label: string, light: boolean, x = 84, withText = true) {
  const text = label.toUpperCase().replace(/[&<>"']/g, "");
  return `<g>
    <rect x="${x - 0.6}" y="0" width="12.2" height="100" fill="#000" fill-opacity="${light ? 0.08 : 0.25}"/>
    <rect x="${x}" y="0" width="11" height="100" fill="${light ? "#d9c99c" : "#e6dab8"}"/>
    <line x1="${x + 1.1}" y1="0" x2="${x + 1.1}" y2="100" stroke="#6b5a2e" stroke-opacity="0.35" stroke-width="0.25"/>
    <line x1="${x + 9.9}" y1="0" x2="${x + 9.9}" y2="100" stroke="#6b5a2e" stroke-opacity="0.35" stroke-width="0.25"/>
    ${withText ? `<text transform="translate(${x + 6.9} 50) rotate(-90)" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="3.1" font-weight="700" letter-spacing="0.55" fill="#4a3c17">${text}</text>` : ""}
  </g>`;
}

/** A rubber stamp over the rosette: the loan on it is overdue, so the lender can take it. */
export function stampSvg(light: boolean) {
  const ink = light ? "#c2361b" : "#ff6a4d";
  return `<g transform="translate(121 60) rotate(-11)" opacity="0.92">
    <rect x="-21" y="-6.4" width="42" height="12.8" rx="1.6" fill="none" stroke="${ink}" stroke-width="1.1"/>
    <rect x="-19.4" y="-4.8" width="38.8" height="9.6" rx="1" fill="none" stroke="${ink}" stroke-width="0.4"/>
    <text x="0" y="2.2" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="6" font-weight="800" letter-spacing="1" fill="${ink}">OVERDUE</text>
  </g>`;
}
