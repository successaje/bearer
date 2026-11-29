/**
 * Evidence shown on /proof. Every number here was measured on testnet and comes from a report
 * committed in contracts/tests/spike/reports (named in `source`), or from docs/THREAT_MODEL.md.
 * Update both together; never round a number into something it wasn't.
 */

/** The locked, reproducibly built contract the live checks read. */
export const PROOF_CONTRACT = process.env.NEXT_PUBLIC_PROOF_CONTRACT || "bearer.testnet";
/** Where the measured runs and landed withdrawals happened (8–9 Nov), before the final contract was locked. */
export const SPIKE_CONTRACT = "v3a.bearer-1108-ffb3.testnet";
export const PROOF_SIGNER = "v1.signer-prod.testnet";
export const PROOF_RPC = process.env.NEXT_PUBLIC_NEAR_RPC || "https://test.rpc.fastnear.com";
export const MEASURED_ON = "8–9 Nov 2026";

const REPORTS = "contracts/tests/spike/reports";

export interface Run {
  ms: number;
  tgas: number;
  tx: string;
}

export interface Series {
  id: string;
  title: string;
  detail: string;
  /** What the time measures, in plain words. */
  measures: string;
  /** "repeats": N runs of the same request (median shown). "sweep": one run per setting (range shown). */
  kind: "repeats" | "sweep";
  runs: Run[];
  source: string | string[];
}

