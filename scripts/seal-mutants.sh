#!/usr/bin/env bash
# Does the seal fuzzer notice a broken seal? For each guard the seal depends on, this copies the
# contracts to a temporary folder, removes or weakens that one guard, and runs the fuzzer
# (contracts/bearer/tests/seal_fuzz.rs) against the broken copy. Every mutant must be caught.
# The repository itself is never changed.
#
#   ./scripts/seal-mutants.sh            # all mutants, 300 cases each
#   CASES=1000 ./scripts/seal-mutants.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
CASES="${CASES:-300}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$WORK/target}"

# name | file (under contracts/bearer/src) | exact text | replacement
MUTANTS=$(cat <<'EOF'
an opened vault can be transferred|transfer.rs|require!(vault.is_sealed(), "ERR_VAULT_OPENED");|
a sealed vault can withdraw ETH|withdraw_evm.rs|require!(!vault.is_sealed(), "ERR_VAULT_SEALED");|
a sealed vault can withdraw BTC|withdraw_btc.rs|require!(!vault.is_sealed(), "ERR_VAULT_SEALED");|
a sealed vault can withdraw SOL|withdraw_sol.rs|require!(!vault.is_sealed(), "ERR_VAULT_SEALED");|
anyone can act as the owner|lib.rs|require!(env::predecessor_account_id() == owner, "ERR_NOT_OWNER");|
an opened vault can be opened again|seal.rs|require!(vault.is_sealed(), "ERR_ALREADY_OPENED");|
a receiver that opened the vault can still return it|transfer.rs|if !self.vault_or_panic(&token_id).is_sealed() {|if false {
an ETH withdrawal isn't counted|withdraw_evm.rs|vault.signatures_requested += 1;|
a hand-over isn't logged|transfer.rs|self.record_custody(&token_id, &receiver_id);\n        result|result
EOF
)

caught=0
total=0
while IFS='|' read -r name file text replacement; do
  [ -z "$name" ] && continue
  total=$((total + 1))
  rm -rf "$WORK/contracts"
  rsync -a --exclude target --exclude out --exclude node_modules "$ROOT/contracts/" "$WORK/contracts/"
  python3 - "$WORK/contracts/bearer/src/$file" "$text" "$replacement" <<'PY'
import sys
path, text, replacement = sys.argv[1], sys.argv[2].replace("\\n", "\n"), sys.argv[3].replace("\\n", "\n")
src = open(path).read()
if src.count(text) != 1:
    sys.exit(f"mutant doesn't apply: {text!r} appears {src.count(text)} times in {path}")
open(path, "w").write(src.replace(text, replacement))
PY
  out="$(BEARER_FUZZ_CASES="$CASES" cargo test -q --manifest-path "$WORK/contracts/Cargo.toml" -p bearer --test seal_fuzz 2>&1 || true)"
  if grep -q "the seal broke" <<<"$out"; then
    caught=$((caught + 1))
    why="$(grep -m1 -oE "seed [0-9]+, step [0-9]+: [IP][0-9]+: .*" <<<"$out" | cut -c1-140)"
    echo "caught   ${name}: ${why}"
  else
    echo "MISSED   ${name}"
    grep -E "test result|error" <<<"$out" | head -3 || true
  fi
done <<<"$MUTANTS"

echo "${caught}/${total} mutants caught"
[ "$caught" -eq "$total" ]
