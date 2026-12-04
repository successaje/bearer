import type { Finish, VaultView } from "@bearer/sdk";
import { ImageResponse } from "next/og";
import type { Contents } from "@/lib/card/rosette";
import { cardSvg, cardText } from "@/lib/nft/card-svg";

export const alt = "Bearer: pass the vault, not the coins. Three sealed vault cards, each drawn from its own keys.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * The site's link preview (a vault's own page has its own): what Bearer is in one line, and three
 * sealed cards fanned out. The cards are illustrations, not real vaults: made-up names, no numbers,
 * and contents chosen to show the colours (Bitcoin orange, Base blue, Solana purple to green).
 */
const CARDS: { name: string; finish: Finish; contents: Contents; rotate: number; left: number; top: number }[] = [
  { name: "Tournament prize", finish: "midnight", contents: { sol: 70, evm: 20, btc: 10 }, rotate: -13, left: 612, top: 96 },
  { name: "A gift for Ada", finish: "graphite", contents: { btc: 45, evm: 40, sol: 15 }, rotate: -4, left: 668, top: 196 },
  { name: "College fund", finish: "champagne", contents: { btc: 80, sol: 20 }, rotate: 7, left: 740, top: 300 },
];

const W = 400;
const H = Math.round(W / 1.586);

function illustration(name: string, finish: Finish, i: number): VaultView {
  // Only what the card drawing reads; the seed comes from the token id, as for a vault with no keys yet.
  return {
    token_id: `preview-${i}`,
    owner_id: "",
    state: { kind: "sealed" },
    signatures_requested: 0,
    withdrawal_count: 0,
    keys: null,
    btc_address: null,
    evm_address: null,
    sol_address: null,
    paths: { btc: "", evm: "", sol: "" },
    custody: [],
    created_at_ns: "0",
    name,
    finish,
  } as VaultView;
}

export default async function Image() {
  const cards = CARDS.map((c, i) => {
    const vault = illustration(c.name, c.finish, i);
    // The server that rasterises this has no system fonts: the SVG brings the shapes, and the words are
    // drawn over it with the image renderer's own font.
    const src = `data:image/svg+xml;base64,${Buffer.from(cardSvg(vault, { text: false, contents: c.contents })).toString("base64")}`;
    return { ...c, src, words: cardText(vault) };
  });
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "radial-gradient(62% 85% at 78% 52%, rgba(201,162,39,0.24), #0b0b0f 72%)",
          backgroundColor: "#0b0b0f",
          color: "#f4f4f5",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 80, top: 118, width: 520 }}>
          <div style={{ fontSize: 22, letterSpacing: 6, color: "#e8cd7a" }}>BEARER</div>
          <div style={{ fontSize: 66, fontWeight: 700, lineHeight: 1.04, marginTop: 22, letterSpacing: -2 }}>Pass the vault, not the coins.</div>
          <div style={{ fontSize: 26, color: "#a1a1aa", marginTop: 26, lineHeight: 1.35 }}>
            One NFT on NEAR that holds native Bitcoin, ETH and SOL. Hand it to anyone, sealed. They can check nothing was taken.
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 19, color: "#71717a", letterSpacing: 0.5 }}>bearer-near.vercel.app · NEAR testnet</div>
        </div>
        {cards.map((c) => (
          <div
            key={c.name}
            style={{
              display: "flex",
              position: "absolute",
              left: c.left,
              top: c.top,
              width: W,
              height: H,
              borderRadius: 21,
              transform: `rotate(${c.rotate}deg)`,
              boxShadow: "0 30px 60px rgba(0,0,0,0.55)",
            }}
          >
            <img src={c.src} width={W} height={H} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
            <div style={{ position: "absolute", left: 25, top: 27, fontSize: 11, fontWeight: 600, letterSpacing: 3, color: c.words.muted }}>BEARER</div>
            {/* Under the wordmark, not mid-card as on the site, so the fanned cards behind still show theirs. */}
            <div style={{ position: "absolute", left: 25, top: 47, fontSize: 21, fontWeight: 500, color: c.words.text, lineHeight: 1.15 }}>{c.name}</div>
          </div>
        ))}
      </div>
    ),
    size,
  );
}