export const LATENCY: Series[] = [
  {
    id: "handover",
    title: "Sealed handover",
    detail: "nft_transfer of vault No. 0007 on bearer.testnet, alice ↔ bob · nothing moves on Bitcoin, Base or Solana · 0.0004 NEAR in gas each",
    measures: "Send → final (wait_until FINAL), timed from a laptop",
    kind: "repeats",
    runs: [
      { ms: 5845, tgas: 3.971, tx: "https://testnet.nearblocks.io/txns/2piakyBUWQwxevp1FZZQDTAKDv9ZKxCkZTMdYSoq9pqo" },
      { ms: 4312, tgas: 3.989, tx: "https://testnet.nearblocks.io/txns/DnmMTCaQzhx8cqSg2rKXFnM4QHxwPTTnTq6E46AxkphU" },
      { ms: 4532, tgas: 3.998, tx: "https://testnet.nearblocks.io/txns/F3i6DXbvhqoTeKncyNRTnsQGewViiyTnfM7z2nPswEAq" },
      { ms: 4664, tgas: 4.016, tx: "https://testnet.nearblocks.io/txns/8gyVGvx2c1XVajB2hygmvJUu7sJZuCmWutvzetKVH9cx" },
      { ms: 4648, tgas: 4.024, tx: "https://testnet.nearblocks.io/txns/BanKpQMg7kkH7reVNHWT26JHx3kob1Un2PELFrYwQ8Af" },
      { ms: 3998, tgas: 4.042, tx: "https://testnet.nearblocks.io/txns/8YwoLMCDcjP3X4uEAsKinquhnsr45hZoTd2oH1mJ39v5" },
    ],
    source: `${REPORTS}/testnet-handover-2026-11-09T18-05-40.934Z.json`,
  },
  {
    id: "evm",
    title: "Base withdrawal",
    detail: "withdraw_evm through the contract · secp256k1 (domain 0)",
    measures: "Submit → signed transaction visible in the contract's view",
    kind: "repeats",
    runs: [
      { ms: 8418, tgas: 16.694, tx: "https://testnet.nearblocks.io/txns/3NqsPt5FvNhEJ7ZgqupB1c8CnmG7qh5gP88fnP1uVNtp" },
      { ms: 7481, tgas: 14.462, tx: "https://testnet.nearblocks.io/txns/28PfdoKbNSod52LDDFhpSBzC1YQfdYfaJxoqvgWK99Ek" },
      { ms: 7703, tgas: 14.463, tx: "https://testnet.nearblocks.io/txns/G4Nxg98nPXRxSXPBdRpqMuyBcwwht2eUM6p36xdHW93c" },
      { ms: 7430, tgas: 14.465, tx: "https://testnet.nearblocks.io/txns/HfBWsc7WhmoEdwxk3z8X6FKx5Lpq9yDnH8bE86mAhS8P" },
      { ms: 7727, tgas: 14.463, tx: "https://testnet.nearblocks.io/txns/MNZsUQtdugTYJsuHCZCkntKfBdtF5qZC1xu2Z1Ex6Zk" },
    ],
    source: `${REPORTS}/testnet-sign-2026-11-08T21-40-03.590Z.json`,
  },
  {
    id: "ed25519",
    title: "Ed25519 signature",
    detail: "the signer's Solana domain (domain 1), called directly",
    measures: "Submit → final outcome with the signature",
    kind: "repeats",
    runs: [
      { ms: 8080, tgas: 8.516, tx: "https://testnet.nearblocks.io/txns/HtkD3MKKzUdEwrfNiuQth4jj214ntcBG6bim3KCr4k2e" },
      { ms: 7436, tgas: 8.515, tx: "https://testnet.nearblocks.io/txns/G411pET9LiiC8LziXtPiuuhV54bm1vnbA2WiY8ffEQzW" },
      { ms: 7700, tgas: 8.517, tx: "https://testnet.nearblocks.io/txns/EodpVbpktgVQqT4DBAejENKJjpJ6A3H7nNUBLHsovcqN" },
      { ms: 7978, tgas: 8.517, tx: "https://testnet.nearblocks.io/txns/9SRXw5Pieterc7tRu5eACv1mVwsJYYk9FhhapjsMVb1E" },
      { ms: 8017, tgas: 8.514, tx: "https://testnet.nearblocks.io/txns/Db3mg49xrRnQiVR7jTdmFBaMwsSi5CvDTqXYKrkjBJgG" },
    ],
    source: `${REPORTS}/testnet-sign-2026-11-08T21-40-03.590Z.json`,
  },
  {
    id: "btc",
    title: "Bitcoin withdrawal",
    detail: "withdraw_btc, 1 → 4 inputs joined into one callback",
    measures: "Submit → signed transaction visible in the contract's view",
    kind: "sweep",
    runs: [
      { ms: 8402, tgas: 15.051, tx: "https://testnet.nearblocks.io/txns/6sgHQHE1ZF7oyANs12vo51ZjBKAwbft4ZLdSod8DfBUg" },
      { ms: 6550, tgas: 24.224, tx: "https://testnet.nearblocks.io/txns/ERyCn7csjhWSHAFGW4e7R1628K9SkQxPCSsa6PivbsDp" },
      { ms: 7830, tgas: 33.387, tx: "https://testnet.nearblocks.io/txns/CcfMaWKDeUKCw2HYQ9Ku7yFU8gw5KHuSNkgTkidAhHWJ" },
      { ms: 7099, tgas: 42.599, tx: "https://testnet.nearblocks.io/txns/36qY45goGQa5ugznPh9ixF2ENVLshfY9ZnYcG23dkE3g" },
    ],
    source: `${REPORTS}/testnet-btc-joined-2026-11-08T22-26-24.540Z.json`,
  },
  {
    id: "sol",
    title: "Solana withdrawal",
    detail: "withdraw_sol through the contract · Ed25519 checked on-chain",
    measures: "Submit → signed transaction visible in the contract's view",
    kind: "repeats",
    runs: [
      { ms: 8287, tgas: 14.759, tx: "https://testnet.nearblocks.io/txns/AWiMXRvuX3sRdVEmbcQ76TfEJahjuRE3yZssj26hpsvu" },
      { ms: 7747, tgas: 14.703, tx: "https://testnet.nearblocks.io/txns/7K7pbrjU9h7vXZHzuJkjTgVoga53NvMrFnjgAsFW3bBt" },
    ],
    source: [`${REPORTS}/testnet-sol-withdraw-2026-11-08T22-51-57.356Z.json`, `${REPORTS}/testnet-sol-withdraw-2026-11-09T05-43-03.639Z.json`],
  },
];

/** Bitcoin callback gas: what the contract reserves vs what it used, per input count. */
export const BTC_CALLBACK = {
  reservedTgas: 30,
  used: [
    { inputs: 1, tgas: 2.802, total: 15.051, vbytes: 141 },
    { inputs: 2, tgas: 3.343, total: 24.224, vbytes: 209 },
    { inputs: 3, tgas: 3.883, total: 33.387, vbytes: 277 },
    { inputs: 4, tgas: 4.422, total: 42.599, vbytes: 345 },
  ],
  txLimitTgas: 300,
  source: `${REPORTS}/testnet-btc-joined-2026-11-08T22-26-24.540Z.json`,
};

