/**
 * Bearer's E2EE v4 against NEAR AI's own published test vectors (ECDSA suite), and a round trip in
 * which the test plays the enclave's side of the protocol.
 */
import { gcm } from "@noble/ciphers/aes.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { describe, expect, it } from "vitest";
import vectors from "./__fixtures__/e2ee-v4-ecdsa.json";
import {
  canonicalKey,
  decryptCompletion,
  decryptFrame,
  encryptRequest,
  padmeLen,
  paddedFrameLen,
  requestAad,
  responseAad,
  responseKey,
  sharedSecret,
  type ReplyContext,
} from "./e2ee";

const v = vectors.ecdsa;
const h = (s: string) => hex.decode(s);

/** The enclave's side: open a request with the model's secret key. */
function openRequest(encryptedRequestHex: string, modelSecret: Uint8Array, aad: Uint8Array) {
  const raw = h(encryptedRequestHex);
  const secret = sharedSecret(modelSecret, raw.slice(0, 65));
  const key = hkdf(sha256, secret, undefined, new TextEncoder().encode("ecdsa_encryption"), 32);
  const frame = gcm(key, raw.slice(65, 77), aad).decrypt(raw.slice(77));
  const view = new DataView(frame.buffer, frame.byteOffset);
  const len = view.getUint32(25);
  return {
    secret,
    frame,
    version: frame[0],
    unixSecs: view.getBigUint64(1),
    requestNonce: frame.slice(9, 25),
    inner: JSON.parse(new TextDecoder().decode(frame.slice(29, 29 + len))),
    padding: frame.slice(29 + len),
  };
}

/** The enclave's side: seal a JSON response for the client. */
function sealResponse(body: unknown, c: ReplyContext, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const json = new TextEncoder().encode(JSON.stringify(body));
  const frame = new Uint8Array(paddedFrameLen(4 + json.length, 64));
  new DataView(frame.buffer).setUint32(0, json.length);
  frame.set(json, 4);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = gcm(responseKey(c.sharedSecret, salt, c.replyKey, c.requestNonce), nonce, responseAad(c, salt, 1, 0n, true)).encrypt(frame);
  return hex.encode(new Uint8Array([...salt, ...nonce, ...ct]));
}

describe("Padme padding, as NEAR AI's vectors give it", () => {
  it.each(vectors.padme_cases)("pads $input bytes", ({ input, padme, req_padded, resp_padded }) => {
    expect(padmeLen(input)).toBe(padme);
    expect(paddedFrameLen(input, 256)).toBe(req_padded);
    expect(paddedFrameLen(input, 64)).toBe(resp_padded);
  });
});

describe("NEAR AI's ECDSA test vectors", () => {
  const reply = h(v.canonical_reply_public_key_hex);

  it("builds the request's associated data byte for byte", () => {
    expect(hex.encode(requestAad(reply, v.endpoint_path, v.model, false))).toBe(v.request.aad_hex);
    expect(hex.encode(canonicalKey(h(v.client_public_key_header_hex)))).toBe(v.canonical_reply_public_key_hex);
  });

  it("derives the vector's shared secret, and its request opens to the vector's frame", () => {
    const opened = openRequest(v.request.ciphertext_hex, h(v.model_private_key_hex), h(v.request.aad_hex));
    expect(hex.encode(opened.secret)).toBe(v.request.shared_secret_hex);
    expect(opened.version).toBe(4);
    expect(opened.unixSecs).toBe(BigInt(v.unix_secs));
    expect(hex.encode(opened.requestNonce)).toBe(v.request_nonce_hex);
    expect(opened.inner).toEqual(v.request.inner_json);
    expect(opened.frame.length).toBe(256);
    expect(opened.padding.every((b: number) => b === 0)).toBe(true);
  });

  it("derives the response key and associated data, and opens the vector's response", () => {
    const c: ReplyContext = {
      sharedSecret: h(v.request.shared_secret_hex),
      requestNonce: h(v.request_nonce_hex),
      replyKey: reply,
      endpointPath: v.endpoint_path,
      stream: false,
    };
    const salt = h(v.response_salt_hex);
    expect(hex.encode(responseKey(c.sharedSecret, salt, c.replyKey, c.requestNonce))).toBe(v.json_response.response_key_hex);
    expect(hex.encode(responseAad(c, salt, 1, 0n, true))).toBe(v.json_response.aad_hex);
    expect(decryptFrame(v.json_response.ciphertext_hex, c)).toEqual(v.json_response.plaintext);
  });
});

