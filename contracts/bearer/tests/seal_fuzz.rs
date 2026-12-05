//! Fuzzing the seal.
//!
//! Random sequences of everything anyone can do to `bearer.testnet` (create, transfer,
//! transfer-and-call, break the seal, withdraw on all three chains, fetch keys), by owners and by
//! strangers, with right and wrong deposits and gas, while every callback the contract asks for
//! (derived keys, signatures, the receiver's answer) arrives later, in a random order, with a
//! random result. After every step the seal's invariants are checked against the contract's own
//! views and the receipts it created:
//!
//! - I1  `state` only ever changes `Sealed → Opened`, and the opened record (when, by whom)
//!   never changes;
//! - I2  a vault changes hands only while sealed, so an opened vault never moves;
//! - I3  a `sign` request goes to the signer only from a withdrawal by the owner of an opened
//!   vault, and the vault's count goes up by exactly the number of requests;
//! - I4  a sealed vault has 0 signatures requested, 0 withdrawals and no withdrawal records;
//! - P1  only the owner opens a vault, only a sealed one, and only with `break_seal`;
//! - P2  the signature count never goes down;
//! - P3  callbacks never panic, whatever the signer or the receiver answers (T9);
//! - P4  the custody log ends with the current owner.
//!
//! I1 to I4 are the invariants of docs/THREAT_MODEL.md (I5, unique derivation paths, has its own
//! unit test in vault.rs).
//!
//! This drives the contract's Rust code directly, the same source the locked `bearer.testnet`
//! was built from: `git diff 71f194e -- contracts/bearer/src` is empty, and CI checks it. A call
//! that panics is rolled back, as on chain. What it can't reach are the checks NEAR's generated
//! entry points add (`#[private]`, `#[payable]`); the sandbox tests cover those on the wasm.
//!
//! `BEARER_FUZZ_CASES` (default 300) and `BEARER_FUZZ_STEPS` (default 80) set the size,
//! `BEARER_FUZZ_SEED` the first seed. A failure prints its seed and the steps that led to it.

use std::cell::Cell;
use std::collections::HashMap;
use std::panic::{self, AssertUnwindSafe};

use bearer::{Contract, VaultState, VaultView, WithdrawalParams};
use near_contract_standards::non_fungible_token::core::{
    NonFungibleTokenCore, NonFungibleTokenResolver,
};
use near_sdk::serde_json::{self, json, Value};
use near_sdk::test_utils::{get_created_receipts, VMContextBuilder};
use near_sdk::{env, mock::MockAction, AccountId, Gas, NearToken, PromiseResult};

const CONTRACT: &str = "bearer.test.near";
const SIGNER: &str = "signer.test.near";
/// A contract that receives vaults through `nft_transfer_call`, and may act while it holds one.
const RECEIVER: &str = "receiver.test.near";
const PEOPLE: [&str; 4] = [
    "alice.test.near",
    "bob.test.near",
    "carol.test.near",
    "mallory.test.near",
];
const CREATE_DEPOSIT: u128 = 5 * 10u128.pow(22);
const WITHDRAW_DEPOSIT: u128 = 10u128.pow(22);
const MAX_VAULTS: usize = 6;

/* ---------- a small, seeded PRNG: no dependency, same sequence everywhere ---------- */

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        // SplitMix64.
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    fn chance(&mut self, percent: u64) -> bool {
        self.next() % 100 < percent
    }
    fn pick<'a, T>(&mut self, items: &'a [T]) -> &'a T {
        &items[self.below(items.len())]
    }
}

/* ---------- the mocked chain, with rollback ---------- */

thread_local! {
    /// While set, panics inside a step are expected and not printed.
    static QUIET: Cell<bool> = const { Cell::new(false) };
}

fn install_quiet_hook() {
    let default = panic::take_hook();
    panic::set_hook(Box::new(move |info| {
        if !QUIET.with(Cell::get) {
            default(info);
        }
    }));
}

fn acct(s: &str) -> AccountId {
    s.parse().unwrap()
}

