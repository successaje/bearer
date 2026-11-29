//! Bearer earnings: NEAR that accrues to whoever holds a vault, like a bearer bond's coupons.
//!
//! Anyone can fund a stream to a vault: an amount of NEAR that accrues second by second over a
//! term. Whoever holds the vault when they claim takes everything accrued and not yet claimed,
//! sealed or not. A former holder can't: each claim asks Bearer who holds the vault at that moment
//! (E1). Unclaimed earnings pass on with the vault, but its holder can claim them at any time, so a
//! seller can take what accrued up to the hand-over; what a buyer can count on is the stream still
//! to come (E8).
//!
//! A funder may make a stream stoppable. Stopping freezes what has accrued, which stays the
//! vault's, and returns the rest to the funder (E3). An unstoppable stream runs to its end (E4).
//!
//! This contract never holds or moves a vault, and has no admin, owner or upgrade methods (E10).
//! Threats E1–E12 in docs/THREAT_MODEL.md.
#![allow(deprecated)] // storage-measured collections, as in the Bearer contract

use near_contract_standards::non_fungible_token::TokenId;
use near_sdk::collections::LookupMap;
use near_sdk::json_types::{U128, U64};
use near_sdk::serde_json::{self, json, Value};
use near_sdk::{
    assert_one_yocto, env, near, require, AccountId, BorshStorageKey, Gas, NearToken,
    PanicOnDefault, Promise,
};

const GAS_FOR_VAULT_VIEW: Gas = Gas::from_tgas(10);
const GAS_FOR_ON_FUNDING: Gas = Gas::from_tgas(20);
const GAS_FOR_FUNDING: Gas = Gas::from_tgas(40);
/// Up to 32 streams read and written, and the payouts: measured in the sandbox tests.
const GAS_FOR_ON_CLAIM: Gas = Gas::from_tgas(60);
const GAS_FOR_CLAIM: Gas = Gas::from_tgas(80);
const GAS_FOR_ON_PAYOUT: Gas = Gas::from_tgas(5);
const MAX_VIEW: usize = 16 * 1024;
const NS: u64 = 1_000_000_000;

/// The least a stream can carry, so a vault's 32 slots can't be filled for pennies (E7).
pub const MIN_STREAM: NearToken = NearToken::from_millinear(100);
/// Pays for a stream's record (well over its ~300 bytes). Back to the funder once the stream is
/// finished and fully claimed (E12).
pub const STREAM_STORAGE: NearToken = NearToken::from_millinear(10);
pub const MAX_STREAMS_PER_VAULT: usize = 32;
pub const MIN_TERM_SECS: u64 = 60;
pub const MAX_TERM_SECS: u64 = 10 * 365 * 86_400;
pub const MAX_MEMO_CHARS: usize = 80;

#[derive(BorshStorageKey)]
#[near]
enum StorageKey {
    Streams,
    ByVault,
    Held,
}

/// NEAR that accrues to a vault from `start_ns` to `end_ns`, in a straight line.
#[near(serializers = [borsh])]
#[derive(Clone, Debug, PartialEq)]
pub struct Stream {
    pub id: u64,
    pub token_id: TokenId,
    pub funder: AccountId,
    pub total: u128,
    pub start_ns: u64,
    pub end_ns: u64,
    pub stoppable: bool,
    pub stopped_at_ns: Option<u64>,
    /// Paid to the vault's holders so far.
    pub claimed: u128,
    pub memo: Option<String>,
}

impl Stream {
    /// When accrual ends: the stop, if there was one, else the end of the term.
    pub fn until_ns(&self) -> u64 {
        self.stopped_at_ns.unwrap_or(self.end_ns).min(self.end_ns)
    }

    pub fn accrued(&self, now_ns: u64) -> u128 {
        accrued_at(self.total, self.start_ns, self.end_ns, now_ns.min(self.until_ns()))
    }

    /// Nothing more will ever accrue.
    pub fn finished(&self, now_ns: u64) -> bool {
        self.stopped_at_ns.is_some() || now_ns >= self.end_ns
    }
}

