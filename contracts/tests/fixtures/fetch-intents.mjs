// Re-reads a mainnet contract's code into a fixture, and refuses to write it unless it hashes to the
// code hash the chain reports for the account. Read-only: no keys, no transactions.
// Run: node fixtures/fetch-intents.mjs                       (intents.near → intents_verifier.wasm)
//      node fixtures/fetch-intents.mjs social.near social_db.wasm
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const RPC = process.env.NEAR_MAINNET_RPC || "https://rpc.mainnet.fastnear.com";
const [ACCOUNT = "intents.near", FILE = "intents_verifier.wasm"] = process.argv.slice(2);
const query = async (params) => {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { finality: "final", account_id: ACCOUNT, ...params } }),
  });
  const body = await res.json();
  if (body.error || body.result?.error) throw new Error(JSON.stringify(body.error ?? body.result.error));
  return body.result;
};
const base58 = (bytes) => {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
  let out = "";
  for (; n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  for (const b of bytes) if (b === 0) out = `1${out}`; else break;
  return out;
};

const account = await query({ request_type: "view_account" });
const code = Buffer.from((await query({ request_type: "view_code" })).code_base64, "base64");
const hash = base58(createHash("sha256").update(code).digest());
if (hash !== account.code_hash) throw new Error(`code hashes to ${hash}, but ${ACCOUNT} reports ${account.code_hash}`);
writeFileSync(join(import.meta.dirname, FILE), code);
console.log(`${FILE}: ${code.length} bytes, code hash ${hash} (block ${account.block_height})`);
console.log("Update the pinned code hash in intents.test.ts and the table in fixtures/README.md to match.");
