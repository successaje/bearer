use super::*;
use near_sdk::mock::MockAction;
use near_sdk::test_utils::{get_created_receipts, get_logs, testing_env_with_promise_results, VMContextBuilder};
use near_sdk::{testing_env, PromiseResult};

const EARN: &str = "earn.test";
const MILLI: u128 = 1_000_000_000_000_000_000_000;
const SEC: u64 = NS;
const T0: u64 = 1_000 * SEC;

fn acc(s: &str) -> AccountId {
    s.parse().unwrap()
}

fn ctx(predecessor: &str, deposit: u128, now: u64) -> VMContextBuilder {
    let mut c = VMContextBuilder::new();
    c.current_account_id(acc(EARN))
        .predecessor_account_id(acc(predecessor))
        .signer_account_id(acc(predecessor))
        .attached_deposit(NearToken::from_yoctonear(deposit))
        .prepaid_gas(Gas::from_tgas(300))
        .block_timestamp(now)
        .account_balance(NearToken::from_near(100));
    c
}

fn contract() -> Earn {
    testing_env!(ctx("deployer.test", 0, T0).build());
    Earn::new(acc("bearer.test"))
}

fn vault_json(owner: &str) -> Vec<u8> {
    serde_json::to_vec(&json!({ "token_id": "7", "owner_id": owner, "state": { "kind": "sealed" }, "custody": [] })).unwrap()
}

fn logged(event: &str) -> bool {
    get_logs().iter().any(|l| l.contains(&format!("\"event\":\"{event}\"")))
}

/// Transfers this call created, as (receiver, yoctoNEAR).
fn transfers() -> Vec<(String, u128)> {
    get_created_receipts()
        .into_iter()
        .flat_map(|r| {
            let to = r.receiver_id.to_string();
            r.actions.into_iter().filter_map(move |a| match a {
                MockAction::Transfer { deposit, .. } => Some((to.clone(), deposit.as_yoctonear())),
                _ => None,
            })
        })
        .collect()
}

/// `funder` streams `amount` (plus the record's deposit) to vault 7 over `secs`, starting at T0,
/// and Bearer answers `vault` for the existence check.
fn funded_with(c: &mut Earn, funder: &str, amount: u128, secs: u64, stoppable: bool, vault: PromiseResult) {
    let attached = amount + STREAM_STORAGE.as_yoctonear();
    testing_env!(ctx(funder, attached, T0).build());
    let _ = c.fund("7".into(), U64(secs), stoppable, Some("Coupon".into()));
    testing_env_with_promise_results(ctx(EARN, 0, T0).build(), vault);
    c.on_vault_for_funding("7".into(), acc(funder), U128(attached), U64(secs), stoppable, Some("Coupon".into()));
}

/// alice holds vault 7; carol streams 1 NEAR to it over 100 seconds.
fn funded(stoppable: bool) -> Earn {
    let mut c = contract();
    funded_with(&mut c, "carol.test", 1_000 * MILLI, 100, stoppable, PromiseResult::Successful(vault_json("alice.test")));
    c
}

/// `who` claims vault 7's earnings at `now`, and Bearer says `holder` holds it.
fn claim_at(c: &mut Earn, who: &str, holder: &str, now: u64) {
    testing_env!(ctx(who, 1, now).build());
    let _ = c.claim("7".into());
    testing_env_with_promise_results(ctx(EARN, 0, now).build(), PromiseResult::Successful(vault_json(holder)));
    c.on_vault_for_claim("7".into(), acc(who));
}

/* ---------- accrual ---------- */

#[test]
fn accrual_is_linear_and_exact() {
    assert_eq!(accrued_at(1_000, 100, 200, 50), 0, "before the start");
    assert_eq!(accrued_at(1_000, 100, 200, 100), 0, "at the start");
    assert_eq!(accrued_at(1_000, 100, 200, 150), 500);
    assert_eq!(accrued_at(1_000, 100, 200, 133), 330);
    assert_eq!(accrued_at(1_000, 100, 200, 200), 1_000, "at the end, everything");
    assert_eq!(accrued_at(1_000, 100, 200, 999), 1_000, "and never more");
}