export interface Landed {
  chain: "evm" | "btc" | "sol";
  title: string;
  status: "confirmed" | "signed" | "waiting";
  detail: string;
  href?: string;
  linkLabel?: string;
}

/**
 * The market's first sale on testnet, against the locked contract
 * (contracts/tests/spike/reports/testnet-market-sale-2026-11-09T12-21-46.716Z.json).
 */
export const MARKET_SALE = {
  tokenId: "4",
  price: "0.1 NEAR",
  seller: "alice",
  buyer: "bob",
  detail: "Listed by alice, bought by bob; the vault moved first and stayed sealed with 0 signatures, then alice received exactly 0.11 NEAR (price + listing deposit)",
  gas: "8.9 Tgas to list, 11.5 Tgas to buy",
  listTx: "https://testnet.nearblocks.io/txns/75Gdpx1BKNyi2qWGn7XuGVmQ9yH1mkYi3K3B4QRPoGk8",
  buyTx: "https://testnet.nearblocks.io/txns/GCuy9zAFHGeN8ZsjgvUyaF8Uzz4xvW4UvNessKMMYv6F",
  source: `${REPORTS}/testnet-market-sale-2026-11-09T12-21-46.716Z.json`,
};

/**
 * The headline with real coins, on the locked contract, through the owner's own wallets
 * (docs/SPIKES.md, 2026-11-09): a sealed vault holding testnet Bitcoin changed hands on NEAR, and
 * the new holder opened it and withdrew Bitcoin and SOL.
 */
export const HEADLINE_RUN = {
  vault: "6",
  into: "9",
  heldSats: "684,666",
  handoverTx: "https://testnet.nearblocks.io/txns/H3XPWh2n5cvDKaqKS8pY4kSCjXDCaPgG3fp6E8beJJYj",
  openTx: "https://testnet.nearblocks.io/txns/3vEJFVpAM5TQjNRz57mmFHsnHPs8QUi65SyQFR4tMpQQ",
  solTx: "https://testnet.nearblocks.io/txns/4dABcJcuWaHzzJA4Z2kaGLqR1qT1c4A9wgjW3bQEqekp",
  btcAddress: "https://blockstream.info/testnet4/address/tb1qqtlwr0xlr8ex8qldu3nea5s2kc4ajzrsnd2g4g",
  btc: "https://blockstream.info/testnet4/tx/6002c967889d8185b4457837db9c44369b06af0208998cb445a64cea2b5e1e23",
  /** Testnet4 block that confirmed the withdrawal; null while it waits. */
  btcBlock: 160228 as number | null,
  sol: "https://explorer.solana.com/tx/5FQ1wbWQrcLEpb4aqBgpCb3KC5D1UQvPR1aWFjaeEfLBW3eNqFQp2aLMxMKd4NwSeBy86sznnyDvAgoXe4T5XSqm?cluster=devnet",
  solSlot: "520,527,063",
};

/**
 * The first funded withdrawal from the locked contract, through the owner's own wallet
 * (docs/SPIKES.md, 2026-11-09).
 */
export const WALLET_WITHDRAWAL = {
  tokenId: "5",
  detail:
    "The owner's wallet broke the seal and asked for a Base withdrawal in one NEAR transaction; 0.0002 ETH went to a separate address, confirmed on Base Sepolia in block 56,685,109",
  nearTx: "https://testnet.nearblocks.io/txns/9ioTWzebJRgkTaRLG9ZVNQzFKdyX9RSqkxMKwjN4UKwf",
  baseTx: "https://sepolia.basescan.org/tx/0x167897cae482d693f5a321ec459c3204270efcd735d11bb5ff95c0ea0ab65017",
};

/**
 * T10 on a real chain: two signed Base withdrawals for one nonce, from the locked contract
 * (contracts/tests/spike/reports/base-same-nonce-2026-11-09T18-29-49.254Z.json).
 */