/// A promise result, as the runtime hands it to a callback. (near-sdk's isn't `Clone`.)
#[derive(Clone, Debug)]
enum Answer {
    Ok(Vec<u8>),
    Failed,
}

struct Call {
    who: String,
    deposit: u128,
    gas_tgas: u64,
    results: Vec<Answer>,
}

struct Chain {
    contract: Contract,
    now: u64,
}

thread_local! {
    static CACHE: std::cell::RefCell<HashMap<std::any::TypeId, Box<dyn std::any::Any>>> = Default::default();
}

/// near-sdk builds its runtime configs by parsing them, every time; parse each once.
fn cached<T: Clone + 'static>(make: fn() -> T) -> T {
    CACHE.with(|c| {
        c.borrow_mut()
            .entry(std::any::TypeId::of::<T>())
            .or_insert_with(|| Box::new(make()))
            .downcast_ref::<T>()
            .unwrap()
            .clone()
    })
}

fn take_storage() -> HashMap<Vec<u8>, Vec<u8>> {
    near_sdk::mock::with_mocked_blockchain(|b| b.take_storage())
}

fn set_env(call: &Call, now: u64, storage: HashMap<Vec<u8>, Vec<u8>>) {
    let ctx = VMContextBuilder::new()
        .current_account_id(acct(CONTRACT))
        .predecessor_account_id(acct(&call.who))
        .signer_account_id(acct(&call.who))
        .attached_deposit(NearToken::from_yoctonear(call.deposit))
        .prepaid_gas(Gas::from_tgas(call.gas_tgas))
        .account_balance(NearToken::from_near(1_000_000))
        .storage_usage(1_000_000)
        .block_timestamp(now)
        .build();
    env::set_blockchain_interface(near_sdk::MockedBlockchain::new(
        ctx,
        cached(near_sdk::test_vm_config),
        cached(near_sdk::RuntimeFeesConfig::test),
        call.results
            .iter()
            .map(|r| match r {
                Answer::Ok(b) => PromiseResult::Successful(b.clone()),
                Answer::Failed => PromiseResult::Failed,
            })
            .collect(),
        storage,
        HashMap::default(),
        None,
    ));
}

fn panic_text(payload: Box<dyn std::any::Any + Send>) -> String {
    if let Some(s) = payload.downcast_ref::<String>() {
        s.clone()
    } else if let Some(s) = payload.downcast_ref::<&str>() {
        s.to_string()
    } else {
        "panic".to_string()
    }
}

impl Chain {
    fn new() -> Self {
        let call = Call {
            who: CONTRACT.into(),
            deposit: 0,
            gas_tgas: 300,
            results: vec![],
        };
        set_env(&call, 1, HashMap::default());
        let config = serde_json::from_value(json!({
            "evm_chain_ids": [84532],
            "max_btc_inputs": 4,
            "create_deposit": CREATE_DEPOSIT.to_string(),
            "withdraw_deposit": WITHDRAW_DEPOSIT.to_string(),
            "mpc_sign_deposit": "1",
        }))
        .unwrap();
        let contract = Contract::new(
            acct(SIGNER),
            config,
            Some("https://example.test/nft".into()),
        );
        Self { contract, now: 1 }
    }

    /// Runs one call as the chain would: if it panics, nothing it did is kept.
    fn run<R>(
        &mut self,
        call: Call,
        f: impl FnOnce(&mut Contract) -> R,
    ) -> Result<Vec<near_sdk::mock::Receipt>, String> {
        self.now += 1_000_000_000;
        let storage = take_storage();
        let saved = near_sdk::borsh::to_vec(&self.contract).unwrap();
        set_env(&call, self.now, storage.clone());
        QUIET.with(|q| q.set(true));
        let out = panic::catch_unwind(AssertUnwindSafe(|| {
            f(&mut self.contract);
        }));
        QUIET.with(|q| q.set(false));
        match out {
            Ok(()) => Ok(get_created_receipts()),
            Err(p) => {
                self.contract = near_sdk::borsh::from_slice(&saved).unwrap();
                set_env(&call, self.now, storage);
                Err(panic_text(p))
            }
        }
    }