describe("a private question, end to end with a stand-in enclave", () => {
  const modelSecret = secp256k1.utils.randomSecretKey();
  const modelPublic = hex.encode(secp256k1.getPublicKey(modelSecret, false).slice(1));
  const inner = { model: "z-ai/glm-5.3-flash", messages: [{ role: "user", content: "The seller says it holds 0.5 ETH. Does it?" }], max_tokens: 300 };

  it("only the enclave's key opens the question, and only the browser reads the answer", () => {
    const req = encryptRequest({ inner, modelPublicKey: modelPublic });
    const outer = JSON.parse(req.outerBody);
    expect(Object.keys(outer).sort()).toEqual(["encrypted_request", "model", "stream"]);
    expect(req.outerBody).not.toContain("seller");
    expect(req.clientPublicKey).toHaveLength(128);

    const aad = requestAad(h(req.clientPublicKey), "/v1/chat/completions", inner.model, false);
    const opened = openRequest(outer.encrypted_request, modelSecret, aad);
    expect(opened.inner).toEqual({ ...inner, stream: false });
    expect(Math.abs(Number(opened.unixSecs) - Date.now() / 1000)).toBeLessThan(5);
    expect(() => openRequest(outer.encrypted_request, secp256k1.utils.randomSecretKey(), aad)).toThrow();
    // Bound to its model and stream flag: the enclave refuses it under another.
    expect(() => openRequest(outer.encrypted_request, modelSecret, requestAad(h(req.clientPublicKey), "/v1/chat/completions", "other/model", false))).toThrow();

    const completion = { id: "chatcmpl-1", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: "It does." } }] };
    const envelope = JSON.stringify({ id: "chatcmpl-1", object: "chat.completion", model: inner.model, usage: { total_tokens: 5 }, encrypted_response: sealResponse(completion, req.context) });
    expect(decryptCompletion(envelope, req.context)).toEqual(completion);
  });

  it("refuses an answer that was tampered with, padded oddly or dressed in plaintext", () => {
    const req = encryptRequest({ inner, modelPublicKey: modelPublic });
    const completion = { id: "chatcmpl-2", choices: [] };
    const blob = sealResponse(completion, req.context);
    const flipped = `${blob.slice(0, -2)}${blob.endsWith("0") ? "1" : "0"}`;
    expect(() => decryptCompletion(JSON.stringify({ encrypted_response: flipped }), req.context)).toThrow();
    expect(() => decryptCompletion(JSON.stringify({ encrypted_response: blob, choices: [] }), req.context)).toThrow("Unexpected field");
    expect(() => decryptCompletion(JSON.stringify({ id: "chatcmpl-other", encrypted_response: blob }), req.context)).toThrow("outer id");
    // Another request's key can't read it: the response key comes from this exchange only.
    const other = encryptRequest({ inner, modelPublicKey: modelPublic });
    expect(() => decryptCompletion(JSON.stringify({ encrypted_response: blob }), other.context)).toThrow();
  });

  it("refuses keys of the wrong shape", () => {
    expect(() => encryptRequest({ inner, modelPublicKey: "00" })).toThrow();
    expect(() => encryptRequest({ inner, modelPublicKey: "zz".repeat(64) })).toThrow();
  });
});