export const SAME_NONCE = {
  tokenId: "1",
  nonce: 0,
  detail:
    "Two Base withdrawals signed for the same nonce, as a retry could leave them, broadcast together. Base Sepolia confirmed one in block 56,635,535 and refused the other; sent again afterwards, it got “nonce too low”",
  confirmed: "https://sepolia.basescan.org/tx/0xcda94fc2657424ccc34d972c4015e517f12a75bfaca0aeeeea52d7b89ffded00",
  refusedHash: "0xec7e7f860048c298ddfa502c01d1925e2f4e786d84354afc0d83334e702f8b60",
  signedTxs: [
    "https://testnet.nearblocks.io/txns/45FpKwNt4KrjSLJiudXC94tEoFpupx6cMxKWHq5199Qj",
    "https://testnet.nearblocks.io/txns/7bW2Nvxza4zZhMyMAb1eGkpLnESdvd6Ns3398TtNDahE",
  ],
  source: `${REPORTS}/base-same-nonce-2026-11-09T18-29-49.254Z.json`,
};

/** Withdrawals that left NEAR and reached the other chain. */
export const LANDED: Landed[] = [
  {
    chain: "evm",
    title: "Base Sepolia",
    status: "confirmed",
    detail: "Vault No. 0002 → itself, 0.000001 ETH · block 56,270,095 · receipt 2.0 s after broadcast",
    href: "https://sepolia.basescan.org/tx/0xb347d755df6105ef2deb58158533f31fa5687586992308ee2fed0e4622ee20e3",
    linkLabel: "0xb347…20e3",
  },
  {
    chain: "btc",
    title: "Bitcoin testnet4",
    status: "confirmed",
    detail: "Vault No. 0004, handed from alice to bob, opened and withdrawn in one NEAR transaction · signed in 6.5 s · block 159,948",
    href: "https://mempool.space/testnet4/tx/ce01f9fffdf0f362641a4f6882257295ae63de6146c5a3478704ef809bf958b6",
    linkLabel: "ce01f9ff…58b6",
  },
  {
    chain: "sol",
    title: "Solana devnet",
    status: "confirmed",
    detail: "Vault No. 0002 → itself, 1,000 lamports · signed in 7.7 s · finalized in slot 520,280,234",
    href: "https://explorer.solana.com/tx/jQCk6nNLGvbAfkrxGizGhvqiUpnUZeA4b58tU3SEFdNA3La2g5PqTY6uod3zWMJk7yB9wfvZebVzFa73oEdgrmt?cluster=devnet",
    linkLabel: "jQCk6nNL…grmt",
  },
];

export type ThreatStatus = "proven" | "partly" | "open" | "policy";

export interface Threat {
  id: string;
  attack: string;
  defence: string;
  tests: string[];
  status: ThreatStatus;
  /** Which chains the proof covers, when it is per chain. */
  chains?: string;
}

