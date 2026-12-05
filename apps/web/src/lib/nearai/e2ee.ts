/**
 * NEAR AI Cloud's end-to-end encryption, protocol v4, ECDSA suite: a question is encrypted in the
 * browser to a model key that the enclave's attestation vouches for, and only that enclave can
 * read it. The answer comes back encrypted under a key derived from the same exchange, which only
 * the browser and the enclave hold. Bearer's server, which adds the API key and relays the request,
 * sees ciphertext, padded sizes and timing.
 *
 * Followed byte for byte from NEAR AI's guide (docs.near.ai/cloud/guides/e2ee-chat-completions)
 * and wire spec (github.com/nearai/inference-proxy, docs/e2ee.md), and tested against the spec's
 * published test vectors (`__fixtures__/e2ee-v4-ecdsa.json`). The ECDSA suite: secp256k1 ECDH (the
 * shared secret is the X coordinate), HKDF-SHA256 with info `ecdsa_encryption`, AES-256-GCM with a
 * 12-byte nonce. Bearer uses it because its attestation and reply-signature checks already work
 * with NEAR AI's ECDSA keys (attest.ts).
 *
 * Pure functions, no network. Works in browsers and Node alike.
 */
import { gcm } from "@noble/ciphers/aes.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";

export const E2EE_VERSION = 4;
/** The ECDSA suite's id, in every AAD. */
const SUITE = 0x01;
export const CHAT_PATH = "/v1/chat/completions";

const utf8 = (s: string) => new TextEncoder().encode(s);

function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function u64be(n: bigint) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n);
  return b;
}

/** Strict hex: even length, hex digits only, not empty. */
export function strictHex(s: unknown, field: string): Uint8Array {
  if (typeof s !== "string" || s.length === 0 || s.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(s)) throw new Error(`Invalid hex in ${field}`);
  return hex.decode(s.toLowerCase());
}

/* ---------- Padme padding ---------- */

/** Padme: pads a length up so its size leaks only O(log log n) bits. */
export function padmeLen(length: number): number {
  if (length <= 1) return length;
  const e = Math.floor(Math.log2(length));
  const s = Math.floor(Math.log2(e)) + 1;
  const z = e - s;
  if (z <= 0) return length;
  const step = 2 ** z;
  return Math.ceil(length / step) * step;
}

/** Padme, then up to a whole number of blocks (256 bytes for requests, 64 for responses). */
export function paddedFrameLen(unpadded: number, minBlock: number): number {
  const padded = Math.max(padmeLen(unpadded), minBlock);
  return Math.ceil(padded / minBlock) * minBlock;
}

/* ---------- keys ---------- */

/** A secp256k1 public key as the AAD carries it: 65 bytes, 0x04, X, Y. Accepts 64 or 65 bytes. */
export function canonicalKey(pub: Uint8Array): Uint8Array {
  if (pub.length === 64) return concat([4], pub);
  if (pub.length === 65 && pub[0] === 4) return pub;
  throw new Error(`A secp256k1 public key is 64 or 65 bytes, not ${pub.length}`);
}

/** secp256k1 ECDH: the X coordinate of the shared point, refused if it's all zeros. */
export function sharedSecret(secretKey: Uint8Array, publicKey: Uint8Array): Uint8Array {
  const x = secp256k1.getSharedSecret(secretKey, canonicalKey(publicKey), true).slice(1);
  if (x.every((b) => b === 0)) throw new Error("Non-contributory shared secret");
  return x;
}

/* ---------- the request ---------- */

export function requestAad(replyKey: Uint8Array, endpointPath: string, model: string, stream: boolean): Uint8Array {
  return concat(utf8("nearai-e2ee-request-v4"), [SUITE], canonicalKey(replyKey), [0], utf8(endpointPath), [0], utf8(model), [0, stream ? 1 : 0]);
}

/** What the browser keeps to read the answer: never sent, never shown. */
export interface ReplyContext {
  sharedSecret: Uint8Array;
  requestNonce: Uint8Array;
  replyKey: Uint8Array;
  endpointPath: string;
  stream: boolean;
}

export interface EncryptedRequest {
  /** The exact outer JSON to send: `model`, `stream` and `encrypted_request`, nothing else. */
  outerBody: string;
  /** `X-Client-Pub-Key`: the reply key, 64 bytes in hex. */
  clientPublicKey: string;
  /** `X-Model-Pub-Key`: the attested model key, as the attestation report gives it. */
  modelPublicKey: string;
  context: ReplyContext;
}

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/**
 * Encrypts a whole chat request to the attested model key. The inner body is the full request:
 * model, messages, sampling settings. It's framed with the time and a fresh nonce, padded, and
 * sealed with AES-256-GCM under a key from a one-time ECDH exchange.
 */
