/**
 * NVIDIA's GPU attestation, for the browser. NVIDIA's service (NRAS) doesn't answer cross-origin
 * requests, so when "Ask privately" checks NEAR AI's enclaves in the browser, the GPU evidence comes
 * through here and NVIDIA's answer goes straight back.
 *
 * This relay can't change the verdict: NVIDIA's answer is a JWT the browser checks against NVIDIA's
 * own keys, fetched from NVIDIA, and it carries the browser's own fresh nonce (attest.ts).
 */
import { IS_SIMULATED } from "@/lib/config";
import { rateLimit } from "@/lib/nearai/rate-limit";

const NRAS = "https://nras.attestation.nvidia.com/v3/attest/gpu";
/** Eight GPUs' evidence and certificates fit well within this. */
const MAX_BODY = 2 * 1024 * 1024;
const allow = rateLimit(12, 240);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request) {
  if (IS_SIMULATED) return json({ error: "The simulated demo attests nothing." }, 404);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "Too large." }, 413);
  if (!allow(request)) return json({ error: "Too many attestation checks from here. Try again shortly." }, 429);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: "Too large." }, 413);
  try {
    const payload = JSON.parse(text) as { nonce?: unknown; evidence_list?: unknown };
    if (typeof payload.nonce !== "string" || !/^[0-9a-fA-F]{64}$/.test(payload.nonce) || !Array.isArray(payload.evidence_list)) throw new Error();
  } catch {
    return json({ error: "Expected NEAR AI's GPU evidence: a nonce and an evidence list." }, 400);
  }
  const res = await fetch(NRAS, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: text,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res) return json({ error: "NVIDIA's attestation service didn't answer." }, 502);
  return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
