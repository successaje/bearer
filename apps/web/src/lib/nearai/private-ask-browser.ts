"use client";

/**
 * "Ask privately", as the page runs it: everything here happens in the visitor's browser. The vault's
 * facts are read from public chain data, NEAR AI's enclaves are attested with a fresh nonce, the
 * question is encrypted to the attested key, and Bearer's server only relays ciphertext
 * (/api/private-ask) and NVIDIA's GPU verdict (/api/nras), neither of which it can alter unseen.
 * Loaded on demand: the Intel quote verifier is large.
 */
import type { RelayAnswer, RelayRequest } from "./relay";
import type { PrivateAnswer, Step } from "./private-ask";

export type PrivateStep = "facts" | Step;

async function post<T>(url: string, body: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (!res.ok) throw new Error((parsed as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
  return parsed as T;
}

export async function askPrivatelyHere(o: { tokenId: string; question: string; model: string; onStep: (s: PrivateStep) => void }): Promise<PrivateAnswer> {
  const [{ acceptFacts }, attest, { askPrivately }] = await Promise.all([import("./accept-check"), import("./attest"), import("./private-ask")]);
  o.onStep("facts");
  const { facts } = await acceptFacts(o.tokenId);
  return askPrivately({
    model: o.model,
    facts,
    question: o.question,
    attest: () =>
      attest.attestModel(o.model, attest.newNonce(), {
        collateral: attest.collateralVia(attest.NEAR_PCCS),
        nras: (payload) => post("/api/nras", payload),
        encryptionKey: true,
      }),
    relay: (req: RelayRequest) => post<RelayAnswer>("/api/private-ask", JSON.stringify(req)),
    onStep: o.onStep,
  });
}