/** docs/THREAT_MODEL.md: rows T1–T17, the market's M1–M10, then the schedule's S1–S10. */
export const THREATS: Threat[] = [
  {
    id: "T1",
    attack: "Former owner withdraws after transferring",
    defence: "withdraw_* and break_seal require the caller to be the owner",
    tests: ["alice_cannot_withdraw_after_transfer", "alice_cannot_break_seal_after_transfer", "alice_cannot_withdraw_btc_after_transfer", "alice_cannot_withdraw_sol_after_transfer"],
    status: "proven",
    chains: "Base, Bitcoin, Solana",
  },
  {
    id: "T2",
    attack: "Transfer an opened vault, by any path",
    defence: "One transfer gate, which refuses opened vaults; no other code changes the owner",
    tests: ["opened_vault_rejects_nft_transfer", "nft_transfer_call"],
    status: "proven",
  },
  {
    id: "T3",
    attack: "Keep a signature for a sealed vault",
    defence: "No signature can be requested while sealed; the signer sees no call",
    tests: ["sealed_vault_cannot_request_signature", "…_btc_signature", "…_sol_signature"],
    status: "proven",
  },
  {
    id: "T4",
    attack: "Race break_seal against a transfer",
    defence: "Receipts run one at a time; whichever runs first wins, the other fails cleanly",
    tests: ["race_break_then_transfer", "race_transfer_then_break"],
    status: "proven",
  },
  {
    id: "T5",
    attack: "Transfer while a withdrawal is being signed",
    defence: "A signature in flight means the vault is opened, which refuses transfers",
    tests: ["transfer_rejected_during_pending_signature"],
    status: "proven",
  },
  {
    id: "T6",
    attack: "Bypass the gate: approvals, the transfer_call return leg, a forgotten path",
    defence: "No approvals extension; the return leg uses the gate; a test fails if any other code writes the owner",
    tests: ["nft_approve_not_exposed", "single_owner_write_path", "resolve_keeps_opened_vault_with_receiver (a receiver opens it in the callback, then asks for it back: it stays opened, with the receiver)", "spike:testnet return-path on bearer.testnet: the same attack on vault No. 0039; it stayed with the receiver, opened (29 Nov)"],
    status: "proven",
  },
  {
    id: "T7",
    attack: "Make the contract sign arbitrary bytes",
    defence: "Typed withdrawals only, built in-contract: EVM native transfer, Bitcoin SIGHASH_ALL with change to the vault, Solana one system transfer with a recent blockhash",
    tests: ["rejects_calldata_shapes", "bip143_native_p2wpkh_vector", "rejects bad Bitcoin spends", "sol_single_transfer_only", "rejects bad Solana params"],
    status: "proven",
    chains: "Base, Bitcoin, Solana",
  },
  {
    id: "T8",
    attack: "Collide derivation paths to sign for another vault",
    defence: "Paths built only by the contract from sequential IDs and fixed chain tags",
    tests: ["paths_unique_per_vault_and_chain"],
    status: "proven",
  },
  {
    id: "T9",
    attack: "A signer timeout or error leaves the vault stuck",
    defence: "The callback never panics; the record fails, the vault stays opened, a retry works",
    tests: ["failed_signature_can_retry", "a failed Bitcoin signature fails the whole withdrawal", "a failed Ed25519 signature fails the withdrawal"],
    status: "proven",
    chains: "Base, Bitcoin, Solana",
  },
  {
    id: "T10",
    attack: "Two signatures exist after a retry",
    defence: "Both pay the same owner and spend the same coins or nonce; at most one confirms",
    tests: [
      "spike:testnet same-nonce on bearer.testnet: two signed Base withdrawals for nonce 0, Base Sepolia confirmed one and refused the other (9 Nov)",
      "spike:testnet same-coin on bearer.testnet: two signed spends of one testnet4 coin, both broadcast; block 163,878 confirmed one, the other never (29 Nov)",
      "pnpm demo:dry step 7 (Bitcoin: a simulated ledger accepts one of two spends of a coin)",
    ],
    status: "proven",
  },
  {
    id: "T11",
    attack: "Admin or upgrade powers",
    defence: "No admin, upgrade or raw-sign methods; full-access keys deleted; code hash published",
    tests: ["no_privileged_methods", "spike:testnet lock (bearer.testnet: 0 keys, 9 Nov)"],
    status: "proven",
  },
  {
    id: "T12",
    attack: "Drain storage to freeze the contract",
    defence: "Every state-growing call pays; the custody log is capped at 16",
    tests: ["create_deposit_covers_max_vault", "create_vault_requires_gas_for_keys"],
    status: "partly",
  },
  {
    id: "T13",
    attack: "A stale copy of a Bearer link takes the vault after it was passed on",
    defence: "A link is the key of the account holding the vault; passing it on moves the vault to another account, so an old copy controls an empty one",
    tests: ["testnet, 10 Nov: vault No. 0010 through three links and on to an account; each earlier link read empty"],
    status: "proven",
  },
  {
    id: "T14",
    attack: "A seller takes payment and never transfers",
    defence: "Out of scope: Bearer guarantees what you receive, not that someone pays you. Said on the How page",
    tests: [],
    status: "policy",
  },
  {
    id: "T15",
    attack: "Wrong display data from an indexer",
    defence: "Balances are labelled observed, with source and time; the contract never relies on them",
    tests: [],
    status: "policy",
  },
  {
    id: "T16",
    attack: "Deposits on the wrong network",
    defence: "Warnings in the deposit flow; the contract signs only for Base Sepolia",
    tests: [],
    status: "policy",
  },
  {
    id: "T17",
    attack: "The signer returns a signature for the wrong key",
    defence: "The callback checks every signature against the vault's own key before storing anything",
    tests: ["rejects_signature_from_wrong_key", "wrong-key Bitcoin and Ed25519 cases"],
    status: "proven",
    chains: "Base, Bitcoin, Solana",
  },
  {
    id: "T18",
    attack: "Someone who sees a Bearer link takes the vault first",
    defence: "By design, like cash: the page says so and offers to move it out; the key stays after #, never sent to a server",
    tests: [],
    status: "policy",
  },
  {
    id: "T19",
    attack: "Passing a vault on, or making links, stops halfway and loses the new key",
    defence: "The new link is stored and saved before anything moves; every step checks what already happened, so it resumes",
    tests: ["testnet, 10 Nov: a pass-on reloaded mid-move resumed and finished; a mint stopped after its vault was finished by a rerun"],
    status: "proven",
  },
  // The market (contracts/market), rows M1–M10.
  {
    id: "M1",
    attack: "Fake a listing by calling the market's nft_on_transfer directly",
    defence: "Only the Bearer contract may call it",
    tests: ["only_bearer_can_list"],
    status: "proven",
  },
  {
    id: "M2",
    attack: "Sell an opened vault, or one the seller no longer holds",
    defence: "The vault arrives through Bearer's sealed-only gate and stays in escrow; the gate checks again as it moves to the buyer",
    tests: ["opened_vault_cannot_be_listed", "a_signature_in_flight_blocks_the_sale"],
    status: "proven",
  },
  {
    id: "M3",
    attack: "Buyer pays and gets nothing, pays a different price, or races another buyer",
    defence: "Exact price; a sale in flight locks the listing; the vault moves before any money; a vault that didn't move refunds the buyer",
    tests: ["sold_vault_moves_first_then_seller_is_paid", "a_deposit_during_a_pending_sale_belongs_to_the_buyer", "buy_needs_the_exact_price", "double_buy_race", "failed_move_refunds_the_buyer"],
    status: "proven",
  },
  {
    id: "M4",
    attack: "A payout bounces and the money is lost",
    defence: "Kept as a claimable balance for whoever holds the account name",
    tests: ["bounced_payout_becomes_claimable"],
    status: "proven",
  },
  {
    id: "M5",
    attack: "Settlement stops halfway",
    defence: "Buying and delisting refuse under 60 Tgas; the callbacks never panic",
    tests: ["buy_needs_gas_for_the_whole_settlement", "failed_move_restores_the_listing"],
    status: "proven",
  },
  {
    id: "M6",
    attack: "Fill the market's storage for free",
    defence: "Each listing holds a 0.01 NEAR deposit checked against its storage, returned on sale or delisting",
    tests: ["listing_holds_the_deposit_and_covers_its_storage", "listing_without_deposit_returns_the_vault"],
    status: "proven",
  },
  {
    id: "M7",
    attack: "Someone else delists, or a delisted vault is bought",
    defence: "Only the seller delists; delisting removes the listing",
    tests: ["only_the_seller_can_delist", "buy_after_delist"],
    status: "proven",
  },
  {
    id: "M8",
    attack: "A vault sent to the market without a listing is stuck there",
    defence: "return_unlisted sends it to the holder before the market, read from the custody log; never a listed vault",
    tests: ["return_unlisted sends a stray vault back", "return_unlisted can't take a listed vault"],
    status: "proven",
  },
  {
    id: "M9",
    attack: "The market account's key holder acts as the owner of a listed vault",
    defence: "No admin or upgrade methods; full-access keys deleted at the locked deploy; until then the site shows the key count",
    tests: ["spike:market lock (bearer-market.testnet: 0 keys, 9 Nov)"],
    status: "proven",
  },
  // The scheduled handover (contracts/schedule), rows S1–S10.
  { id: "S1", attack: "Fake a schedule by calling the schedule's nft_on_transfer directly", defence: "Only the Bearer contract may call it", tests: ["only_bearer_can_schedule"], status: "proven" },
  { id: "S2", attack: "Release a scheduled vault before its date", defence: "release refuses until the block time reaches the date", tests: ["release_waits_for_the_date"], status: "proven" },
  { id: "S3", attack: "Release it to someone other than the recipient", defence: "The recipient is fixed when scheduling; release takes no recipient", tests: ["anyone_can_release_on_the_date"], status: "proven" },
  { id: "S4", attack: "Cancel what was promised", defence: "Only the giver, only if cancellable, only before the date", tests: ["irrevocable_schedule_cannot_be_cancelled", "only_the_giver_can_cancel", "no_cancelling_after_the_date"], status: "proven" },
  { id: "S5", attack: "The recipient's name isn't registered, so a squatter gets the vault", defence: "release checks the account exists first; otherwise the vault stays", tests: ["missing_recipient_keeps_the_vault"], status: "proven" },
  { id: "S6", attack: "The giver withdraws while the vault is scheduled", defence: "The schedule holds the vault and never breaks seals", tests: ["giver_cannot_withdraw_while_scheduled", "opened_vault_cannot_be_scheduled"], status: "proven" },
  { id: "S7", attack: "Fill the schedule's storage for free", defence: "Each schedule holds a 0.01 NEAR deposit, checked against its storage", tests: ["schedule_holds_the_deposit_and_covers_its_storage", "scheduling_without_deposit_returns_the_vault"], status: "proven" },
  { id: "S8", attack: "A handover stops halfway", defence: "Gas floors; callbacks never panic and put the schedule back to waiting", tests: ["failed_move_keeps_the_schedule"], status: "proven" },
  { id: "S9", attack: "A vault sent without a schedule is stuck", defence: "return_unscheduled sends it back to the holder before the schedule", tests: ["return_unscheduled tests"], status: "proven" },
  { id: "S10", attack: "The schedule account's key holder acts as the owner of a scheduled vault", defence: "No admin or upgrade methods; full-access keys deleted at the locked deploy; the site shows the lock state", tests: ["spike:schedule lock (bearer-schedule.testnet: 0 keys, 9 Nov)"], status: "proven" },
  {
    id: "M10",
    attack: "A buyer reads an observed balance as a guaranteed value",
    defence: "Listings show balances as observations, with source, time and confirmation status",
    tests: ["UI review"],
    status: "policy",
  },
];