    fn views(&self) -> HashMap<String, VaultView> {
        let mut out = HashMap::new();
        for id in 1..=MAX_VAULTS as u64 + 1 {
            if let Some(v) = self.contract.vault(id.to_string()) {
                out.insert(id.to_string(), v);
            }
        }
        out
    }

    fn withdrawals_of(&self, id: &str) -> usize {
        self.contract
            .withdrawals(id.to_string(), None, Some(1000))
            .len()
    }
}

/* ---------- what can happen ---------- */

#[derive(Debug, Clone)]
enum Action {
    Create {
        who: String,
    },
    FetchKeys {
        who: String,
        token: String,
    },
    Transfer {
        who: String,
        token: String,
        to: String,
        deposit: u128,
    },
    TransferCall {
        who: String,
        token: String,
        to: String,
        deposit: u128,
    },
    BreakSeal {
        who: String,
        token: String,
        deposit: u128,
    },
    Withdraw {
        who: String,
        token: String,
        chain: &'static str,
        inputs: usize,
        deposit_ok: bool,
        gas_ok: bool,
        valid: bool,
    },
    Deliver {
        pending: usize,
        outcome: u8,
    },
}

/// A callback the contract asked for, waiting for the runtime to deliver it.
#[derive(Debug, Clone)]
struct Pending {
    method: String,
    args: Value,
    /// How many promise results the callback reads (one per joined promise).
    results: usize,
}

fn is_callback(method: &str) -> bool {
    matches!(
        method,
        "on_derived_keys"
            | "on_evm_signed"
            | "on_btc_signed"
            | "on_sol_signed"
            | "nft_resolve_transfer"
    )
}

/// A secp256k1 key the contract will accept: the curve's generator, as NEAR writes keys.
fn valid_secp_key() -> String {
    let g = "79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8";
    let bytes: Vec<u8> = (0..64)
        .map(|i| u8::from_str_radix(&g[2 * i..2 * i + 2], 16).unwrap())
        .collect();
    format!("secp256k1:{}", bs58::encode(bytes).into_string())
}

fn results_for(p: &Pending, outcome: u8) -> Vec<Answer> {
    let one = |r: Answer| (0..p.results).map(|_| r.clone()).collect::<Vec<_>>();
    match (p.method.as_str(), outcome % 4) {
        ("on_derived_keys", 0 | 1) => {
            let k = valid_secp_key();
            let sol = format!("ed25519:{}", bs58::encode([7u8; 32]).into_string());
            [k.clone(), k, sol]
                .iter()
                .map(|s| Answer::Ok(serde_json::to_vec(s).unwrap()))
                .collect()
        }
        ("on_derived_keys", 2) => one(Answer::Failed),
        ("on_derived_keys", _) => one(Answer::Ok(b"\"secp256k1:nope\"".to_vec())),
        ("nft_resolve_transfer", 0) => vec![Answer::Ok(b"true".to_vec())],
        ("nft_resolve_transfer", 1) => vec![Answer::Ok(b"false".to_vec())],
        ("nft_resolve_transfer", 2) => vec![Answer::Failed],
        ("nft_resolve_transfer", _) => vec![Answer::Ok(b"garbage".to_vec())],
        // A signer that fails, answers nonsense, or answers a well-formed signature that isn't
        // the vault's: none of these must ever panic the callback.
        (_, 0) => one(Answer::Failed),
        (_, 1) => one(Answer::Ok(b"{}".to_vec())),
        (_, 2) => one(Answer::Ok(
            serde_json::to_vec(&json!({
                "scheme": "Secp256k1",
                "big_r": { "affine_point": format!("02{}", "11".repeat(32)) },
                "s": { "scalar": "22".repeat(32) },
                "recovery_id": 0
            }))
            .unwrap(),
        )),
        (_, _) => one(Answer::Ok(vec![0xff; 600])),
    }
}

