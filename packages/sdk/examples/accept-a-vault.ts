// Accept a Bearer vault only if nobody who held it before can take anything out.
// Run from a clone: pnpm --filter @bearervault/sdk example:accept -- 46
import { checkSeal } from "@bearervault/sdk/seal";

const id = process.argv.slice(2).find((a) => a !== "--") ?? "46";
const check = await checkSeal(id); // public reads only: no wallet, no key, nothing sent

console.log(check.summary);
for (const c of check.contents ?? []) console.log(`  ${c.confirmed} ${c.asset} on ${c.network} (${c.source})`);

if (check.verdict === "fail") {
  console.log(`Don't accept it. ${check.reasons.join(" ")}`);
  process.exit(1);
}
if (check.verdict === "caution") console.log(`Look first. ${check.reasons.join(" ")}`);

// Safe to take: have the sender nft_transfer it to you, or open the link they sent.
console.log(`Same facts, for a person: ${check.pageUrl}`);
