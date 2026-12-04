# Card art: the vault's own picture

**Status:** prototype on `next` (2 Dec 2026), not on `main`.

The card is still the object you hold: it flips to show who held it, prints as a certificate and
hands over by QR code. Its face used to carry a stock drawing picked from the vault's name (a gift
box, a piggy bank, a rocket), so two vaults with similar names looked the same, and an empty vault
looked like a full one. Now the face is drawn from the vault itself:

- **A rosette from its keys.** A banknote-style guilloché rosette whose shape (lobes, amplitudes,
  how many strands weave each band) comes from the vault's derived keys, which nobody chooses. A
  copy can reuse a vault's name and finish, but not its rosette. The same vault always draws the
  same rosette: on the site, in the NFT image wallets show (`/nft/[id].svg`) and in the link
  preview (`/v/[id]` Open Graph image).
- **Coloured by what's inside.** Each chain takes its share of the dial, clockwise from the top, in
  proportion to its USD value: Bitcoin orange, Base blue, Solana purple to green. An empty vault
  is bare lines in the finish's own ink; until its addresses have been read, the lines are ink too.
- **Its state, as marks on the card.** The wax seal is intact while sealed and split once opened,
  and an opened vault's rosette fades. While one of Bearer's contracts holds the vault, a kraft paper
  band is wrapped round the card, like a bank strap: "Held by the market", "Pledged for a loan",
  "Scheduled gift", "In a switch", "Standing payments". A loan past its due date gets an "Overdue"
  stamp.
- **Microprint.** The vault's number runs round the rim in type too small to read at a glance, as on
  a banknote (left out of the link preview, which is drawn without fonts).

Under the card, the market, lending and My vaults tiles no longer repeat the name and number the
card already shows; they keep the price or value, the seller or borrower, and the status.

## How it's drawn

- `apps/web/src/lib/card/rosette.ts`: the pattern. Each band is one sine wave round a circle,
  ρ(θ) = base + a·sin(nθ), repeated by turning it a fraction of a lobe, which is how a guilloché
  lathe cuts the lattice on a banknote. Only the wave is stored, so a card's drawing is about 10 KB;
  the colours are the same shape drawn again through a wedge per chain. Pure and deterministic, a
  plain SVG string, so it works in the page, in an `<img>` in a wallet, and when the link preview
  is rasterised on a server.
- `apps/web/src/lib/card/vault-art.ts`: what's drawn from a vault (the seed from its keys, the USD
  per chain from the observations, which contract holds it). `lib/card/marks.ts`: the band and the
  stamp.
- `components/card/bearer-card.tsx` (the web card) and `lib/nft/card-svg.ts` (the token's image and
  the link preview) both call them. The token's image is drawn in ink only: it doesn't read the
  vault's balances, which would make every wallet's image request a round of chain reads.

## Names and emoji

The locked contract stores only a name (at most 32 bytes) and a finish. The create form's "What's
it for?" still puts an emoji at the front of the name ("🎂 Theo's birthday"). On the card, that
emoji becomes the rosette's portrait, in a medallion where the innermost band would be, like the
portrait on a banknote, and the name is printed without it. A name with no emoji gets its initials
there instead. The token's SVG shows the portrait too; the link preview leaves it out, since it's
drawn with no emoji font.
`lib/vault/category.ts` still reads the category from the name; the old per-category drawings
(`lib/vault/category-art.ts`) are no longer drawn.