fn withdraw_params(chain: &str, inputs: usize, valid: bool) -> WithdrawalParams {
    let v = match chain {
        "evm" => json!({
            "chain": "evm",
            "chain_id": if valid { "84532" } else { "1" },
            "nonce": "0",
            "to": "0x00000000000000000000000000000000000000aa",
            "amount_wei": "1000",
            "gas_limit": "21000",
            "max_fee_per_gas": "2000000000",
            "max_priority_fee_per_gas": "1000000000"
        }),
        "btc" => json!({
            "chain": "btc",
            "inputs": (0..inputs).map(|i| json!({ "txid": format!("{:064x}", i + 1), "vout": 0, "value_sat": "50000" })).collect::<Vec<_>>(),
            "to_address": if valid { "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx" } else { "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4" },
            "amount_sat": "20000",
            "fee_sat": "1000"
        }),
        _ => json!({
            "chain": "sol",
            "recent_blockhash": if valid { "3SPUWvuNQALMPKUaABs4CjQ3X8H8TfRWcb8gcXd7nUoE" } else { "not-a-blockhash" },
            "to": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
            "lamports": "1500000"
        }),
    };
    serde_json::from_value(v).unwrap()
}

/* ---------- one case ---------- */

#[derive(Default, Debug)]
struct Tally {
    steps: usize,
    created: usize,
    opened: usize,
    handed_over: usize,
    refused_moves_of_opened: usize,
    refused_withdrawals_while_sealed: usize,
    sign_requests: usize,
    callbacks: usize,
    returned_by_receiver: usize,
}

fn choose(rng: &mut Rng, views: &HashMap<String, VaultView>, pending: &[Pending]) -> Action {
    let actors: Vec<&str> = PEOPLE.iter().copied().chain([RECEIVER]).collect();
    let mut ids: Vec<String> = views.keys().cloned().collect();
    ids.sort();
    if ids.is_empty() || (ids.len() < MAX_VAULTS && rng.chance(8)) {
        return Action::Create {
            who: rng.pick(&PEOPLE).to_string(),
        };
    }
    if !pending.is_empty() && rng.chance(30) {
        return Action::Deliver {
            pending: rng.below(pending.len()),
            outcome: rng.below(4) as u8,
        };
    }
    let token = if rng.chance(3) {
        "999".to_string()
    } else {
        rng.pick(&ids).clone()
    };
    // Mostly the owner, so things happen; often anyone else, so they're refused.
    let owner = views.get(&token).map(|v| v.owner_id.to_string());
    let who = match owner {
        Some(o) if rng.chance(65) => o,
        _ => rng.pick(&actors).to_string(),
    };
    let to = if rng.chance(25) {
        RECEIVER.to_string()
    } else {
        rng.pick(&PEOPLE).to_string()
    };
    let deposit = *rng.pick(&[1u128, 1, 1, 1, 0, 2]);
    match rng.below(10) {
        0 => Action::FetchKeys { who, token },
        1 | 2 => Action::Transfer {
            who,
            token,
            to,
            deposit,
        },
        3 => Action::TransferCall {
            who,
            token,
            to,
            deposit,
        },
        4 => Action::BreakSeal {
            who,
            token,
            deposit,
        },
        _ => Action::Withdraw {
            who,
            token,
            chain: rng.pick(&["evm", "btc", "sol"]),
            inputs: rng.below(6),
            deposit_ok: rng.chance(90),
            gas_ok: rng.chance(90),
            valid: rng.chance(85),
        },
    }
}

fn sign_requests(receipts: &[near_sdk::mock::Receipt]) -> usize {
    receipts
        .iter()
        .filter(|r| r.receiver_id.as_str() == SIGNER)
        .flat_map(|r| r.actions.iter())
        .filter(|a| matches!(a, MockAction::FunctionCallWeight { method_name, .. } if method_name.as_slice() == b"sign"))
        .count()
}