export function encryptRequest(o: {
  inner: Record<string, unknown> & { model: string };
  modelPublicKey: string;
  stream?: boolean;
  endpointPath?: string;
  now?: number;
}): EncryptedRequest {
  const stream = o.stream ?? false;
  const endpointPath = o.endpointPath ?? CHAT_PATH;
  if (o.inner.stream !== undefined && o.inner.stream !== stream) throw new Error("The inner and outer stream flags differ");
  const modelKey = canonicalKey(strictHex(o.modelPublicKey, "model public key"));

  const replySecret = secp256k1.utils.randomSecretKey();
  const replyKey = secp256k1.getPublicKey(replySecret, false);
  const requestNonce = random(16);
  const inner = utf8(JSON.stringify({ ...o.inner, stream }));
  const header = 1 + 8 + 16 + 4;
  const frame = new Uint8Array(paddedFrameLen(header + inner.length, 256));
  frame[0] = 0x04;
  frame.set(u64be(BigInt(Math.floor((o.now ?? Date.now()) / 1000))), 1);
  frame.set(requestNonce, 9);
  new DataView(frame.buffer).setUint32(25, inner.length);
  frame.set(inner, 29);

  const ephemeralSecret = secp256k1.utils.randomSecretKey();
  const ephemeralPublic = secp256k1.getPublicKey(ephemeralSecret, false);
  const secret = sharedSecret(ephemeralSecret, modelKey);
  const key = hkdf(sha256, secret, undefined, utf8("ecdsa_encryption"), 32);
  const nonce = random(12);
  const ciphertext = gcm(key, nonce, requestAad(replyKey, endpointPath, o.inner.model, stream)).encrypt(frame);

  return {
    outerBody: JSON.stringify({ model: o.inner.model, stream, encrypted_request: hex.encode(concat(ephemeralPublic, nonce, ciphertext)) }),
    clientPublicKey: hex.encode(replyKey.slice(1)),
    modelPublicKey: o.modelPublicKey.toLowerCase(),
    context: { sharedSecret: secret, requestNonce, replyKey, endpointPath, stream },
  };
}

/* ---------- the response ---------- */

export function responseKey(secret: Uint8Array, salt: Uint8Array, replyKey: Uint8Array, requestNonce: Uint8Array): Uint8Array {
  const info = concat(utf8("nearai-e2ee-response-key-v4"), [SUITE], canonicalKey(replyKey), [0], requestNonce);
  return hkdf(sha256, secret, salt, info, 32);
}

export function responseAad(
  c: Pick<ReplyContext, "replyKey" | "requestNonce" | "endpointPath" | "stream">,
  salt: Uint8Array,
  frameKind: number,
  chunkSeq: bigint,
  isFinal: boolean,
): Uint8Array {
  return concat(
    utf8("nearai-e2ee-response-v4"),
    [SUITE],
    canonicalKey(c.replyKey),
    [0],
    c.requestNonce,
    [0],
    salt,
    [0],
    utf8(c.endpointPath),
    [0, c.stream ? 1 : 0, 0, frameKind, 0],
    u64be(chunkSeq),
    [isFinal ? 1 : 0],
  );
}

/** One encrypted response frame, authenticated and unpadded, as the JSON inside it. */
export function decryptFrame(blobHex: string, c: ReplyContext, frameKind = 1, chunkSeq = 0n, isFinal = true): unknown {
  const raw = strictHex(blobHex, "encrypted_response");
  if (raw.length < 16 + 12 + 16) throw new Error("Response blob too short");
  const salt = raw.slice(0, 16);
  const nonce = raw.slice(16, 28);
  const frame = gcm(responseKey(c.sharedSecret, salt, c.replyKey, c.requestNonce), nonce, responseAad(c, salt, frameKind, chunkSeq, isFinal)).decrypt(raw.slice(28));
  if (frame.length < 4) throw new Error("Truncated response frame");
  const innerLen = new DataView(frame.buffer, frame.byteOffset).getUint32(0);
  const end = 4 + innerLen;
  if (innerLen === 0 || end > frame.length || frame.length !== paddedFrameLen(end, 64)) throw new Error("Invalid response frame length");
  for (let i = end; i < frame.length; i++) if (frame[i] !== 0) throw new Error("Non-zero padding in the response frame");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame.slice(4, end)));
}

const OUTER_KEYS = new Set(["id", "object", "created", "model", "service_tier", "usage", "encrypted_response"]);
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * The completion inside a non-streaming v4 response. The outer envelope may carry only routing and
 * billing metadata beside the ciphertext; anything else is refused, and only the authenticated
 * inner JSON is returned.
 */
export function decryptCompletion(outerText: string, c: ReplyContext): Record<string, unknown> & { id: string } {
  const outer: unknown = JSON.parse(outerText);
  if (!isObject(outer)) throw new Error("Expected a JSON object");
  for (const [k, v] of Object.entries(outer)) {
    if (!OUTER_KEYS.has(k)) throw new Error(`Unexpected field outside the encryption: ${k}`);
    if (k === "encrypted_response" || v === null || v === undefined) continue;
    if (k === "id" && (typeof v !== "string" || !v)) throw new Error("Invalid outer id");
    if ((k === "object" || k === "model" || k === "service_tier") && typeof v !== "string") throw new Error(`Invalid outer ${k}`);
    if (k === "created" && !Number.isSafeInteger(v)) throw new Error("Invalid outer created");
    if (k === "usage" && !isObject(v)) throw new Error("Invalid outer usage");
  }
  const inner = decryptFrame(outer.encrypted_response as string, c);
  if (!isObject(inner)) throw new Error("Expected a JSON object inside");
  if (typeof inner.id !== "string" || !inner.id) throw new Error("The completion has no authenticated id");
  if (outer.id !== undefined && outer.id !== null && outer.id !== inner.id) throw new Error("The outer id doesn't match the authenticated one");
  return inner as Record<string, unknown> & { id: string };
}

/** SHA-256 in hex, of a string's UTF-8 bytes: what the enclave's signature covers. */
export const sha256Hex = (s: string | Uint8Array) => hex.encode(sha256(typeof s === "string" ? utf8(s) : s));
