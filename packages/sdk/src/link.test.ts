import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base58, base64, hex } from "@scure/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LINK_NEAR, keyWallet, linkUrl, nearSecretKey, newLinkKey, parseLinkKey, sendLinkTransactions } from "./link";

describe("a link's key", () => {
  it("reads a seed, a whole link, or NEAR's ed25519: secret key, all to the same implicit account", () => {
    const k = newLinkKey();
    const seed = base58.encode(k.seed);
    expect(k.accountId).toBe(hex.encode(ed25519.getPublicKey(k.seed)));
    expect(parseLinkKey(seed)?.accountId).toBe(k.accountId);
    expect(parseLinkKey(linkUrl(k))?.accountId).toBe(k.accountId);
    expect(linkUrl(k)).toBe(`https://bearervault.xyz/claim#${seed}`);
    expect(parseLinkKey(nearSecretKey(k))?.accountId).toBe(k.accountId);
  });

  it("refuses a secret key whose public half doesn't match, and anything that isn't a key", () => {
    const a = newLinkKey();
    const b = newLinkKey();
    const mixed = `ed25519:${base58.encode(Uint8Array.from([...a.seed, ...b.publicKey]))}`;
    expect(parseLinkKey(mixed)).toBeNull();
    expect(parseLinkKey("not a key")).toBeNull();
    expect(parseLinkKey(base58.encode(new Uint8Array(16)))).toBeNull();
  });
});

describe("sending a vault as a link", () => {
  it("funds the link before it hands over the vault, and skips funding on a retry", () => {
    const txs = sendLinkTransactions({ tokenId: "57", link: "ab".repeat(32), funded: false, contract: "bearer.testnet" });
    expect(txs.map((t) => t.receiverId)).toEqual(["ab".repeat(32), "bearer.testnet"]);
    expect(txs[0].actions).toEqual([{ kind: "transfer", yocto: LINK_NEAR }]);
    expect(txs[1].actions[0]).toMatchObject({ kind: "call", call: { methodName: "nft_transfer", args: { receiver_id: "ab".repeat(32), token_id: "57" }, deposit: 1n } });
    expect(sendLinkTransactions({ tokenId: "57", link: "ab".repeat(32), funded: true, contract: "bearer.testnet" })).toHaveLength(1);
  });
});

describe("signing with a key", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("signs the transaction it sends with the account's key, at the next nonce", async () => {
    const key = { ...newLinkKey(), accountId: "bob.testnet" };
    const blockHash = base58.encode(new Uint8Array(32).fill(7));
    let signed: Uint8Array | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const { method, params } = JSON.parse(String(init?.body));
        const json = (result: unknown) => new Response(JSON.stringify({ result }));
        if (method === "query") return json({ nonce: 41, block_hash: "unused" });
        if (method === "block") return json({ header: { hash: blockHash } });
        if (method === "send_tx") {
          signed = base64.decode(params.signed_tx_base64);
          return json({ transaction: { hash: "TxHash" }, status: { SuccessValue: base64.encode(new TextEncoder().encode('"58"')) } });
        }
        throw new Error(`unexpected ${method}`);
      }),
    );
    const r = await keyWallet(key, "https://rpc.example").send("bearer.testnet", [
      { methodName: "create_vault", args: { name: "x", finish: "obsidian" }, gas: 60n * 10n ** 12n, deposit: 5n * 10n ** 22n },
    ]);
    expect(r).toEqual({ txHash: "TxHash", returnValue: "58" });
    const bytes = signed as unknown as Uint8Array;
    const tx = bytes.slice(0, bytes.length - 65);
    expect(bytes[tx.length]).toBe(0);
    expect(ed25519.verify(bytes.slice(tx.length + 1), sha256(tx), key.publicKey)).toBe(true);
    // The signer's id leads the transaction; the nonce follows the key: 41 + 1.
    const idLen = new DataView(tx.buffer, tx.byteOffset).getUint32(0, true);
    expect(new TextDecoder().decode(tx.slice(4, 4 + idLen))).toBe("bob.testnet");
    expect(new DataView(tx.buffer, tx.byteOffset).getBigUint64(4 + idLen + 1 + 32, true)).toBe(42n);
  });
});

describe("a refused transaction", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is sent once more, on a final block, when a node didn't know the block it named", async () => {
    const key = newLinkKey();
    const sends: number[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const { method } = JSON.parse(String(init?.body));
        const json = (body: unknown) => new Response(JSON.stringify(body));
        if (method === "query") return json({ result: { nonce: 1, block_hash: "unused" } });
        if (method === "block") return json({ result: { header: { hash: base58.encode(new Uint8Array(32)) } } });
        sends.push(sends.length);
        if (sends.length === 1) return json({ error: { name: "HANDLER_ERROR", data: { TxExecutionError: { InvalidTxError: "Expired" } } } });
        return json({ result: { transaction: { hash: "T" }, status: { SuccessValue: "" } } });
      }),
    );
    expect(await keyWallet(key, "https://rpc.example").transfer("bob.testnet", 1n)).toMatchObject({ txHash: "T" });
    expect(sends).toHaveLength(2);
  });
});