export interface LockedContract {
  account: string;
  name: string;
  /** What it holds or does, in a few words. */
  role: string;
  /** contracts/res/<wasm>, the reproducible build, whose sha256 is in contracts/res/SHA256SUMS. */
  wasm: string;
  /** base58(sha256(wasm)): NEAR's code hash for that build. */
  codeHash: string;
  /** The commit the build came from; the contract's own source metadata names it too. */
  commit: string;
  /** The transaction that deleted its last key. */
  lockTx: string;
}

/**
 * Every Bearer contract on testnet: each one's code is the reproducible build in contracts/res,
 * and its keys were deleted. The Locked contracts workflow rebuilds each from its commit; pnpm
 * verify checks the same facts this page reads live.
 */
export const LOCKED_CONTRACTS: LockedContract[] = [
  { account: "bearer.testnet", name: "Vaults", role: "Mints vaults, keeps the seal, asks NEAR's MPC network to sign withdrawals", wasm: "bearer.wasm", codeHash: "PEsHBVDKpZ3fdpmfsJekrt52amLARnwRLWNXLQDVq1S", commit: "71f194ec6a5ade7fd8f3bc37b30b11c47981652d", lockTx: "J87dPH7D1LG7PLwvyzqwFbBKMsQ7pAd7Nxfn1DrvsaVT" },
  { account: "bearer-market.testnet", name: "Market", role: "Holds a listed vault in escrow until it sells", wasm: "market.wasm", codeHash: "7joKh4WSVFGb6EEsUpS6BeC1wtp3pepG2FQwBuAJqt7P", commit: "579df21fca6b54092a88711014e58a2b98cb547b", lockTx: "G8t9cc9xKa7ymc84hCtk8xeRG2JKBao8auFLKLg1SHVK" },
  { account: "bearer-schedule.testnet", name: "Scheduled handover", role: "Hands a vault on, sealed, on a set date", wasm: "schedule.wasm", codeHash: "9sLo27AU3jr3fSRSpQrNmCSDJKorpPN5huoNarJpJSkE", commit: "47b5d255a9187619e627f06576a39c344d3dfa32", lockTx: "6wAyfjD218s7DvCwuzK7nEtAdLDQK5eZujY3caDJRekx" },
  { account: "bearer-lend.testnet", name: "Lending", role: "Holds a pledged vault until the loan is repaid or due", wasm: "lend.wasm", codeHash: "9CP3cAHgpWBusdZeJCmhMVHuCGJm2sppZVP6sdprGmyU", commit: "883873deaa4da9208461327ec1cbc0bca22faa9b", lockTx: "Cia5mDdMobJJCPWUx6kgcAhuNDiYhBxBPukb1XW4ZFuX" },
  { account: "bearer-switch.testnet", name: "Dead man's switch", role: "Hands a vault on if its owner stops checking in", wasm: "switch.wasm", codeHash: "8UD16nKpgh2aZFd3SB6WUwZB29yBN5U7UxzsgBkonFhh", commit: "c74b2c8868ba98f309ea73c0f62bec69b35d9551", lockTx: "GyLmqGMPoCNf83WzN7BWvsy9EtK3KLxsDeQpvdtUfbnZ" },
  { account: "bearer-standing.testnet", name: "Standing payments", role: "Pays a fixed amount from a vault every period", wasm: "standing.wasm", codeHash: "BRHTRhTM4Y6WLGYncnyH5hJaGLJisCpDbXVWhiqvLNck", commit: "f4420f175f22dd05d77a0da5e5bb197107ffdc7d", lockTx: "AomwgGxHemBz2St6vCoRooPnSje7ZnGr2cYsfUkrrviX" },
  { account: "bearer-names.testnet", name: "Vault names", role: "Holds the lease on a vault's NEAR account name", wasm: "names.wasm", codeHash: "8DGCVLJV76K5eke8k5LeZWvTutm6DmaKGiK6jfiPzMxc", commit: "adfc12a501a6b1b6fbd920b9eb9f46dd9df40382", lockTx: "7TBFWa5Wo8xCb3AFRPU56ERs5fWkKTjUyzJpNbYfzwT9" },
  { account: "bearer-earn.testnet", name: "Vault earnings", role: "Streams NEAR to a vault; whoever holds it claims what has accrued", wasm: "earn.wasm", codeHash: "98dkxYWpuFMwQr26kLzQsLyN9wtmPiXvBpeVYAKGdaqf", commit: "b96ec266bdf4b8d2694439dc7f08dc779d5a2fd9", lockTx: "ECHEujFh6BraPRt2mYRjhbqZiwWvGPRMMnzQoXAvSQKo" },
];