/// What a stream of `total` over [`start`, `end`) has accrued by `t`: exact floor of
/// total·(t−start)/(end−start), without overflowing u128 for any amount or term (E6).
pub fn accrued_at(total: u128, start: u64, end: u64, t: u64) -> u128 {
    if t <= start || end <= start {
        return 0;
    }
    if t >= end {
        return total;
    }
    let d = u128::from(end - start);
    let e = u128::from(t - start);
    (total / d) * e + (total % d) * e / d
}

/// A note shown beside a stream: at most 80 characters, with no control or bidi-override
/// characters that could disguise it (E9).
pub fn valid_memo(memo: &str) -> bool {
    memo.chars().count() <= MAX_MEMO_CHARS
        && !memo.chars().any(|c| {
            c.is_control() || ('\u{202a}'..='\u{202e}').contains(&c) || ('\u{2066}'..='\u{2069}').contains(&c)
        })
}

#[near(serializers = [json])]
#[derive(Clone, Debug, PartialEq)]
pub struct StreamView {
    pub id: U64,
    pub token_id: TokenId,
    pub funder: AccountId,
    pub total: U128,
    pub start_ns: U64,
    pub end_ns: U64,
    pub stoppable: bool,
    pub stopped_at_ns: Option<U64>,
    pub claimed: U128,
    /// Accrued so far, claimed or not.
    pub accrued: U128,
    /// Accrued and not yet claimed: what the vault's holder would get now.
    pub claimable: U128,
    pub memo: Option<String>,
}

#[near(serializers = [json])]
pub struct EarnConfig {
    pub nft_contract: AccountId,
    pub min_stream: U128,
    pub stream_storage: U128,
    pub max_streams_per_vault: u32,
    pub min_term_secs: U64,
    pub max_term_secs: U64,
}

/// The parts of Bearer's `vault` view this contract reads.
#[near(serializers = [json])]
#[derive(Clone, Debug)]
pub struct VaultSummary {
    pub owner_id: AccountId,
}

/// NEP-297 event under this contract's own standard.
fn emit(event: &str, data: Value) {
    let payload = json!({
        "standard": "bearer_earn",
        "version": "1.0.0",
        "event": event,
        "data": [data],
    });
    env::log_str(&format!("EVENT_JSON:{payload}"));
}

#[near(
    contract_state,
    contract_metadata(standard(standard = "nep297", version = "1.0.0"))
)]
#[derive(PanicOnDefault)]
pub struct Earn {
    nft_contract: AccountId,
    next_id: u64,
    streams: LookupMap<u64, Stream>,
    /// Vault → its streams' ids, at most 32.
    by_vault: LookupMap<TokenId, Vec<u64>>,
    /// Payouts that bounced, per account, for `claim_held`.
    held: LookupMap<AccountId, NearToken>,
}

#[near]
impl Earn {
    /// No owner, admin or upgrade methods exist (E10). The Bearer contract is fixed here.
    #[init]
    pub fn new(nft_contract: AccountId) -> Self {
        require!(nft_contract != env::current_account_id(), "ERR_CONFIG");
        Self {
            nft_contract,
            next_id: 1,
            streams: LookupMap::new(StorageKey::Streams),
            by_vault: LookupMap::new(StorageKey::ByVault),
            held: LookupMap::new(StorageKey::Held),
        }
    }

