/**
 * "Ask privately", end to end against NEAR AI Cloud, through the same code the page runs:
 *
 *   pnpm --filter web check:private -- [vault number]   (default 46)
 *
 * 1. Attest the model's enclaves with a fresh nonce, with Intel's collateral fetched through NEAR's
 *    PCCS proxy, as the browser does, and the encryption key checked against the attested address.
 * 2. Encrypt the vault's live facts and a question to that key (E2EE v4, ECDSA suite).
 * 3. Relay it with the API key, through relay.ts, exactly as /api/private-ask does.
 * 4. Decrypt the answer, and check the enclave's signature over the exact encrypted bytes.
 *
 * Needs NEAR_AI_API_KEY (loaded with --env-file, never printed). The report holds hashes, sizes,
 * the checks and the answer; the test question is in it too, since it isn't private.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { attestModel, collateralVia, NEAR_PCCS, newNonce } from "../src/lib/nearai/attest";
import { acceptFacts } from "../src/lib/nearai/accept-check";
import { NEAR_AI_MODEL } from "../src/lib/nearai/ask";
import { askPrivately } from "../src/lib/nearai/private-ask";
import { checkRelayRequest, relayEncrypted } from "../src/lib/nearai/relay";

const apiKey = process.env.NEAR_AI_API_KEY;
if (!apiKey) throw new Error("Set NEAR_AI_API_KEY (node --env-file=…/.env).");
const tokenId = process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? "46";
const QUESTION = "The seller told me privately this vault holds about 0.5 ETH and wants 900 USDC for it. Do the facts back that up, and what should I check before paying?";

const { facts } = await acceptFacts(tokenId);
let outerSeen = "";
const result = await askPrivately({
  model: NEAR_AI_MODEL,
  facts,
  question: QUESTION,
  attest: () => attestModel(NEAR_AI_MODEL, newNonce(), { collateral: collateralVia(NEAR_PCCS), encryptionKey: true }),
  relay: async (req) => {
    const checked = checkRelayRequest(req, NEAR_AI_MODEL);
    outerSeen = checked.body;
    return relayEncrypted(checked, apiKey);
  },
  onStep: (s) => console.log(`… ${s}`),
});

let ok = true;
const check = (label: string, pass: boolean, detail = "") => {
  console.log(`${pass ? "✓" : "✗"} ${label}${detail ? `: ${detail}` : ""}`);
  ok &&= pass;
};
for (const c of result.evidence.checks) check(c.label, c.ok, c.detail.slice(0, 140));
// The relay saw three fields: the model's name, the stream flag and the ciphertext in hex. Hex has
// no spaces or letters past f, so no sentence of the question or the facts can be in it.
const seen = JSON.parse(outerSeen || "{}") as Record<string, unknown>;
check(
  "the relay saw only the model, the stream flag and hex ciphertext: no words of the question or the facts",
  JSON.stringify(Object.keys(seen).sort()) === '["encrypted_request","model","stream"]' &&
    typeof seen.encrypted_request === "string" &&
    /^[0-9a-f]+$/.test(seen.encrypted_request) &&
    !outerSeen.includes(QUESTION.slice(0, 24)) &&
    !outerSeen.includes("signatures_ever_requested"),
  `${result.wire.requestBytes} bytes of envelope`,
);
check("the answer decrypted in this process", !!result.answer, result.answer?.slice(0, 160) ?? "");
check("the enclave signed the exact encrypted bytes, as the attested key", !!result.signature?.ok, result.signature?.detail ?? "no signature");

mkdirSync(new URL("./reports/", import.meta.url), { recursive: true });
const file = new URL(`./reports/private-ask-${tokenId}-${new Date().toISOString().slice(0, 10)}.json`, import.meta.url);
writeFileSync(file, `${JSON.stringify({ token_id: tokenId, question: QUESTION, ...result, relay_saw: { keys: Object.keys(JSON.parse(outerSeen || "{}")), bytes: outerSeen.length } }, null, 2)}\n`);
console.log(`\n${ok ? "All passed." : "Something failed."} Report: ${file.pathname.split("/apps/web/")[1]}`);
process.exitCode = ok ? 0 : 1;
