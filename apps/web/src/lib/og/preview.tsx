/**
 * Link previews (Open Graph and X cards, 1200 × 630) in one style: the words on the left, a picture
 * of the idea on the right, dark like the home page's preview. Rendered by `next/og`, which has no
 * system fonts: SVGs bring the shapes, and every word is drawn by the image renderer itself.
 *
 * The cards in previews are either a real vault, read live, or illustrations with made-up names and
 * no numbers, as on the home page.
 */
/* eslint-disable @next/next/no-img-element -- next/og draws these on the server; there is no browser to lazy-load in */
import type { Finish, VaultView } from "@bearervault/sdk";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import type { Contents } from "@/lib/card/rosette";
import { cardSvg, cardText, sealSvg } from "@/lib/nft/card-svg";

export const PREVIEW_SIZE = { width: 1200, height: 630 };
export const PREVIEW_TYPE = "image/png";

const GOLD = "#e8cd7a";
const INK = "#0b0b0f";
const svgSrc = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

/** A sealed vault for a picture: only what the card drawing reads. */
export function illustration(name: string, finish: Finish, key: string, ownerId = ""): VaultView {
  return {
    token_id: `preview-${key}`,
    owner_id: ownerId,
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

/* ---------- the page ---------- */

export function previewImage(o: { kicker: string; title: string; subtitle: string; art: ReactNode; textWidth?: number; network?: "testnet" | "mainnet" }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "radial-gradient(62% 85% at 78% 52%, rgba(201,162,39,0.22), #0b0b0f 72%)",
          backgroundColor: INK,
          color: "#f4f4f5",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 80, top: 0, bottom: 0, justifyContent: "center", width: o.textWidth ?? 490 }}>
          <div style={{ fontSize: 22, letterSpacing: 6, color: GOLD }}>{o.kicker}</div>
          <div style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.05, marginTop: 22, letterSpacing: -2 }}>{o.title}</div>
          <div style={{ fontSize: 26, color: "#a1a1aa", marginTop: 24, lineHeight: 1.35 }}>{o.subtitle}</div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 19, color: "#71717a", letterSpacing: 0.5 }}>bearervault.xyz · NEAR {o.network ?? "testnet"}</div>
        </div>
        {o.art}
      </div>
    ),
    PREVIEW_SIZE,
  );
}

/* ---------- pictures ---------- */

