/**
 * The relay for "Ask privately" (lib/nearai/private-ask.ts, relay.ts).
 *
 * POST {body, clientPublicKey, modelPublicKey}  an E2EE v4 envelope the browser encrypted to the
 *      attested model key. This adds the NEAR AI API key, passes the bytes on unchanged, and returns
 *      the encrypted answer byte for byte with the enclave's signature receipt. It can't read the
 *      question or the answer, and it relays nothing else: only a non-streaming envelope for
 *      Bearer's model, with no plaintext fields.
 *
 * Nothing is logged or kept. Limited per visitor, since the relay spends Bearer's credits on
 * requests it can't see.
 */
import { IS_SIMULATED } from "@/lib/config";
import { NEAR_AI_MODEL } from "@/lib/nearai/ask";
import { rateLimit } from "@/lib/nearai/rate-limit";
import { checkRelayRequest, MAX_BODY, relayEncrypted } from "@/lib/nearai/relay";

const allow = rateLimit(6, 120);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request) {
  if (IS_SIMULATED) return json({ error: "The simulated demo asks no model." }, 404);
  const apiKey = process.env.NEAR_AI_API_KEY;
  if (!apiKey) return json({ error: "This deployment has no NEAR AI key, so it can't relay questions." }, 503);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY + 4096) return json({ error: "Too large." }, 413);

  let req;
  try {
    req = checkRelayRequest(await request.json(), NEAR_AI_MODEL);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message.slice(0, 200) : "Not an encrypted envelope." }, 400);
  }
  // Counted only once the envelope is valid, so junk can't use up everyone's share (internal audit G2).
  if (!allow(request)) return json({ error: "A few private questions per visitor every ten minutes. Try again shortly." }, 429);
  try {
    return json(await relayEncrypted(req, apiKey));
  } catch (e) {
    return json({ error: e instanceof Error ? e.message.slice(0, 200) : "NEAR AI didn't answer." }, 502);
  }
}
