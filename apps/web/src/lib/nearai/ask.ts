/**
 * Asking an open model in NEAR AI Cloud's confidential enclaves, and believing the answer only with
 * its proof. Server only. Every question goes the same way:
 *
 * 1. attest the model's enclaves with a fresh nonce (attest.ts: Intel, NVIDIA, code, binding);
 * 2. if that passed, ask, recording the exact bytes sent and received;
 * 3. check the reply's signature recovers to the key the attestation bound to the enclave.
 *
 * Used by the loan risk note (risk-note.ts) and the acceptance check (accept-check.ts).
 */
import { attestModel, checkSignature, fetchSignature, NEAR_AI_API, newNonce, sha256Hex } from "./attest";
import type { ModelEvidence, SignatureCheck } from "./types";

/** An open model NEAR AI serves from its own TEEs (not a proxied closed model). */
export const NEAR_AI_MODEL = process.env.NEAR_AI_MODEL || "z-ai/glm-5.3-flash";

export interface AttestedReply {
  model: string;
  evidence: ModelEvidence;
  /** The model's reply as text; empty if the attestation failed and it wasn't asked. */
  raw: string;
  signature: SignatureCheck | null;
  /** The exact bytes sent and received, so anyone can hash them again. */
  requestBody: string;
  responseBody: string;
  requestHash: string;
  responseHash: string;
  chatId: string | null;
  /** ISO time. */
  at: string;
}

/** Attests, then asks for one JSON object, then checks the reply's signature. Refuses to ask an unattested model. */
export async function askAttested(system: string, user: string, apiKey: string, model = NEAR_AI_MODEL): Promise<AttestedReply> {
  const evidence = await attestModel(model, newNonce());
  const base: AttestedReply = {
    model,
    evidence,
    raw: "",
    signature: null,
    requestBody: "",
    responseBody: "",
    requestHash: "",
    responseHash: "",
    chatId: null,
    at: new Date().toISOString(),
  };
  if (!evidence.ok) return base;

  // The exact bytes sent are the bytes hashed; the reply is hashed before it's parsed.
  const requestBody = JSON.stringify({
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_object" },
    temperature: 0,
    // GLM reasons before answering; at its default effort a note took 75 s, at low about 12.
    reasoning_effort: "low",
    max_tokens: 1500,
  });
  const res = await fetch(`${NEAR_AI_API}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      "accept-encoding": "identity",
      "x-no-aliasing": "true",
    },
    body: requestBody,
    cache: "no-store",
    signal: AbortSignal.timeout(150_000),
  });
  const responseBody = await res.text();
  if (!res.ok) throw new Error(`NEAR AI answered HTTP ${res.status}: ${responseBody.slice(0, 200)}`);
  const requestHash = sha256Hex(requestBody);
  const responseHash = sha256Hex(responseBody);
  const reply = JSON.parse(responseBody) as { id?: string; choices?: { message?: { content?: string } }[] };
  const raw = reply.choices?.[0]?.message?.content ?? "";
  const chatId = reply.id ?? null;
  const signature = chatId
    ? checkSignature(await fetchSignature(chatId, model, apiKey), model, requestHash, responseHash, evidence.signingAddress)
    : null;
  return { ...base, raw, signature, requestBody, responseBody, requestHash, responseHash, chatId, at: new Date().toISOString() };
}

/** A JSON object from a model's reply, tolerating a fenced code block; null if it isn't one. */
export function parseJsonReply(content: string): Record<string, unknown> | null {
  try {
    const j = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A short line from the model: one line, at most 280 characters. */
export const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 280);
