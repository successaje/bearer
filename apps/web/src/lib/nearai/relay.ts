/**
 * Bearer's relay for end-to-end encrypted questions (server only). The browser encrypts a question
 * to the attested model key (e2ee.ts); this adds the NEAR AI API key and passes the bytes on
 * unchanged, then hands back the encrypted answer, byte for byte, with the enclave's signature
 * receipt. It can't read either: what it sees is the model's name, the two public keys, padded
 * sizes and timing. It refuses anything but a v4 envelope for Bearer's model, so the key can't be
 * used for other requests in plaintext.
 */
import { fetchSignature, NEAR_AI_API } from "./attest";
import { E2EE_VERSION, strictHex } from "./e2ee";

/** The outer envelope may hold only these, as E2EE v4 requires. */
const OUTER_KEYS = new Set(["model", "stream", "encrypted_request"]);
/** A question and the vault's facts fit in a few kilobytes; this leaves room and no more. */
export const MAX_BODY = 64 * 1024;

export interface RelayRequest {
  /** The exact outer JSON, as the browser hashed it. */
  body: string;
  /** `X-Client-Pub-Key`: 64-byte secp256k1 key in hex. */
  clientPublicKey: string;
  /** `X-Model-Pub-Key`: the attested model key in hex. */
  modelPublicKey: string;
}

export interface RelayAnswer {
  status: number;
  /** The exact response bytes, base64: the browser hashes them for the signature. */
  response: string;
  signature: Awaited<ReturnType<typeof fetchSignature>> | null;
}

/** Throws unless this is a non-streaming v4 envelope for `model` and two well-formed keys. */
export function checkRelayRequest(r: unknown, model: string): RelayRequest {
  const req = r as Partial<RelayRequest> | null;
  if (!req || typeof req.body !== "string" || typeof req.clientPublicKey !== "string" || typeof req.modelPublicKey !== "string") throw new Error("Expected body, clientPublicKey and modelPublicKey");
  if (req.body.length > MAX_BODY) throw new Error("Too large");
  const outer = JSON.parse(req.body) as Record<string, unknown>;
  if (!outer || typeof outer !== "object" || Array.isArray(outer)) throw new Error("Expected a JSON object");
  for (const k of Object.keys(outer)) if (!OUTER_KEYS.has(k)) throw new Error(`Only an encrypted envelope is relayed, not ${k}`);
  if (outer.model !== model) throw new Error(`Only ${model} is relayed`);
  if (outer.stream !== false) throw new Error("Only non-streaming requests are relayed");
  strictHex(outer.encrypted_request, "encrypted_request");
  if (strictHex(req.clientPublicKey, "client key").length !== 64) throw new Error("The client key is 64 bytes");
  if (![64, 65].includes(strictHex(req.modelPublicKey, "model key").length)) throw new Error("The model key is 64 or 65 bytes");
  return { body: req.body, clientPublicKey: req.clientPublicKey.toLowerCase(), modelPublicKey: req.modelPublicKey.toLowerCase() };
}

/** Sends the envelope to NEAR AI with the API key, and returns the answer and its signature receipt untouched. */
export async function relayEncrypted(req: RelayRequest, apiKey: string): Promise<RelayAnswer> {
  const res = await fetch(`${NEAR_AI_API}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      "accept-encoding": "identity",
      "x-signing-algo": "ecdsa",
      "x-client-pub-key": req.clientPublicKey,
      "x-model-pub-key": req.modelPublicKey,
      "x-encryption-version": String(E2EE_VERSION),
      "x-no-aliasing": "true",
    },
    body: req.body,
    cache: "no-store",
    signal: AbortSignal.timeout(150_000),
  });
  const bytes = new Uint8Array(await res.arrayBuffer());
  let id: string | null = null;
  try {
    const outer = JSON.parse(new TextDecoder().decode(bytes)) as { id?: unknown };
    id = typeof outer.id === "string" ? outer.id : null;
  } catch {
    id = null;
  }
  const model = (JSON.parse(req.body) as { model: string }).model;
  const signature = res.ok && id ? await fetchSignature(id, model, apiKey).catch(() => null) : null;
  return { status: res.status, response: Buffer.from(bytes).toString("base64"), signature };
}