fn callbacks_in(receipts: &[near_sdk::mock::Receipt], joined: usize) -> Vec<Pending> {
    let mut out = vec![];
    for r in receipts
        .iter()
        .filter(|r| r.receiver_id.as_str() == CONTRACT)
    {
        for a in &r.actions {
            if let MockAction::FunctionCallWeight {
                method_name, args, ..
            } = a
            {
                let method = String::from_utf8_lossy(method_name).to_string();
                if is_callback(&method) {
                    let results = match method.as_str() {
                        "on_derived_keys" => 3,
                        "on_btc_signed" => joined.max(1),
                        _ => 1,
                    };
                    out.push(Pending {
                        method,
                        args: serde_json::from_slice(args).unwrap(),
                        results,
                    });
                }
            }
        }
    }
    out
}

fn str_arg(v: &Value, k: &str) -> String {
    v[k].as_str().unwrap().to_string()
}

fn perform(
    chain: &mut Chain,
    action: &Action,
    pending: &mut Vec<Pending>,
) -> (
    Result<Vec<near_sdk::mock::Receipt>, String>,
    Option<Pending>,
) {
    let call = |who: &str, deposit: u128, gas_tgas: u64| Call {
        who: who.into(),
        deposit,
        gas_tgas,
        results: vec![],
    };
    match action.clone() {
        Action::Create { who } => (
            chain.run(call(&who, CREATE_DEPOSIT, 300), |c| {
                c.create_vault(None, serde_json::from_value(json!("obsidian")).unwrap());
            }),
            None,
        ),
        Action::FetchKeys { who, token } => (
            chain.run(call(&who, 0, 300), |c| c.fetch_keys(token).detach()),
            None,
        ),
        Action::Transfer {
            who,
            token,
            to,
            deposit,
        } => (
            chain.run(call(&who, deposit, 300), |c| {
                c.nft_transfer(acct(&to), token, None, None)
            }),
            None,
        ),
        Action::TransferCall {
            who,
            token,
            to,
            deposit,
        } => (
            chain.run(call(&who, deposit, 300), |c| {
                let _ = c.nft_transfer_call(acct(&to), token, None, None, "fuzz".into());
            }),
            None,
        ),
        Action::BreakSeal {
            who,
            token,
            deposit,
        } => (
            chain.run(call(&who, deposit, 300), |c| c.break_seal(token)),
            None,
        ),
        Action::Withdraw {
            who,
            token,
            chain: which,
            inputs,
            deposit_ok,
            gas_ok,
            valid,
        } => {
            let per = WITHDRAW_DEPOSIT + 1;
            let n = if which == "btc" {
                inputs.max(if valid { 1 } else { 0 })
            } else {
                1
            };
            let deposit = if deposit_ok {
                per * n.max(1) as u128
            } else {
                per - 1
            };
            let gas = if gas_ok { 300 } else { 20 };
            let params = withdraw_params(which, n, valid);
            (
                chain.run(call(&who, deposit, gas), |c| match params {
                    WithdrawalParams::Evm(p) => {
                        c.withdraw_evm(token, p).detach();
                    }
                    WithdrawalParams::Btc(p) => {
                        c.withdraw_btc(token, p).detach();
                    }
                    WithdrawalParams::Sol(p) => {
                        c.withdraw_sol(token, p).detach();
                    }
                }),
                None,
            )
        }
        Action::Deliver {
            pending: i,
            outcome,
        } => {
            let p = pending.remove(i);
            let results = results_for(&p, outcome);
            let c = Call {
                who: CONTRACT.into(),
                deposit: 0,
                gas_tgas: 300,
                results,
            };
            let a = p.args.clone();
            let out = chain.run(c, |c| match p.method.as_str() {
                "on_derived_keys" => c.on_derived_keys(str_arg(&a, "token_id")),
                "on_evm_signed" => {
                    c.on_evm_signed(str_arg(&a, "token_id"), a["index"].as_u64().unwrap() as u32)
                }
                "on_btc_signed" => {
                    c.on_btc_signed(str_arg(&a, "token_id"), a["index"].as_u64().unwrap() as u32)
                }
                "on_sol_signed" => {
                    c.on_sol_signed(str_arg(&a, "token_id"), a["index"].as_u64().unwrap() as u32)
                }
                _ => {
                    let _ = c.nft_resolve_transfer(
                        acct(&str_arg(&a, "previous_owner_id")),
                        acct(&str_arg(&a, "receiver_id")),
                        str_arg(&a, "token_id"),
                        serde_json::from_value(a["approved_account_ids"].clone()).unwrap(),
                    );
                }
            });
            (out, Some(p))
        }
    }
}