    /// Streams NEAR to vault `token_id` over `term_secs`, from when Bearer confirms the vault
    /// exists. Attach the amount plus 0.01 NEAR for the record (returned once the stream is done
    /// and claimed). If the vault doesn't exist or already has 32 streams, it all comes back (E5).
    /// `stoppable`: whether you may stop it later, taking back what hasn't accrued (E3, E4).
    /// Fails: `ERR_DEPOSIT`, `ERR_TERM`, `ERR_MEMO`, `ERR_GAS`.
    #[payable]
    pub fn fund(&mut self, token_id: TokenId, term_secs: U64, stoppable: bool, memo: Option<String>) -> Promise {
        let attached = env::attached_deposit();
        require!(attached >= MIN_STREAM.saturating_add(STREAM_STORAGE), "ERR_DEPOSIT");
        require!((MIN_TERM_SECS..=MAX_TERM_SECS).contains(&term_secs.0), "ERR_TERM");
        let memo = memo.map(|m| m.trim().to_string()).filter(|m| !m.is_empty());
        require!(memo.as_deref().is_none_or(valid_memo), "ERR_MEMO");
        require!(env::prepaid_gas() >= GAS_FOR_FUNDING, "ERR_GAS");
        let funder = env::predecessor_account_id();
        self.read_vault(&token_id).then(
            Self::ext(env::current_account_id())
                .with_static_gas(GAS_FOR_ON_FUNDING)
                .on_vault_for_funding(token_id, funder, U128(attached.as_yoctonear()), term_secs, stoppable, memo),
        )
    }

    /// The vault's holder takes everything its streams have accrued and not yet paid out, sealed
    /// or not. Attach 1 yoctoNEAR and at least 80 Tgas. Refused for anyone who doesn't hold the
    /// vault at the moment Bearer answers (E1, E2).
    /// Fails: `ERR_NO_STREAMS`, `ERR_GAS`.
    #[payable]
    pub fn claim(&mut self, token_id: TokenId) -> Promise {
        assert_one_yocto();
        require!(self.by_vault.get(&token_id).is_some_and(|ids| !ids.is_empty()), "ERR_NO_STREAMS");
        require!(env::prepaid_gas() >= GAS_FOR_CLAIM, "ERR_GAS");
        let caller = env::predecessor_account_id();
        self.read_vault(&token_id).then(
            Self::ext(env::current_account_id())
                .with_static_gas(GAS_FOR_ON_CLAIM)
                .on_vault_for_claim(token_id, caller),
        )
    }

    /// The funder of a stoppable stream stops it: what has accrued stays the vault's, the rest
    /// comes back now (E3). Attach 1 yoctoNEAR.
    /// Fails: `ERR_NO_STREAM`, `ERR_NOT_FUNDER`, `ERR_NOT_STOPPABLE`, `ERR_STOPPED`, `ERR_ENDED`.
    #[payable]
    pub fn stop(&mut self, stream_id: U64) {
        assert_one_yocto();
        let mut s = self.streams.get(&stream_id.0).unwrap_or_else(|| env::panic_str("ERR_NO_STREAM"));
        require!(s.funder == env::predecessor_account_id(), "ERR_NOT_FUNDER");
        require!(s.stoppable, "ERR_NOT_STOPPABLE");
        require!(s.stopped_at_ns.is_none(), "ERR_STOPPED");
        let now = env::block_timestamp();
        require!(now < s.end_ns, "ERR_ENDED");
        s.stopped_at_ns = Some(now.max(s.start_ns));
        let accrued = s.accrued(now);
        let mut back = s.total - accrued;
        emit(
            "stopped",
            json!({ "stream_id": U64(s.id), "token_id": s.token_id, "by": s.funder, "accrued": U128(accrued), "returned": U128(back) }),
        );
        if s.claimed == accrued {
            back += STREAM_STORAGE.as_yoctonear();
            self.close(&s);
        } else {
            self.streams.insert(&s.id, &s);
        }
        if back > 0 {
            self.pay(s.funder, NearToken::from_yoctonear(back)).detach();
        }
    }

    /// Sends a payout that bounced earlier to the caller. Attach 1 yoctoNEAR.
    #[payable]
    pub fn claim_held(&mut self) -> Promise {
        assert_one_yocto();
        let account = env::predecessor_account_id();
        let amount = self.held.remove(&account).unwrap_or_else(|| env::panic_str("ERR_NOTHING_HELD"));
        self.pay(account, amount)
    }

