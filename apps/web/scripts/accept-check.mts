/**
 * "Is it safe to accept?", run once from the command line against a real vault, the way the site
 * runs it: live facts, a fresh attestation, the model, then the reply's signature.
 *
 *   pnpm --filter web check:accept -- <vault number>
 *
 * Needs NEAR_AI_API_KEY (the environment, the repository's .env or apps/web/.env.local) and spends a
 * little NEAR AI credit. Saves the whole result, evidence included, in scripts/reports.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acceptFacts, writeAcceptCheck } from "../src/lib/nearai/accept-check";

const tokenId = process.argv.slice(2).find((a) => /^\d+$/.test(a));
const apiKey = process.env.NEAR_AI_API_KEY;
if (!tokenId) throw new Error("usage: check:accept -- <vault number>");
if (!apiKey) throw new Error("NEAR_AI_API_KEY isn't set");

const { facts } = await acceptFacts(tokenId);
const r = await writeAcceptCheck(facts, apiKey);
console.log(`vault ${tokenId}: attestation ${r.evidence.ok ? "passed" : "FAILED"} (${r.evidence.instances} instance(s), ${r.evidence.checks.filter((c) => c.ok).length}/${r.evidence.checks.length} checks)`);
console.log(`signature: ${r.signature ? (r.signature.ok ? "verified against the attested key" : `NOT verified: ${r.signature.detail}`) : "none"}`);
console.log(`verdict: ${r.verdict ? `${r.verdict.verdict}: ${r.verdict.summary}` : `unparsed: ${r.raw.slice(0, 200)}`}`);
for (const p of r.verdict?.points ?? []) console.log(`  · ${p}`);
const dir = join(import.meta.dirname, "reports");
mkdirSync(dir, { recursive: true });
const file = join(dir, `accept-check-${tokenId}-${r.at.slice(0, 10)}.json`);
writeFileSync(file, JSON.stringify(r, null, 2));
console.log(`saved ${file}`);