fn check(
    action: &Action,
    delivered: Option<&Pending>,
    outcome: &Result<Vec<near_sdk::mock::Receipt>, String>,
    pre: &HashMap<String, VaultView>,
    post: &HashMap<String, VaultView>,
    chain: &Chain,
    tally: &mut Tally,
) -> Result<(), String> {
    let sealed = |v: &VaultView| matches!(v.state, VaultState::Sealed);

    // Invariants that hold of every vault, after every step.
    for (id, v) in post {
        if sealed(v)
            && (v.signatures_requested != 0
                || v.withdrawal_count != 0
                || chain.withdrawals_of(id) != 0)
        {
            return Err(format!(
                "I4: sealed vault {id} has {} signatures, {} withdrawals",
                v.signatures_requested, v.withdrawal_count
            ));
        }
        if v.custody.last().map(|c| &c.account_id) != Some(&v.owner_id) {
            return Err(format!(
                "P4: vault {id}'s custody log ends with {:?}, but {} holds it",
                v.custody.last().map(|c| c.account_id.to_string()),
                v.owner_id
            ));
        }
        if let Some(before) = pre.get(id) {
            if !sealed(before) && sealed(v) {
                return Err(format!("I1: vault {id} went from opened back to sealed"));
            }
            if !sealed(before) && before.state != v.state {
                return Err(format!(
                    "I1: opened vault {id}'s record changed from {:?} to {:?}",
                    before.state, v.state
                ));
            }
            if !sealed(before) && before.owner_id != v.owner_id {
                return Err(format!(
                    "I2: opened vault {id} moved from {} to {}",
                    before.owner_id, v.owner_id
                ));
            }
            if before.owner_id != v.owner_id {
                tally.handed_over += 1;
                if matches!(action, Action::Deliver { .. }) {
                    tally.returned_by_receiver += 1;
                }
            }
            if v.signatures_requested < before.signatures_requested {
                return Err(format!("P2: vault {id}'s signature count went down"));
            }
            if sealed(before) && !sealed(v) {
                match action {
                    Action::BreakSeal { who, token, .. }
                        if token == id && *who == before.owner_id.as_str() =>
                    {
                        if !matches!(&v.state, VaultState::Opened { by, .. } if by.as_str() == who)
                        {
                            return Err(format!(
                                "P1: vault {id} opened, but not recorded as opened by {who}"
                            ));
                        }
                        tally.opened += 1;
                    }
                    _ => return Err(format!("P1: vault {id} was opened by {action:?}")),
                }
            }
        }
    }

    // What this step did.
    match outcome {
        Ok(receipts) => {
            let signs = sign_requests(receipts);
            if signs > 0 {
                let Action::Withdraw { who, token, .. } = action else {
                    return Err(format!("I3: {action:?} sent {signs} sign requests"));
                };
                let before = pre
                    .get(token)
                    .ok_or("I3: sign request for a vault that didn't exist")?;
                if sealed(before) {
                    return Err(format!(
                        "I3: sealed vault {token} got {signs} sign requests"
                    ));
                }
                if before.owner_id.as_str() != who {
                    return Err(format!(
                        "I3: {who} got sign requests for vault {token}, held by {}",
                        before.owner_id
                    ));
                }
                let after = &post[token];
                if (after.signatures_requested - before.signatures_requested) as usize != signs {
                    return Err(format!(
                        "I3: vault {token} counted {} new signatures for {signs} requests",
                        after.signatures_requested - before.signatures_requested
                    ));
                }
                tally.sign_requests += signs;
            }
            if matches!(action, Action::Create { .. }) {
                tally.created += 1;
            }
        }
        Err(msg) => {
            if let Some(p) = delivered {
                return Err(format!("P3: callback {} panicked: {msg}", p.method));
            }
            match action {
                Action::Transfer { token, .. } | Action::TransferCall { token, .. }
                    if pre.get(token).is_some_and(|v| !sealed(v)) =>
                {
                    tally.refused_moves_of_opened += 1
                }
                Action::Withdraw { token, .. } if pre.get(token).is_some_and(sealed) => {
                    tally.refused_withdrawals_while_sealed += 1
                }
                _ => {}
            }
        }
    }
    // A withdrawal on a sealed vault never succeeds.
    if let (Ok(_), Action::Withdraw { token, .. }) = (outcome, action) {
        if pre.get(token).is_some_and(sealed) {
            return Err(format!("I3: withdrawal on sealed vault {token} succeeded"));
        }
    }
    Ok(())
}