/** One vault card, 540 × 340, with its words drawn over the SVG: a real vault or an illustration. */
export function VaultCard({ vault, contents, left = 625, top = 145, rotate = 0 }: { vault: VaultView; contents?: Contents; left?: number; top?: number; rotate?: number }) {
  const words = cardText(vault);
  const src = svgSrc(cardSvg(vault, { text: false, contents: contents ?? null }));
  return (
    <div
      style={{
        display: "flex",
        position: "absolute",
        left,
        top,
        width: 540,
        height: 340,
        borderRadius: 28,
        boxShadow: "0 40px 80px rgba(0,0,0,0.6)",
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <img src={src} width={540} height={340} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
      {words.band ? (
        // The band's label, turned to run up the strap (x = 84 + 6.9 of 158.6 card units).
        <div
          style={{
            position: "absolute",
            left: Math.round((540 * 90.9) / 158.6) - 170,
            top: 170 - 7,
            width: 340,
            height: 14,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            transform: "rotate(-90deg)",
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: 2,
            color: "#4a3c17",
          }}
        >
          {words.band}
        </div>
      ) : null}
      <div style={{ position: "absolute", left: 33, top: 37, fontSize: 15, fontWeight: 600, letterSpacing: 4, lineHeight: 1, color: words.muted }}>BEARER</div>
      <div style={{ position: "absolute", left: 33, top: 164 - (words.lines.length - 1) * 16, display: "flex", flexDirection: "column" }}>
        {words.lines.map((l) => (
          <div key={l} style={{ fontSize: words.lines.length > 1 ? 26 : 29, fontWeight: 500, lineHeight: 1.12, color: words.text }}>
            {l}
          </div>
        ))}
        {vault.token_id.startsWith("preview-") ? null : <div style={{ marginTop: 8, fontSize: 16, lineHeight: 1, color: words.muted }}>{words.serial}</div>}
      </div>
      <div
        style={{
          position: "absolute",
          left: 33,
          top: 277,
          height: 31,
          display: "flex",
          alignItems: "center",
          padding: "0 14px",
          borderRadius: 16,
          border: `1px solid rgba(${words.pill.rgb},0.55)`,
          backgroundColor: `rgba(${words.pill.rgb},0.18)`,
          fontSize: 11.5,
          fontWeight: 600,
          letterSpacing: 1.1,
          color: vault.finish === "champagne" || vault.finish === "ivory" ? (words.opened ? words.muted : "#14532d") : words.pill.color,
        }}
      >
        {words.state}
      </div>
    </div>
  );
}

const FAN: { name: string; finish: Finish; contents: Contents; rotate: number; left: number; top: number }[] = [
  { name: "Tournament prize", finish: "midnight", contents: { sol: 70, evm: 20, btc: 10 }, rotate: -13, left: 612, top: 96 },
  { name: "A gift for Ada", finish: "graphite", contents: { btc: 45, evm: 40, sol: 15 }, rotate: -4, left: 668, top: 196 },
  { name: "College fund", finish: "champagne", contents: { btc: 80, sol: 20 }, rotate: 7, left: 740, top: 300 },
];

/** Three illustrative cards fanned out, as on the home page's preview. */
export function FanArt() {
  const W = 400;
  const H = Math.round(W / 1.586);
  return (
    <>
      {FAN.map((c, i) => {
        const vault = illustration(c.name, c.finish, `fan-${i}`);
        const words = cardText(vault);
        return (
          <div
            key={c.name}
            style={{ display: "flex", position: "absolute", left: c.left, top: c.top, width: W, height: H, borderRadius: 21, transform: `rotate(${c.rotate}deg)`, boxShadow: "0 30px 60px rgba(0,0,0,0.55)" }}
          >
            <img src={svgSrc(cardSvg(vault, { text: false, contents: c.contents }))} width={W} height={H} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
            <div style={{ position: "absolute", left: 25, top: 27, fontSize: 11, fontWeight: 600, letterSpacing: 3, color: words.muted }}>BEARER</div>
            <div style={{ position: "absolute", left: 25, top: 47, fontSize: 21, fontWeight: 500, color: words.text, lineHeight: 1.15 }}>{c.name}</div>
          </div>
        );
      })}
    </>
  );
}

/** The wax seal, large: intact, or broken in two once opened. */
function seal(opened: boolean, size: number) {
  return svgSrc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">${sealSvg(opened, 0, 0, 100, opened ? "o" : "s")}</svg>`);
}

export function SealArt() {
  return (
    <div style={{ display: "flex", position: "absolute", left: 700, top: 125, width: 380, height: 380, alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", position: "absolute", width: 380, height: 380, borderRadius: 190, border: "1.5px solid rgba(232,205,122,0.25)" }} />
      <img src={seal(false, 300)} width={300} height={300} alt="" />
    </div>
  );
}

/** Sealed, then opened: the one rule, as two seals. */
export function SealPairArt() {
  const item = (opened: boolean, label: string, note: string) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 230 }}>
      <img src={seal(opened, 190)} width={190} height={190} alt="" />
      <div style={{ marginTop: 22, fontSize: 24, fontWeight: 600, color: opened ? "#a1a1aa" : GOLD }}>{label}</div>
      <div style={{ marginTop: 8, fontSize: 18, color: "#a1a1aa", textAlign: "center" }}>{note}</div>
    </div>
  );
  return (
    <div style={{ display: "flex", position: "absolute", left: 640, top: 150, width: 520, alignItems: "flex-start", justifyContent: "space-between" }}>
      {item(false, "Sealed", "Can change hands. Can't be signed for.")}
      <div style={{ display: "flex", marginTop: 78, fontSize: 40, color: "#71717a" }}>→</div>
      {item(true, "Opened", "Can be withdrawn. Never changes hands.")}
    </div>
  );
}

const TICK = svgSrc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#2BB673" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`);

/** A short list of checks, each ticked. */
export function ChecksArt({ items }: { items: string[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 690, top: 0, bottom: 0, justifyContent: "center", width: 440 }}>
      {items.map((t) => (
        <div key={t} style={{ display: "flex", alignItems: "center", marginTop: 14, padding: "18px 22px", borderRadius: 18, backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div style={{ display: "flex", width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(31,157,85,0.18)", border: "1px solid rgba(31,157,85,0.6)", alignItems: "center", justifyContent: "center" }}>
            {/* The renderer's font has no check mark, so it's drawn. */}
            <img src={TICK} width={18} height={18} alt="" />
          </div>
          <div style={{ display: "flex", marginLeft: 18, fontSize: 24, color: "#f4f4f5" }}>{t}</div>
        </div>
      ))}
    </div>
  );
}
