// Reads House of Stake's TLA contracts from NEAR testnet into tla_*.wasm, for names.test.ts: the
// exact bytes Bearer's TLA fleet runs (bearer-tla.testnet, spike/tla-testnet.ts), and the shared
// wallet every rented name runs, which House of Stake publishes as a global contract on
// impl.hosdemo.testnet. Each file is written only if it hashes to the code hash pinned here.
// Read-only: no keys, no transactions. Run: node fixtures/fetch-tla.mjs
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const RPC = process.env.NEAR_TESTNET_RPC || "https://test.rpc.fastnear.com";

/** NEAR code hashes (base58 SHA-256), as pinned in spike/tla-testnet.ts. */
export const TLA_CODE = {
  "tla_registrar.wasm": { account: "bearer-tla.testnet", hash: "FDJaArRGydBTN5XyvnViokgXE4Qn81rhupNA81xXKhuv" },
  "tla_registry.wasm": { account: "registry.bearer-tla.testnet", hash: "DYKXJSzjoAbJHfN9bpR3u3ggAaZoMA8hp1bWaswcUak6" },
  "tla_extension.wasm": { account: "ext.bearer-tla.testnet", hash: "FYqeTgwQXv6Q7y1vcF63S6QB3YqVMpJYakGB32Ln7qZt" },
  "tla_recovery.wasm": { account: "rec.bearer-tla.testnet", hash: "GqFi2eCNZ3K6VZphTe9E3nJkTfKPvVQyDAunhebbiZAm" },
  "tla_wallet.wasm": { account: "impl.hosdemo.testnet", hash: "8gueEtsn973VMQWYENe75XgrFg3if1NSLGCz7SVQSkbH", global: true },
};

const base58 = (bytes) => {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
  let out = "";
  for (; n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  for (const b of bytes) if (b === 0) out = `1${out}`; else break;
  return out;
};
export const codeHash = (code) => base58(createHash("sha256").update(code).digest());

async function query(params) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "query", params: { finality: "final", ...params } }),
  });
  const body = await res.json();
  if (body.error || body.result?.error) throw new Error(JSON.stringify(body.error ?? body.result.error));
  return body.result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [file, c] of Object.entries(TLA_CODE)) {
    const r = await query({ request_type: c.global ? "view_global_contract_code_by_account_id" : "view_code", account_id: c.account });
    const code = Buffer.from(r.code_base64, "base64");
    const hash = codeHash(code);
    if (hash !== c.hash) throw new Error(`${c.account}'s code hashes to ${hash}, not the pinned ${c.hash}`);
    writeFileSync(join(import.meta.dirname, file), code);
    console.log(`${file}: ${code.length} bytes from ${c.account}${c.global ? " (global)" : ""}, hash ${hash}`);
  }
}