#[test]
fn accrual_never_overflows_or_overpays() {
    // A million NEAR over ten years, in nanoseconds: total·elapsed would overflow u128.
    let total = 1_000_000u128 * 1_000 * MILLI;
    let (start, end) = (0u64, MAX_TERM_SECS * NS);
    let mut last = 0;
    for step in 1..=1_000u64 {
        let t = end / 1_000 * step - 7;
        let a = accrued_at(total, start, end, t);
        assert!(a >= last && a <= total, "monotone and bounded");
        // Exact floor: compare with the same sum done in u128 halves where it fits.
        let expect = (total / u128::from(end)) * u128::from(t) + (total % u128::from(end)) * u128::from(t) / u128::from(end);
        assert_eq!(a, expect);
        last = a;
    }
    assert_eq!(accrued_at(total, start, end, end), total);
}

#[test]
fn memos_are_short_and_plain() {
    assert!(valid_memo("Coupon 3 of 12, Zara's bond"));
    assert!(valid_memo(&"é".repeat(80)));
    assert!(!valid_memo(&"a".repeat(81)));
    assert!(!valid_memo("line\nbreak"));
    assert!(!valid_memo("pay \u{202e}evil"));
}

/* ---------- funding ---------- */

#[test]
fn funding_starts_a_stream_once_the_vault_is_confirmed() {
    let c = funded(true);
    assert!(logged("funded"));
    let s = c.streams_of("7".into());
    assert_eq!(s.len(), 1);
    assert_eq!(s[0].total.0, 1_000 * MILLI, "the record's deposit isn't part of the stream");
    assert_eq!((s[0].start_ns.0, s[0].end_ns.0), (T0, T0 + 100 * SEC));
    assert_eq!(s[0].funder, acc("carol.test"));
    assert_eq!(s[0].memo.as_deref(), Some("Coupon"));
}

#[test]
fn funding_a_vault_that_isnt_there_is_refunded() {
    let mut c = contract();
    funded_with(&mut c, "carol.test", 1_000 * MILLI, 100, false, PromiseResult::Successful(b"null".to_vec()));
    assert!(logged("funding_refused"));
    assert!(c.streams_of("7".into()).is_empty());
    assert_eq!(transfers(), vec![("carol.test".into(), 1_000 * MILLI + STREAM_STORAGE.as_yoctonear())]);
}

#[test]
fn funding_when_bearer_cant_be_read_is_refunded() {
    let mut c = contract();
    funded_with(&mut c, "carol.test", 1_000 * MILLI, 100, false, PromiseResult::Failed);
    assert!(logged("funding_refused"));
    assert!(c.streams_of("7".into()).is_empty());
}

#[test]
fn a_vault_takes_at_most_32_streams() {
    let mut c = contract();
    for _ in 0..MAX_STREAMS_PER_VAULT {
        funded_with(&mut c, "carol.test", 100 * MILLI, 100, false, PromiseResult::Successful(vault_json("alice.test")));
    }
    funded_with(&mut c, "dave.test", 100 * MILLI, 100, false, PromiseResult::Successful(vault_json("alice.test")));
    assert!(logged("funding_refused"));
    assert_eq!(c.streams_of("7".into()).len(), MAX_STREAMS_PER_VAULT);
    assert_eq!(transfers(), vec![("dave.test".into(), 100 * MILLI + STREAM_STORAGE.as_yoctonear())]);
}

#[test]
#[should_panic(expected = "ERR_DEPOSIT")]
fn a_stream_below_the_minimum_is_refused() {
    let mut c = contract();
    testing_env!(ctx("carol.test", MIN_STREAM.as_yoctonear(), T0).build());
    let _ = c.fund("7".into(), U64(100), false, None);
}

#[test]
#[should_panic(expected = "ERR_TERM")]
fn a_term_under_a_minute_is_refused() {
    let mut c = contract();
    testing_env!(ctx("carol.test", 200 * MILLI, T0).build());
    let _ = c.fund("7".into(), U64(59), false, None);
}