fn run_case(seed: u64, steps: usize, tally: &mut Tally) -> Result<(), String> {
    let mut rng = Rng(seed);
    let mut chain = Chain::new();
    let mut pending: Vec<Pending> = vec![];
    let mut trace: Vec<String> = vec![];
    let mut pre = chain.views();
    for step in 0..steps {
        let action = choose(&mut rng, &pre, &pending);
        let (outcome, delivered) = perform(&mut chain, &action, &mut pending);
        let post = chain.views();
        trace.push(format!(
            "{step:>3}. {action:?}{} -> {}",
            delivered
                .as_ref()
                .map(|p| format!(" [{} {}]", p.method, p.args))
                .unwrap_or_default(),
            match &outcome {
                Ok(_) => "ok".to_string(),
                Err(e) => format!("refused: {}", e.chars().take(80).collect::<String>()),
            }
        ));
        if let Err(why) = check(
            &action,
            delivered.as_ref(),
            &outcome,
            &pre,
            &post,
            &chain,
            tally,
        ) {
            return Err(format!(
                "seed {seed}, step {step}: {why}\n{}",
                trace.join("\n")
            ));
        }
        if let Ok(receipts) = &outcome {
            pending.extend(callbacks_in(receipts, sign_requests(receipts)));
        }
        pre = post;
        tally.callbacks += usize::from(delivered.is_some());
        tally.steps += 1;
    }
    Ok(())
}

fn env_num(key: &str, default: u64) -> u64 {
    std::env::var(key)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

#[test]
fn the_seal_holds_under_random_sequences() {
    install_quiet_hook();
    let cases = env_num("BEARER_FUZZ_CASES", 300);
    let steps = env_num("BEARER_FUZZ_STEPS", 80) as usize;
    let first = env_num("BEARER_FUZZ_SEED", 0xBEA2E2);
    let mut tally = Tally::default();
    for seed in first..first + cases {
        if let Err(e) = run_case(seed, steps, &mut tally) {
            panic!("the seal broke.\n{e}");
        }
    }
    println!("seal fuzz: {cases} cases from seed {first}, {tally:#?}");
    // The run has to have tried the things that matter, or a pass would mean nothing.
    let min = cases as usize / 10;
    assert!(tally.opened >= min, "too few seals broken: {tally:?}");
    assert!(tally.handed_over >= min, "too few hand-overs: {tally:?}");
    assert!(
        tally.refused_moves_of_opened >= min,
        "too few attempts to move opened vaults: {tally:?}"
    );
    assert!(
        tally.refused_withdrawals_while_sealed >= min,
        "too few withdrawals tried while sealed: {tally:?}"
    );
    assert!(
        tally.sign_requests >= min,
        "too few signatures requested: {tally:?}"
    );
    assert!(
        tally.returned_by_receiver >= 1,
        "no vault ever came back from a receiver: {tally:?}"
    );
}
