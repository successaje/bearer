/**
 * The browser code Bearer's privacy rests on: a link's key, the sealed note it carries, the
 * holders' signed message, and what "Send as a link" asks the wallet to sign. Each test pins down a
 * claim the docs make.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { base58, base64, hex } from "@scure/base";
import { describe, expect, it } from "vitest";
import { reminderIcs } from "@/lib/calendar";
import { payloadHash, signWithSeed, verifySignature } from "@/lib/holders/nep413";
import { newLinkKey, parseLinkKey } from "@/lib/vault/bearer-link";
import { MAX_NOTE, noteCall, openNote, sealNote } from "@/lib/vault/sealed-note";
import { LINK_NEAR, linkFunding, NOTE_NEAR, sendLinkTransactions } from "@/lib/vault/send-link";

describe("a Bearer link's key", () => {
  it("is a 32-byte seed whose NEAR account is its public key in hex", () => {
    const key = newLinkKey();
    expect(key.seed).toHaveLength(32);
    expect(key.accountId).toBe(hex.encode(ed25519.getPublicKey(key.seed)));
    expect(key.accountId).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reads the seed after the #, or a NEAR secret key, and nothing else", () => {
    const key = newLinkKey();
    const seed = base58.encode(key.seed);
    expect(parseLinkKey(seed)?.accountId).toBe(key.accountId);
    expect(parseLinkKey(`#${seed}`)?.accountId).toBe(key.accountId);
    const secret = new Uint8Array(64);
    secret.set(key.seed);
    secret.set(key.publicKey, 32);
    expect(parseLinkKey(`ed25519:${base58.encode(secret)}`)?.accountId).toBe(key.accountId);
    // A secret key whose second half isn't its own public key is refused, not trusted.
    secret.set(newLinkKey().publicKey, 32);
    expect(parseLinkKey(`ed25519:${base58.encode(secret)}`)).toBeNull();
    expect(parseLinkKey("not a key")).toBeNull();
    expect(parseLinkKey(base58.encode(new Uint8Array(31)))).toBeNull();
  });

  it("is different every time", () => {
    const keys = new Set(Array.from({ length: 50 }, () => newLinkKey().accountId));
    expect(keys.size).toBe(50);
  });
});

describe("a sealed note", () => {
  const text = "Happy 18th, Zara. This was always yours.";

  it("opens with the link's key, for its own vault only", async () => {
    const key = newLinkKey();
    const sealed = await sealNote(key.seed, "46", text);
    expect(await openNote(key.seed, "46", sealed)).toBe(text);
    expect(await openNote(newLinkKey().seed, "46", sealed)).toBeNull();
    expect(await openNote(key.seed, "47", sealed)).toBeNull();
  });

  it("is ciphertext on chain: no words, and a fresh IV each time", async () => {
    const key = newLinkKey();
    const a = await sealNote(key.seed, "46", text);
    const b = await sealNote(key.seed, "46", text);
    expect(a.startsWith("bn1:")).toBe(true);
    expect(a).not.toContain("Zara");
    expect(atob(a.slice(4))).not.toContain("Zara");
    expect(a).not.toBe(b);
  });

  it("refuses anything tampered with", async () => {
    const key = newLinkKey();
    const sealed = await sealNote(key.seed, "46", text);
    const raw = Uint8Array.from(atob(sealed.slice(4)), (c) => c.charCodeAt(0));
    raw[raw.length - 1] ^= 1;
    const tampered = `bn1:${btoa(String.fromCharCode(...raw))}`;
    expect(await openNote(key.seed, "46", tampered)).toBeNull();
    expect(await openNote(key.seed, "46", "bn2:whatever")).toBeNull();
  });

  it("keeps at most 500 characters and refuses an empty note", async () => {
    const key = newLinkKey();
    const sealed = await sealNote(key.seed, "1", "x".repeat(MAX_NOTE + 50));
    expect(await openNote(key.seed, "1", sealed)).toHaveLength(MAX_NOTE);
    await expect(sealNote(key.seed, "1", "   ")).rejects.toThrow();
  });

  it("is written by the link's own account, under its own name in SocialDB", () => {
    const call = noteCall("abc123", "46", "bn1:xyz");
    expect(call.methodName).toBe("set");
    expect(call.args).toEqual({ data: { abc123: { bearer: { notes: { "46": "bn1:xyz" } } } } });
  });
});

describe("the holders' signed message (NEP-413)", () => {
  it("hashes as NEAR Intents' Verifier does: its own test vector verifies", () => {
    const publicKey = hex.decode("e2e9cb7ac57cb46d4da1ce1d1cc2c33bdfe17407c517916b522724a8ea2c6c50");
    const signature = hex.decode(
      "e2ff6254871a3fec1853c167b42f0f14248c4cf7fef5452dc24d8dbdc5c4bf183ab707322b4d782d5f5a05571bae476c5f7ee41c473f3002e600865e46b75d0f",
    );
    expect(ed25519.verify(signature, payloadHash("Hello, world!", new Uint8Array(32), "intents.near"), publicKey)).toBe(true);
  });

  it("verifies only for the message, nonce and recipient that were signed", () => {
    const key = newLinkKey();
    const nonce = crypto.getRandomValues(new Uint8Array(32));
    const { publicKey, signature } = signWithSeed(key.seed, key.publicKey, "Open vault No. 0046", nonce, "bearer-near.vercel.app");
    expect(verifySignature(signature, publicKey, "Open vault No. 0046", nonce, "bearer-near.vercel.app")).toBe(true);
    expect(verifySignature(signature, publicKey, "Open vault No. 0047", nonce, "bearer-near.vercel.app")).toBe(false);
    expect(verifySignature(signature, publicKey, "Open vault No. 0046", new Uint8Array(32), "bearer-near.vercel.app")).toBe(false);
    expect(verifySignature(signature, publicKey, "Open vault No. 0046", nonce, "evil.example")).toBe(false);
  });

  it("refuses a weak all-zero key and signature, which verify any message by default", () => {
    const zeroKey = `ed25519:${base58.encode(new Uint8Array(32))}`;
    const zeroSig = base64.encode(new Uint8Array(64));
    for (const m of ["Open vault No. 0046", "Open vault No. 0047", "anything"]) {
      expect(verifySignature(zeroSig, zeroKey, m, new Uint8Array(32), "bearer-near.vercel.app")).toBe(false);
    }
  });
});

describe("Send as a link", () => {
  it("asks the wallet for NEAR to the link first, then the vault", () => {
    const [fund, hand] = sendLinkTransactions({ tokenId: "57", link: "ab".repeat(32), funded: false, withNote: true, contract: "bearer.testnet" });
    expect(fund).toEqual({ receiverId: "ab".repeat(32), actions: [{ kind: "transfer", yocto: LINK_NEAR + NOTE_NEAR }] });
    expect(hand.receiverId).toBe("bearer.testnet");
    expect(hand.actions[0]).toMatchObject({ kind: "call", call: { methodName: "nft_transfer", args: { receiver_id: "ab".repeat(32), token_id: "57" }, deposit: 1n } });
  });

  it("only moves the vault when the link is already funded", () => {
    const txs = sendLinkTransactions({ tokenId: "57", link: "ab".repeat(32), funded: true, withNote: false, contract: "bearer.testnet" });
    expect(txs).toHaveLength(1);
    expect(txs[0].receiverId).toBe("bearer.testnet");
    expect(linkFunding(false)).toBe(LINK_NEAR);
  });
});

describe("a calendar reminder", () => {
  it("is a valid calendar file made on the device: CRLF lines of at most 75 bytes, text escaped", () => {
    const ics = reminderIcs(
      {
        uid: "switch-46",
        title: "Check in on vault No. 0046; it goes to bob.testnet, otherwise",
        description: "A long description with commas, semicolons; and a newline\nthat must be escaped, and a ✨ that's more than one byte, repeated to force folding.",
        url: "https://bearer-near.vercel.app/v/46",
        start: new Date("2026-12-24T10:00:00Z"),
      },
      new Date("2026-12-05T00:00:00Z"),
    );
    expect(ics.endsWith("\r\n")).toBe(true);
    const lines = ics.split("\r\n").slice(0, -1);
    for (const line of lines) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("SUMMARY:Check in on vault No. 0046\\; it goes to bob.testnet\\, otherwise");
    expect(unfolded).toContain("DTSTART:20261224T100000Z");
    expect(unfolded).toContain("newline\\nthat must");
    expect(unfolded).toMatch(/BEGIN:VALARM[\s\S]*TRIGGER:-PT1440M/);
  });
});