#[test]
#[should_panic(expected = "ERR_TERM")]
fn a_term_over_ten_years_is_refused() {
    let mut c = contract();
    testing_env!(ctx("carol.test", 200 * MILLI, T0).build());
    let _ = c.fund("7".into(), U64(MAX_TERM_SECS + 1), false, None);
}

#[test]
#[should_panic(expected = "ERR_MEMO")]
fn a_memo_with_a_bidi_override_is_refused() {
    let mut c = contract();
    testing_env!(ctx("carol.test", 200 * MILLI, T0).build());
    let _ = c.fund("7".into(), U64(100), false, Some("\u{202e}gnol".into()));
}

/* ---------- claiming ---------- */

#[test]
fn the_holder_claims_what_has_accrued_sealed_or_not() {
    let mut c = funded(false);
    claim_at(&mut c, "alice.test", "alice.test", T0 + 25 * SEC);
    assert!(logged("claimed"));
    assert_eq!(transfers(), vec![("alice.test".into(), 250 * MILLI)]);
    let s = &c.streams_of("7".into())[0];
    assert_eq!(s.claimed.0, 250 * MILLI);
    assert_eq!(s.claimable.0, 0);
}

#[test]
fn someone_who_doesnt_hold_the_vault_gets_nothing() {
    let mut c = funded(false);
    claim_at(&mut c, "eve.test", "alice.test", T0 + 50 * SEC);
    assert!(logged("claim_refused"));
    assert!(transfers().is_empty());
    assert_eq!(c.streams_of("7".into())[0].claimed.0, 0);
}

#[test]
fn a_former_holder_cant_claim_after_handing_the_vault_on() {
    let mut c = funded(false);
    claim_at(&mut c, "alice.test", "alice.test", T0 + 20 * SEC);
    // alice hands the vault to bob; now Bearer names bob.
    claim_at(&mut c, "alice.test", "bob.test", T0 + 60 * SEC);
    assert!(logged("claim_refused"));
    assert!(transfers().is_empty());
    claim_at(&mut c, "bob.test", "bob.test", T0 + 60 * SEC);
    assert_eq!(transfers(), vec![("bob.test".into(), 400 * MILLI)], "unclaimed earnings went with the vault");
}

#[test]
fn claims_add_up_to_the_stream_and_close_it_with_the_deposit_back() {
    let mut c = funded(false);
    let mut paid = 0;
    for t in [13, 41, 77, 100] {
        claim_at(&mut c, "alice.test", "alice.test", T0 + t * SEC);
        paid += transfers().iter().filter(|(to, _)| to == "alice.test").map(|(_, n)| n).sum::<u128>();
    }
    assert_eq!(paid, 1_000 * MILLI, "exactly the stream, no more, no less");
    assert!(logged("closed"));
    assert!(c.streams_of("7".into()).is_empty());
    assert!(transfers().contains(&("carol.test".into(), STREAM_STORAGE.as_yoctonear())), "the record's deposit goes back to the funder");
}

#[test]
fn a_claim_pays_every_stream_on_the_vault_in_one_transfer() {
    let mut c = funded(false);
    funded_with(&mut c, "dave.test", 2_000 * MILLI, 200, true, PromiseResult::Successful(vault_json("alice.test")));
    claim_at(&mut c, "alice.test", "alice.test", T0 + 50 * SEC);
    assert_eq!(transfers(), vec![("alice.test".into(), 500 * MILLI + 500 * MILLI)]);
}

#[test]
#[should_panic(expected = "ERR_NO_STREAMS")]
fn claiming_a_vault_with_no_streams_is_refused_at_once() {
    let mut c = contract();
    testing_env!(ctx("alice.test", 1, T0).build());
    let _ = c.claim("7".into());
}

#[test]
#[should_panic(expected = "Requires attached deposit of exactly 1 yoctoNEAR")]
fn a_claim_needs_a_full_access_key() {
    let mut c = funded(false);
    testing_env!(ctx("alice.test", 0, T0 + SEC).build());
    let _ = c.claim("7".into());
}

