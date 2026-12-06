/**
 * "Is it safe to accept?" for any vault, from an open model in NEAR AI Cloud's confidential enclaves.
 *
 * POST {token_id}  attestation first (fresh nonce), then the model, then the reply's signature. The
 *                  facts are read here, live, from NEAR testnet and the vault's chains, never taken
 *                  from the request. The status and the enclave check are /api/risk-note's GETs.
 *
 * Each answer is kept for five minutes per vault state, so asking again doesn't spend credits.
 */
import { IS_SIMULATED } from "@/lib/config";
import { acceptFacts, NoVault, writeAcceptCheck } from "@/lib/nearai/accept-check";
import { rateLimit } from "@/lib/nearai/rate-limit";
import type { AcceptCheckResult } from "@/lib/nearai/types";

const TTL_MS = 5 * 60_000;
const answers = new Map<string, { at: number; result: Promise<AcceptCheckResult> }>();
/** Only a fresh answer spends credits, so only fresh answers count (internal audit G2). */
const allow = rateLimit(10, 200);

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request) {
  if (IS_SIMULATED) return json({ error: "The simulated demo asks no model." }, 404);
  const apiKey = process.env.NEAR_AI_API_KEY;
  if (!apiKey) return json({ error: "This deployment has no NEAR AI key, so it can't ask the model." }, 503);
  const body = (await request.json().catch(() => null)) as { token_id?: unknown } | null;
  const tokenId = typeof body?.token_id === "string" && /^\d{1,10}$/.test(body.token_id) ? body.token_id : null;
  if (!tokenId) return json({ error: "Name a vault by its number." }, 400);

  try {
    const { vault, facts } = await acceptFacts(tokenId);
    // Same vault, same holder, same seal, same contents: same answer, for a few minutes.
    const key = `${tokenId}:${vault.owner_id}:${vault.state.kind}:${vault.signatures_requested}:${JSON.stringify(facts.contents)}`;
    const hit = answers.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return json(await hit.result);
    if (!allow(request)) return json({ error: "A few fresh checks per visitor every ten minutes. Try again shortly." }, 429);
    if (answers.size > 200) answers.clear();
    const entry = { at: Date.now(), result: writeAcceptCheck(facts, apiKey) };
    answers.set(key, entry);
    entry.result.catch(() => answers.delete(key));
    return json(await entry.result);
  } catch (e) {
    if (e instanceof NoVault) return json({ error: "There's no vault with that number." }, 404);
    return json({ error: e instanceof Error ? e.message.slice(0, 300) : "The check couldn't be made." }, 502);
  }
}
