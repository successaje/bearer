/**
 * "Ask privately": a question about a vault that only an attested enclave can read. Runs in the
 * browser, so Bearer's server never sees the question or the answer:
 *
 * 1. Attest: the enclaves' evidence is fetched straight from NEAR AI with a fresh nonce and checked
 *    here (attest.ts), including that the model's encryption key hashes to the attested address.
 * 2. Encrypt: the whole request (the vault's public facts and the question) is sealed to that key
 *    with NEAR AI's E2EE v4 (e2ee.ts).
 * 3. Relay: Bearer's server adds the API key and passes the ciphertext on (relay.ts).
 * 4. Decrypt and verify: the answer is opened here, and the enclave's signature must cover the
 *    exact bytes sent and received and recover to the attested address.
 *
 * The attestation and the relay are passed in, so the same steps run in the browser and in the
 * live check script.
 */
import { checkSignature } from "./attest";
import { decryptCompletion, encryptRequest, sha256Hex } from "./e2ee";
import type { RelayAnswer, RelayRequest } from "./relay";
import type { ModelEvidence, SignatureCheck } from "./types";

export const PRIVATE_SYSTEM = [
  "You answer one person's question about a Bearer vault, privately: what they write reaches only you, inside an attested enclave.",
  "A Bearer vault is an NFT on NEAR that controls native Bitcoin, Base ETH and Solana SOL addresses. While it's sealed, nobody can get a withdrawal signed for it, so whoever holds it next gets everything at its addresses.",
  "Use the vault's facts and what the person tells you. Never invent balances, prices or history; if the facts don't settle something, say what would. Testnet coins have no market value, and there is no NEAR price in the facts.",
  "Be plain and brief: at most 120 words.",
  'Reply with one JSON object and nothing else: {"answer": string, "points": up to 3 short strings}.',
].join(" ");

/** The whole chat request, before encryption: the facts and the question travel together, sealed. */
export function privateRequest(model: string, facts: unknown, question: string) {
  return {
    model,
    messages: [
      { role: "system", content: PRIVATE_SYSTEM },
      { role: "user", content: `The vault's facts, read from public chain data just now:\n${JSON.stringify(facts, null, 2)}\n\nMy question:\n${question.trim()}` },
    ],
    response_format: { type: "json_object" },
    temperature: 0,
    reasoning_effort: "low",
    max_tokens: 1500,
  };
}

export interface PrivateAnswer {
  evidence: ModelEvidence;
  answer: string | null;
  points: string[];
  signature: SignatureCheck | null;
  /** What Bearer's relay saw: sizes and hashes, not words. */
  wire: { requestBytes: number; responseBytes: number; requestHash: string; responseHash: string; chatId: string | null };
  at: string;
}

export type Step = "attest" | "encrypt" | "relay" | "verify";

/** Refuses to send anything unless the enclave and its encryption key check out. */
export async function askPrivately(o: {
  model: string;
  facts: unknown;
  question: string;
  attest: () => Promise<ModelEvidence>;
  relay: (req: RelayRequest) => Promise<RelayAnswer>;
  onStep?: (s: Step) => void;
}): Promise<PrivateAnswer> {
  o.onStep?.("attest");
  const evidence = await o.attest();
  const empty = { requestBytes: 0, responseBytes: 0, requestHash: "", responseHash: "", chatId: null };
  if (!evidence.ok || !evidence.encryptionKey || !evidence.signingAddress) {
    return { evidence, answer: null, points: [], signature: null, wire: empty, at: new Date().toISOString() };
  }

  o.onStep?.("encrypt");
  const sealed = encryptRequest({ inner: privateRequest(o.model, o.facts, o.question), modelPublicKey: evidence.encryptionKey });

  o.onStep?.("relay");
  const reply = await o.relay({ body: sealed.outerBody, clientPublicKey: sealed.clientPublicKey, modelPublicKey: sealed.modelPublicKey });
  const responseBytes = Uint8Array.from(atob(reply.response), (c) => c.charCodeAt(0));
  const responseText = new TextDecoder().decode(responseBytes);
  if (reply.status !== 200) throw new Error(`NEAR AI answered HTTP ${reply.status}: ${responseText.slice(0, 200)}`);

  o.onStep?.("verify");
  const completion = decryptCompletion(responseText, sealed.context) as { id: string; choices?: { message?: { content?: string } }[] };
  const requestHash = sha256Hex(sealed.outerBody);
  const responseHash = sha256Hex(responseBytes);
  const signature = reply.signature ? checkSignature(reply.signature, o.model, requestHash, responseHash, evidence.signingAddress) : null;
  const content = completion.choices?.[0]?.message?.content ?? "";
  let answer: string | null = null;
  let points: string[] = [];
  try {
    const j = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, "")) as { answer?: unknown; points?: unknown };
    answer = typeof j.answer === "string" ? j.answer.trim() : null;
    points = Array.isArray(j.points) ? j.points.filter((p): p is string => typeof p === "string").slice(0, 3) : [];
  } catch {
    answer = content.trim() || null;
  }
  return {
    evidence,
    answer,
    points,
    signature,
    wire: { requestBytes: sealed.outerBody.length, responseBytes: responseBytes.length, requestHash, responseHash, chatId: completion.id },
    at: new Date().toISOString(),
  };
}