/* ---------- stopping ---------- */

#[test]
fn stopping_keeps_what_accrued_for_the_vault_and_returns_the_rest() {
    let mut c = funded(true);
    testing_env!(ctx("carol.test", 1, T0 + 30 * SEC).build());
    c.stop(U64(1));
    assert!(logged("stopped"));
    assert_eq!(transfers(), vec![("carol.test".into(), 700 * MILLI)]);
    // Nothing more accrues after the stop.
    let s = &c.streams_of("7".into())[0];
    assert_eq!(s.stopped_at_ns, Some(U64(T0 + 30 * SEC)));
    claim_at(&mut c, "alice.test", "alice.test", T0 + 90 * SEC);
    let t = transfers();
    assert!(t.contains(&("alice.test".into(), 300 * MILLI)), "the holder still gets what accrued before the stop: {t:?}");
    assert!(t.contains(&("carol.test".into(), STREAM_STORAGE.as_yoctonear())));
    assert!(c.streams_of("7".into()).is_empty());
}

#[test]
fn stopping_a_fully_claimed_stream_closes_it_at_once() {
    let mut c = funded(true);
    claim_at(&mut c, "alice.test", "alice.test", T0 + 40 * SEC);
    testing_env!(ctx("carol.test", 1, T0 + 40 * SEC).build());
    c.stop(U64(1));
    assert_eq!(transfers(), vec![("carol.test".into(), 600 * MILLI + STREAM_STORAGE.as_yoctonear())]);
    assert!(logged("closed"));
    assert!(c.streams_of("7".into()).is_empty());
}

#[test]
#[should_panic(expected = "ERR_NOT_STOPPABLE")]
fn an_unstoppable_stream_cant_be_stopped() {
    let mut c = funded(false);
    testing_env!(ctx("carol.test", 1, T0 + 10 * SEC).build());
    c.stop(U64(1));
}

#[test]
#[should_panic(expected = "ERR_NOT_FUNDER")]
fn only_the_funder_can_stop() {
    let mut c = funded(true);
    testing_env!(ctx("alice.test", 1, T0 + 10 * SEC).build());
    c.stop(U64(1));
}

#[test]
#[should_panic(expected = "ERR_STOPPED")]
fn a_stream_stops_once() {
    let mut c = funded(true);
    claim_at(&mut c, "alice.test", "alice.test", T0 + 5 * SEC);
    testing_env!(ctx("carol.test", 1, T0 + 10 * SEC).build());
    c.stop(U64(1));
    testing_env!(ctx("carol.test", 1, T0 + 20 * SEC).build());
    c.stop(U64(1));
}

#[test]
#[should_panic(expected = "ERR_ENDED")]
fn a_finished_stream_cant_be_stopped() {
    let mut c = funded(true);
    testing_env!(ctx("carol.test", 1, T0 + 100 * SEC).build());
    c.stop(U64(1));
}

/* ---------- payouts ---------- */

#[test]
fn a_payout_that_bounces_is_held_for_its_owner() {
    let mut c = contract();
    testing_env_with_promise_results(ctx(EARN, 0, T0).build(), PromiseResult::Failed);
    c.on_payout(acc("gone.test"), NearToken::from_yoctonear(5));
    assert!(logged("payout_failed"));
    assert_eq!(c.held_of(acc("gone.test")).as_yoctonear(), 5);
    testing_env!(ctx("gone.test", 1, T0).build());
    let _ = c.claim_held();
    assert_eq!(c.held_of(acc("gone.test")).as_yoctonear(), 0);
    assert_eq!(transfers(), vec![("gone.test".into(), 5)]);
}

#[test]
fn the_config_is_fixed_at_new() {
    let c = contract();
    let cfg = c.get_config();
    assert_eq!(cfg.nft_contract, acc("bearer.test"));
    assert_eq!(cfg.max_streams_per_vault, 32);
    assert_eq!(cfg.min_stream.0, 100 * MILLI);
}