export interface FleetAccount {
  account: string;
  role: string;
  /** House of Stake's code it runs, pinned by hash; null for the council, a plain account. */
  codeHash: string | null;
  lockTx: string;
}

/**
 * The TLA fleet vault names rent from: House of Stake's own contracts (houseofstake/tla-contracts,
 * the bytes on hosdemo.testnet), deployed by Bearer under bearer-tla.testnet, renewed to 2127, then
 * every key deleted, the council's last (docs/features/names.md, threats N8 and N10).
 */
export const TLA_FLEET = {
  root: "bearer-tla.testnet",
  registry: "registry.bearer-tla.testnet",
  /** House of Stake's shared wallet code that every name runs. Not Bearer's: its keys stay. */
  walletImpl: "impl.hosdemo.testnet",
  accounts: [
    { account: "bearer-tla.testnet", role: "The TLA, running the registrar", codeHash: "FDJaArRGydBTN5XyvnViokgXE4Qn81rhupNA81xXKhuv", lockTx: "A4U59yad3fa35Bh17rLhCyie2BoxDXpkZdeMt55fgtue" },
    { account: "registry.bearer-tla.testnet", role: "Leases and renewals", codeHash: "DYKXJSzjoAbJHfN9bpR3u3ggAaZoMA8hp1bWaswcUak6", lockTx: "9HmAcnvaqjftNTTZWs8CV7QZHpEVzhf96n6Wj3Vo4poA" },
    { account: "ext.bearer-tla.testnet", role: "House of Stake's extension", codeHash: "FYqeTgwQXv6Q7y1vcF63S6QB3YqVMpJYakGB32Ln7qZt", lockTx: "CwnQnti793ioNJMbztAxsRzH9HQsE49GCJ8cS1Z1x55X" },
    { account: "rec.bearer-tla.testnet", role: "Recovery, with unusable watchers", codeHash: "GqFi2eCNZ3K6VZphTe9E3nJkTfKPvVQyDAunhebbiZAm", lockTx: "CrTZogQo5iZz5KZDufhURN4LRAPJgm8jRcQi6CRB7iqD" },
    { account: "council.bearer-tla.testnet", role: "Every admin role: fees, rate, renewing the TLA", codeHash: null, lockTx: "6kRoSYoCihjdyUQfQTKR744q5j5Eag5FjF93ruTSDqYf" },
  ] satisfies FleetAccount[],
};

export const RUN_IT = [
  { label: "Unit tests (vectors: BIP143, BIP173/350, RLP, low-S, Solana shortvec)", cmd: "cargo test --manifest-path contracts/Cargo.toml" },
  { label: "Sandbox tests (bitcoinjs-lib, noble and @solana/web3.js check every signature)", cmd: "pnpm test:contracts" },
  { label: "Testnet signing spike against the real MPC signer", cmd: "cd contracts/tests && pnpm spike:testnet run" },
];
