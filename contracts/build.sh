#!/usr/bin/env bash
# Builds the Bearer contract, the market, the schedule, the lending contract, the switch, standing payments, vault names, earnings and the sandbox mocks (signer, NFT receiver, fungible token) to contracts/out/.
# Uses --cfg near so panic messages survive (docs/DECISIONS.md, brief 6.6 gotcha 1).
# The committed, locked build will use `cargo near build reproducible-wasm` (D5).
set -euo pipefail
cd "$(dirname "$0")"
RUSTFLAGS="--cfg near -C link-arg=-s" cargo build --target wasm32-unknown-unknown --release -p bearer -p earn -p lend -p market -p mock-ft -p mock-receiver -p mock-signer -p names -p schedule -p standing -p switch
mkdir -p out
cp target/wasm32-unknown-unknown/release/{bearer,earn,lend,market,mock_ft,mock_receiver,mock_signer,names,schedule,standing,switch}.wasm out/
ls -l out/*.wasm