    /// Never panics: starts the stream if the vault exists and has a free slot, else refunds.
    #[private]
    pub fn on_vault_for_funding(
        &mut self,
        token_id: TokenId,
        funder: AccountId,
        attached: U128,
        term_secs: U64,
        stoppable: bool,
        memo: Option<String>,
    ) {
        let ids = self.by_vault.get(&token_id).unwrap_or_default();
        let refused = match self.vault_result() {
            Err(()) => Some("the vault couldn't be read"),
            Ok(None) => Some("no such vault"),
            Ok(Some(_)) if ids.len() >= MAX_STREAMS_PER_VAULT => Some("the vault has 32 streams"),
            Ok(Some(_)) => None,
        };
        if let Some(reason) = refused {
            emit("funding_refused", json!({ "token_id": token_id, "by": funder, "reason": reason }));
            self.pay(funder, NearToken::from_yoctonear(attached.0)).detach();
            return;
        }
        let start = env::block_timestamp();
        let s = Stream {
            id: self.next_id,
            token_id: token_id.clone(),
            funder: funder.clone(),
            total: attached.0 - STREAM_STORAGE.as_yoctonear(),
            start_ns: start,
            end_ns: start.saturating_add(term_secs.0.saturating_mul(NS)),
            stoppable,
            stopped_at_ns: None,
            claimed: 0,
            memo,
        };
        self.next_id += 1;
        self.streams.insert(&s.id, &s);
        let mut ids = ids;
        ids.push(s.id);
        self.by_vault.insert(&token_id, &ids);
        emit(
            "funded",
            json!({ "stream_id": U64(s.id), "token_id": token_id, "by": funder, "total": U128(s.total), "start_ns": U64(s.start_ns), "end_ns": U64(s.end_ns), "stoppable": stoppable }),
        );
    }

    /// Never panics: pays the caller what the vault's streams have accrued, if Bearer says the
    /// caller holds the vault now. Streams that are finished and fully paid are closed, and their
    /// record's deposit goes back to the funder.
    #[private]
    pub fn on_vault_for_claim(&mut self, token_id: TokenId, caller: AccountId) {
        if !matches!(self.vault_result(), Ok(Some(v)) if v.owner_id == caller) {
            let reason = match self.vault_result() {
                Ok(Some(_)) => "not the vault's holder",
                Ok(None) => "no such vault",
                Err(()) => "the vault couldn't be read",
            };
            emit("claim_refused", json!({ "token_id": token_id, "by": caller, "reason": reason }));
            return;
        }
        let now = env::block_timestamp();
        let mut total: u128 = 0;
        let mut paid = vec![];
        let mut storage_back: Vec<(AccountId, u128)> = vec![];
        let mut kept = vec![];
        for id in self.by_vault.get(&token_id).unwrap_or_default() {
            let Some(mut s) = self.streams.get(&id) else { continue };
            let due = s.accrued(now) - s.claimed;
            if due > 0 {
                s.claimed += due;
                total += due;
                paid.push(json!({ "stream_id": U64(id), "amount": U128(due) }));
            }
            if s.finished(now) && s.claimed == s.accrued(now) {
                self.streams.remove(&id);
                emit("closed", json!({ "stream_id": U64(id), "token_id": token_id }));
                match storage_back.iter_mut().find(|(a, _)| *a == s.funder) {
                    Some((_, n)) => *n += STREAM_STORAGE.as_yoctonear(),
                    None => storage_back.push((s.funder.clone(), STREAM_STORAGE.as_yoctonear())),
                }
            } else {
                if due > 0 {
                    self.streams.insert(&id, &s);
                }
                kept.push(id);
            }
        }
        if kept.is_empty() {
            self.by_vault.remove(&token_id);
        } else {
            self.by_vault.insert(&token_id, &kept);
        }
        emit("claimed", json!({ "token_id": token_id, "by": caller, "amount": U128(total), "streams": paid }));
        if total > 0 {
            self.pay(caller, NearToken::from_yoctonear(total)).detach();
        }
        for (funder, amount) in storage_back {
            self.pay(funder, NearToken::from_yoctonear(amount)).detach();
        }
    }

    /// A payout that bounced (the account no longer exists) is kept for `claim_held`.
    #[private]
    pub fn on_payout(&mut self, account_id: AccountId, amount: NearToken) {
        if env::promise_result_checked(0, 64).is_ok() {
            return;
        }
        let total = self.held_of(account_id.clone()).saturating_add(amount);
        self.held.insert(&account_id, &total);
        emit("payout_failed", json!({ "account_id": account_id, "amount": amount }));
    }

    /* ---------- views ---------- */

    pub fn stream(&self, stream_id: U64) -> Option<StreamView> {
        self.streams.get(&stream_id.0).map(|s| view_of(&s, env::block_timestamp()))
    }

    /// Every open stream to the vault, with what has accrued and what its holder could claim now.
    pub fn streams_of(&self, token_id: TokenId) -> Vec<StreamView> {
        let now = env::block_timestamp();
        self.by_vault
            .get(&token_id)
            .unwrap_or_default()
            .iter()
            .filter_map(|id| self.streams.get(id))
            .map(|s| view_of(&s, now))
            .collect()
    }

    /// What the vault's holder would get by claiming now.
    pub fn claimable(&self, token_id: TokenId) -> U128 {
        U128(self.streams_of(token_id).iter().map(|s| s.claimable.0).sum())
    }

    pub fn held_of(&self, account_id: AccountId) -> NearToken {
        self.held.get(&account_id).unwrap_or(NearToken::from_yoctonear(0))
    }

    pub fn get_config(&self) -> EarnConfig {
        EarnConfig {
            nft_contract: self.nft_contract.clone(),
            min_stream: U128(MIN_STREAM.as_yoctonear()),
            stream_storage: U128(STREAM_STORAGE.as_yoctonear()),
            max_streams_per_vault: MAX_STREAMS_PER_VAULT as u32,
            min_term_secs: U64(MIN_TERM_SECS),
            max_term_secs: U64(MAX_TERM_SECS),
        }
    }
}

fn view_of(s: &Stream, now: u64) -> StreamView {
    let accrued = s.accrued(now);
    StreamView {
        id: U64(s.id),
        token_id: s.token_id.clone(),
        funder: s.funder.clone(),
        total: U128(s.total),
        start_ns: U64(s.start_ns),
        end_ns: U64(s.end_ns),
        stoppable: s.stoppable,
        stopped_at_ns: s.stopped_at_ns.map(U64),
        claimed: U128(s.claimed),
        accrued: U128(accrued),
        claimable: U128(accrued - s.claimed),
        memo: s.memo.clone(),
    }
}

impl Earn {
    fn read_vault(&self, token_id: &TokenId) -> Promise {
        Promise::new(self.nft_contract.clone()).function_call(
            "vault".to_string(),
            serde_json::to_vec(&json!({ "token_id": token_id })).unwrap_or_default(),
            NearToken::from_yoctonear(0),
            GAS_FOR_VAULT_VIEW,
        )
    }

    /// Bearer's answer: `Err` if it couldn't be read, `Ok(None)` if there's no such vault.
    fn vault_result(&self) -> Result<Option<VaultSummary>, ()> {
        let bytes = env::promise_result_checked(0, MAX_VIEW).map_err(|_| ())?;
        serde_json::from_slice::<Option<VaultSummary>>(&bytes).map_err(|_| ())
    }

    fn close(&mut self, s: &Stream) {
        self.streams.remove(&s.id);
        let ids: Vec<u64> = self.by_vault.get(&s.token_id).unwrap_or_default().into_iter().filter(|i| *i != s.id).collect();
        if ids.is_empty() {
            self.by_vault.remove(&s.token_id);
        } else {
            self.by_vault.insert(&s.token_id, &ids);
        }
        emit("closed", json!({ "stream_id": U64(s.id), "token_id": s.token_id }));
    }

    fn pay(&self, account_id: AccountId, amount: NearToken) -> Promise {
        Promise::new(account_id.clone()).transfer(amount).then(
            Self::ext(env::current_account_id())
                .with_static_gas(GAS_FOR_ON_PAYOUT)
                .on_payout(account_id, amount),
        )
    }
}

#[cfg(test)]
mod tests;
