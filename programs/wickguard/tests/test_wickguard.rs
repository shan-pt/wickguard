//! End-to-end tests of the WickGuard program in LiteSVM (an in-process Solana VM: no validator).
//!
//! Prices are fake Pyth `PriceUpdateV2` accounts written straight into the VM, owned by the real
//! Pyth Receiver program id, so the program's checks run exactly as on devnet.

use anchor_lang::{
    prelude::{Clock, Pubkey},
    solana_program::{
        instruction::Instruction, program_pack::Pack, system_instruction, system_program,
    },
    AccountDeserialize, AccountSerialize, InstructionData, ToAccountMetas,
};
use anchor_spl::token::spl_token;
use litesvm::LiteSVM;
use solana_account::Account;
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;
use wickguard::{
    constants::*,
    error::WickGuardError,
    pricing,
    pyth::PRICE_UPDATE_V2_DISCRIMINATOR,
    state::{Config, Cover, CoverStatus, RiskParams},
};

/// A fixed "now" for the tests (6 Dec 2025, 17:06:40 UTC).
const T0: i64 = 1_765_040_800;
const USDC: u64 = 1_000_000;
const EXPO: i32 = -8;
const DAY: u32 = 86_400;

fn usd(x: f64) -> i64 {
    (x * 1e8).round() as i64
}

fn default_params() -> RiskParams {
    RiskParams {
        sigma_bps: 8_000,
        margin_bps: 2_000,
        fee_bps: 25,
        min_premium_bps: 50,
        max_probability_bps: 7_000,
        min_distance_bps: 100,
        lag_buffer_bps: 50,
        max_price_age_secs: 180,
        max_conf_bps: 100,
        min_duration_secs: 600,
        max_duration_secs: 7 * DAY,
        max_payout: 1_000 * USDC,
        max_utilization_bps: 8_000,
        paused: false,
    }
}

/// Bytes of a Pyth `PriceUpdateV2` account (same layout as on chain, 134 bytes).
fn price_data(price: i64, conf: u64, publish_time: i64, full: bool, feed: [u8; 32]) -> Vec<u8> {
    let mut d = Vec::with_capacity(134);
    d.extend_from_slice(&PRICE_UPDATE_V2_DISCRIMINATOR);
    d.extend_from_slice(&[3u8; 32]); // write authority
    if full {
        d.push(1);
    } else {
        d.extend_from_slice(&[0, 3]); // Partial { num_signatures: 3 }
    }
    d.extend_from_slice(&feed);
    d.extend_from_slice(&price.to_le_bytes());
    d.extend_from_slice(&conf.to_le_bytes());
    d.extend_from_slice(&EXPO.to_le_bytes());
    d.extend_from_slice(&publish_time.to_le_bytes());
    d.extend_from_slice(&(publish_time - 1).to_le_bytes());
    d.extend_from_slice(&price.to_le_bytes());
    d.extend_from_slice(&conf.to_le_bytes());
    d.extend_from_slice(&1u64.to_le_bytes());
    d.resize(134, 0);
    d
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &wickguard::id()).0
}

fn code(e: WickGuardError) -> String {
    format!("Custom({})", 6000 + e as u32)
}

#[track_caller]
fn assert_err(res: Result<(), String>, e: WickGuardError) {
    let msg = res.expect_err("the transaction should have failed");
    assert!(msg.contains(&code(e)), "expected {} ({}), got:\n{msg}", code(e), e);
}

struct User {
    kp: Keypair,
    usdc: Pubkey,
    shares: Pubkey,
}

struct Env {
    svm: LiteSVM,
    payer: Keypair,
    config: Pubkey,
    usdc_mint: Pubkey,
    share_mint: Pubkey,
    vault: Pubkey,
    price: Pubkey,
}

impl Env {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        let bytes = include_bytes!(concat!(
            env!("CARGO_TARGET_TMPDIR"),
            "/../deploy/wickguard.so"
        ));
        svm.add_program(wickguard::id(), bytes).unwrap();
        let payer = Keypair::new();
        svm.airdrop(&payer.pubkey(), 1_000_000_000_000).unwrap();
        let mut env = Env {
            svm,
            payer,
            config: pda(&[CONFIG_SEED]),
            usdc_mint: pda(&[TEST_USDC_SEED]),
            share_mint: pda(&[SHARE_MINT_SEED]),
            vault: pda(&[VAULT_SEED]),
            price: SOL_USD_PRICE_ACCOUNT,
        };
        env.set_time(T0);
        env.set_price(usd(62.0), T0 - 5);
        let ix = env.init_ix(default_params());
        env.send(&[ix], &[]).unwrap();
        env
    }

    /// A vault with `liquidity` deposited by an underwriter, and a trader holding `trader_cash`.
    fn with_liquidity(liquidity: u64, trader_cash: u64) -> (Env, User, User) {
        let mut env = Env::new();
        let lp = env.user();
        env.fund(&lp, liquidity);
        let ix = env.deposit_ix(&lp, liquidity);
        env.send(&[ix], &[&lp.kp]).unwrap();
        let trader = env.user();
        env.fund(&trader, trader_cash);
        (env, lp, trader)
    }

    fn set_time(&mut self, ts: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = ts;
        self.svm.set_sysvar(&clock);
    }

    fn put_account(&mut self, address: Pubkey, owner: Pubkey, data: Vec<u8>) {
        let lamports = self.svm.minimum_balance_for_rent_exemption(data.len());
        self.svm
            .set_account(
                address,
                Account {
                    lamports,
                    data,
                    owner,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
    }

    fn set_price(&mut self, price: i64, publish_time: i64) {
        let data = price_data(price, 1_000_000, publish_time, true, SOL_USD_FEED_ID);
        self.put_account(self.price, PYTH_RECEIVER_CORE, data);
    }

    fn send(&mut self, ixs: &[Instruction], extra: &[&Keypair]) -> Result<(), String> {
        let mut signers: Vec<&Keypair> = vec![&self.payer];
        signers.extend_from_slice(extra);
        self.svm.expire_blockhash();
        let msg = Message::new_with_blockhash(ixs, Some(&self.payer.pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers.as_slice()).unwrap();
        self.svm
            .send_transaction(tx)
            .map(|_| ())
            .map_err(|e| format!("{:?}\n{}", e.err, e.meta.logs.join("\n")))
    }

    fn token_account(&mut self, mint: Pubkey, owner: Pubkey) -> Pubkey {
        let account = Keypair::new();
        let len = spl_token::state::Account::LEN;
        let rent = self.svm.minimum_balance_for_rent_exemption(len);
        let ixs = [
            system_instruction::create_account(
                &self.payer.pubkey(),
                &account.pubkey(),
                rent,
                len as u64,
                &spl_token::ID,
            ),
            spl_token::instruction::initialize_account3(&spl_token::ID, &account.pubkey(), &mint, &owner)
                .unwrap(),
        ];
        self.send(&ixs, &[&account]).unwrap();
        account.pubkey()
    }

    fn user(&mut self) -> User {
        let kp = Keypair::new();
        self.svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
        let usdc = self.token_account(self.usdc_mint, kp.pubkey());
        let shares = self.token_account(self.share_mint, kp.pubkey());
        User { kp, usdc, shares }
    }

    fn fund(&mut self, user: &User, mut amount: u64) {
        while amount > 0 {
            let chunk = amount.min(FAUCET_MAX_PER_CALL);
            let ix = self.faucet_ix(&user.kp, user.usdc, chunk);
            self.send(&[ix], &[&user.kp]).unwrap();
            amount -= chunk;
        }
    }

    fn balance(&self, token_account: Pubkey) -> u64 {
        let account = self.svm.get_account(&token_account).unwrap();
        spl_token::state::Account::unpack(&account.data).unwrap().amount
    }

    fn config(&self) -> Config {
        let account = self.svm.get_account(&self.config).unwrap();
        Config::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    fn cover(&self, address: Pubkey) -> Cover {
        let account = self.svm.get_account(&address).unwrap();
        Cover::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    /// Tests cannot sign as the real admin (the devnet deployer), so hand the role to a test key.
    fn set_admin_for_test(&mut self, admin: Pubkey) {
        let mut config = self.config();
        config.admin = admin;
        let mut data = Vec::new();
        config.try_serialize(&mut data).unwrap();
        let mut account = self.svm.get_account(&self.config).unwrap();
        account.data[..data.len()].copy_from_slice(&data);
        self.svm.set_account(self.config, account).unwrap();
    }

    // ---- instruction builders ----

    fn init_ix(&self, params: RiskParams) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::InitConfig { params }.data(),
            wickguard::accounts::InitConfig {
                payer: self.payer.pubkey(),
                config: self.config,
                usdc_mint: self.usdc_mint,
                share_mint: self.share_mint,
                vault: self.vault,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn update_ix(&self, admin: Pubkey, params: RiskParams) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::UpdateConfig { params }.data(),
            wickguard::accounts::UpdateConfig {
                admin,
                config: self.config,
            }
            .to_account_metas(None),
        )
    }

    fn faucet_ix(&self, user: &Keypair, user_usdc: Pubkey, amount: u64) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::Faucet { amount }.data(),
            wickguard::accounts::Faucet {
                user: user.pubkey(),
                config: self.config,
                usdc_mint: self.usdc_mint,
                user_usdc,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        )
    }

    fn deposit_ix(&self, user: &User, amount: u64) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::Deposit { amount }.data(),
            wickguard::accounts::Deposit {
                user: user.kp.pubkey(),
                config: self.config,
                usdc_mint: self.usdc_mint,
                share_mint: self.share_mint,
                vault: self.vault,
                user_usdc: user.usdc,
                user_shares: user.shares,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        )
    }

    fn withdraw_ix(&self, user: &User, shares: u64) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::Withdraw { shares }.data(),
            wickguard::accounts::Withdraw {
                user: user.kp.pubkey(),
                config: self.config,
                usdc_mint: self.usdc_mint,
                share_mint: self.share_mint,
                vault: self.vault,
                user_usdc: user.usdc,
                user_shares: user.shares,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        )
    }

    fn cover_address(owner: &Pubkey, nonce: u64) -> Pubkey {
        pda(&[COVER_SEED, owner.as_ref(), &nonce.to_le_bytes()])
    }

    fn buy_ix(&self, user: &User, nonce: u64, line: i64, payout: u64, duration: u32, max_premium: u64) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::BuyCover {
                nonce,
                line_price: line,
                payout,
                duration_secs: duration,
                max_premium,
            }
            .data(),
            wickguard::accounts::BuyCover {
                buyer: user.kp.pubkey(),
                config: self.config,
                price_update: self.price,
                cover: Env::cover_address(&user.kp.pubkey(), nonce),
                usdc_mint: self.usdc_mint,
                vault: self.vault,
                buyer_usdc: user.usdc,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn try_buy(&mut self, user: &User, nonce: u64, line: i64, payout: u64, duration: u32, max_premium: u64) -> Result<(), String> {
        let ix = self.buy_ix(user, nonce, line, payout, duration, max_premium);
        self.send(&[ix], &[&user.kp])
    }

    fn buy(&mut self, user: &User, nonce: u64, line: i64, payout: u64, duration: u32) -> Pubkey {
        self.try_buy(user, nonce, line, payout, duration, u64::MAX).unwrap();
        Env::cover_address(&user.kp.pubkey(), nonce)
    }

    fn trigger_ix(&self, cover: Pubkey, owner_usdc: Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::Trigger {}.data(),
            wickguard::accounts::Trigger {
                config: self.config,
                cover,
                price_update: self.price,
                usdc_mint: self.usdc_mint,
                vault: self.vault,
                owner_usdc,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        )
    }

    fn try_trigger(&mut self, cover: Pubkey, owner_usdc: Pubkey) -> Result<(), String> {
        let ix = self.trigger_ix(cover, owner_usdc);
        self.send(&[ix], &[])
    }

    fn try_expire(&mut self, cover: Pubkey) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            wickguard::id(),
            &wickguard::instruction::Expire {}.data(),
            wickguard::accounts::Expire {
                config: self.config,
                cover,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[])
    }
}

// ------------------------------------------------------------------------------------------------

#[test]
fn feed_id_constant_is_pyth_sol_usd() {
    let hex: String = SOL_USD_FEED_ID.iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d");
}

#[test]
fn init_sets_the_fixed_admin_feed_and_accounts_once() {
    let mut env = Env::new();
    let c = env.config();
    assert_eq!(c.admin, ADMIN);
    assert_eq!(c.feed_id, SOL_USD_FEED_ID);
    assert_eq!(c.usdc_mint, env.usdc_mint);
    assert_eq!(c.share_mint, env.share_mint);
    assert_eq!(c.vault, env.vault);
    assert_eq!(c.params, default_params());
    let ix = env.init_ix(default_params());
    assert!(env.send(&[ix], &[]).is_err(), "a second init must fail");
}

#[test]
fn faucet_gives_test_usdc_up_to_the_limit() {
    let mut env = Env::new();
    let u = env.user();
    env.fund(&u, 1_000 * USDC);
    assert_eq!(env.balance(u.usdc), 1_000 * USDC);
    let ix = env.faucet_ix(&u.kp, u.usdc, FAUCET_MAX_PER_CALL + 1);
    assert_err(env.send(&[ix], &[&u.kp]), WickGuardError::FaucetLimit);
}

#[test]
fn deposit_and_withdraw_round_trip() {
    let (mut env, lp, _trader) = Env::with_liquidity(5_000 * USDC, 0);
    assert_eq!(env.balance(env.vault), 5_000 * USDC);
    let shares = env.balance(lp.shares);
    assert_eq!(shares, 5_000 * USDC, "first deposit is 1:1");
    let ix = env.withdraw_ix(&lp, shares / 2);
    env.send(&[ix], &[&lp.kp]).unwrap();
    assert_eq!(env.balance(lp.usdc), 2_500 * USDC);
    assert_eq!(env.balance(lp.shares), shares / 2);
}

#[test]
fn buy_cover_charges_the_modelled_premium_and_locks_the_payout() {
    let (mut env, _lp, trader) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let (line, payout) = (usd(58.0), 100 * USDC);
    let expected = pricing::quote(&default_params(), usd(62.0), line, payout, i64::from(DAY)).unwrap();
    let cover = env.buy(&trader, 1, line, payout, DAY);

    let c = env.cover(cover);
    println!(
        "cover: line $58 vs price $62 for 24 h -> chance {} bps, premium {} (expected {})",
        c.probability_bps, c.premium, expected.premium
    );
    assert!((c.premium as i128 - expected.premium as i128).abs() <= 1);
    assert_eq!(c.probability_bps, expected.probability_bps);
    assert_eq!(c.owner, trader.kp.pubkey());
    assert_eq!(c.status, CoverStatus::Active);
    assert_eq!(c.spot_price, usd(62.0));
    assert_eq!(c.exponent, EXPO);
    assert_eq!((c.start_ts, c.end_ts), (T0, T0 + i64::from(DAY)));
    assert_eq!(env.balance(trader.usdc), 1_000 * USDC - c.premium);
    assert_eq!(env.balance(env.vault), 10_000 * USDC + c.premium);
    let cfg = env.config();
    assert_eq!(cfg.total_locked, payout);
    assert_eq!(cfg.total_premiums, c.premium);
    assert_eq!(cfg.covers_sold, 1);
}

#[test]
fn buy_cover_refuses_bad_prices() {
    let (mut env, _lp, t) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let (line, payout) = (usd(58.0), 100 * USDC);

    env.set_price(usd(62.0), T0 - 181);
    assert_err(env.try_buy(&t, 1, line, payout, DAY, u64::MAX), WickGuardError::StalePrice);

    let partial = price_data(usd(62.0), 1_000_000, T0 - 5, false, SOL_USD_FEED_ID);
    env.put_account(env.price, PYTH_RECEIVER_CORE, partial);
    assert_err(env.try_buy(&t, 1, line, payout, DAY, u64::MAX), WickGuardError::OracleNotFullyVerified);

    let other_feed = price_data(usd(62.0), 1_000_000, T0 - 5, true, [1u8; 32]);
    env.put_account(env.price, PYTH_RECEIVER_CORE, other_feed);
    assert_err(env.try_buy(&t, 1, line, payout, DAY, u64::MAX), WickGuardError::WrongPriceFeed);

    // A perfect-looking price account that is NOT owned by the Pyth Receiver: a forgery.
    let forged = price_data(usd(62.0), 1_000_000, T0 - 5, true, SOL_USD_FEED_ID);
    env.put_account(env.price, Pubkey::new_unique(), forged);
    assert_err(env.try_buy(&t, 1, line, payout, DAY, u64::MAX), WickGuardError::InvalidOracleAccount);

    let wide = price_data(usd(62.0), 70_000_000, T0 - 5, true, SOL_USD_FEED_ID); // ±$0.70 = 1.1%
    env.put_account(env.price, PYTH_RECEIVER_CORE, wide);
    assert_err(env.try_buy(&t, 1, line, payout, DAY, u64::MAX), WickGuardError::PriceTooUncertain);

    // The same account owned by the other Pyth Receiver generation is accepted.
    let compat = price_data(usd(62.0), 1_000_000, T0 - 5, true, SOL_USD_FEED_ID);
    env.put_account(env.price, PYTH_RECEIVER_COMPAT, compat);
    assert!(env.try_buy(&t, 1, line, payout, DAY, u64::MAX).is_ok());
}

#[test]
fn buy_cover_refuses_bad_requests() {
    let (mut env, _lp, t) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let (line, payout) = (usd(58.0), 100 * USDC);

    // Only 0.5% below the $62 price (minimum distance is 1%).
    assert_err(env.try_buy(&t, 1, usd(61.69), payout, DAY, u64::MAX), WickGuardError::LineTooClose);
    assert_err(env.try_buy(&t, 1, usd(62.5), payout, DAY, u64::MAX), WickGuardError::LineTooClose);
    assert_err(env.try_buy(&t, 1, line, 1_001 * USDC, DAY, u64::MAX), WickGuardError::PayoutTooLarge);
    assert_err(env.try_buy(&t, 1, line, 0, DAY, u64::MAX), WickGuardError::ZeroAmount);
    assert_err(env.try_buy(&t, 1, line, payout, 60, u64::MAX), WickGuardError::InvalidDuration);
    assert_err(env.try_buy(&t, 1, line, payout, 8 * DAY, u64::MAX), WickGuardError::InvalidDuration);
    assert_err(env.try_buy(&t, 1, line, payout, DAY, 1), WickGuardError::PremiumAboveMax);
    // 1.5% below for 7 days: about 89% likely, above the 70% limit.
    assert_err(env.try_buy(&t, 1, usd(61.07), payout, 7 * DAY, u64::MAX), WickGuardError::CoverTooLikely);
    // And a sensible request still works.
    assert!(env.try_buy(&t, 1, line, payout, DAY, u64::MAX).is_ok());
}

#[test]
fn vault_never_sells_more_cover_than_it_can_pay() {
    let (mut env, _lp, t) = Env::with_liquidity(1_000 * USDC, 1_000 * USDC);
    // At most 80% of the vault can be locked.
    assert_err(env.try_buy(&t, 1, usd(50.0), 900 * USDC, 3_600, u64::MAX), WickGuardError::NotEnoughLiquidity);
    assert!(env.try_buy(&t, 2, usd(50.0), 700 * USDC, 3_600, u64::MAX).is_ok());
    assert_err(env.try_buy(&t, 3, usd(50.0), 200 * USDC, 3_600, u64::MAX), WickGuardError::NotEnoughLiquidity);
}

#[test]
fn trigger_pays_the_owner_when_the_price_touches_the_line() {
    let (mut env, _lp, trader) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let payout = 100 * USDC;
    let cover = env.buy(&trader, 1, usd(58.0), payout, DAY);
    let before = env.balance(trader.usdc);
    let vault_before = env.balance(env.vault);

    // One hour later SOL wicks down to $57.90. A keeper (here: the test payer) triggers.
    env.set_time(T0 + 3_600);
    env.set_price(usd(57.9), T0 + 3_590);
    env.try_trigger(cover, trader.usdc).unwrap();

    assert_eq!(env.balance(trader.usdc), before + payout);
    assert_eq!(env.balance(env.vault), vault_before - payout);
    let c = env.cover(cover);
    assert_eq!(c.status, CoverStatus::Triggered);
    assert_eq!(c.settled_price, usd(57.9));
    assert_eq!(c.settled_publish_time, T0 + 3_590);
    let cfg = env.config();
    assert_eq!((cfg.total_locked, cfg.total_paid, cfg.covers_triggered), (0, payout, 1));

    // It can never pay twice.
    env.set_price(usd(57.0), T0 + 3_595);
    assert_err(env.try_trigger(cover, trader.usdc), WickGuardError::CoverNotActive);
}

#[test]
fn trigger_refuses_prices_above_the_line_outside_the_window_or_to_the_wrong_account() {
    let (mut env, _lp, trader) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let cover = env.buy(&trader, 1, usd(58.0), 100 * USDC, 3_600);
    env.set_time(T0 + 600);

    env.set_price(usd(58.01), T0 + 590);
    assert_err(env.try_trigger(cover, trader.usdc), WickGuardError::PriceAboveLine);

    // A touch whose confidence band is above 2% of the price is not trusted.
    let shaky_conf = usd(57.0) as u64 * 201 / 10_000;
    let shaky = price_data(usd(57.0), shaky_conf, T0 + 590, true, SOL_USD_FEED_ID);
    env.put_account(env.price, PYTH_RECEIVER_CORE, shaky);
    assert_err(env.try_trigger(cover, trader.usdc), WickGuardError::PriceTooUncertain);

    // A low price from before the cover started (the price used to buy it, or older).
    env.set_price(usd(57.0), T0);
    assert_err(env.try_trigger(cover, trader.usdc), WickGuardError::PriceOutsideWindow);

    // A low price from after the cover ended.
    env.set_time(T0 + 3_700);
    env.set_price(usd(57.0), T0 + 3_601);
    assert_err(env.try_trigger(cover, trader.usdc), WickGuardError::PriceOutsideWindow);

    // A real touch, but the payout pointed at someone else's account: refused.
    let thief = env.user();
    env.set_price(usd(57.0), T0 + 3_000);
    assert!(env.try_trigger(cover, thief.usdc).is_err());
    assert_eq!(env.balance(thief.usdc), 0);

    // Late proof from inside the window, during the grace period: paid to the owner.
    env.try_trigger(cover, trader.usdc).unwrap();
    assert_eq!(env.cover(cover).status, CoverStatus::Triggered);
}

#[test]
fn covers_are_sold_only_at_the_live_feed_but_any_verified_price_can_trigger() {
    let (mut env, _lp, trader) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let live = env.price;

    // A verified update in another account (for example an older, higher price that someone
    // posted themselves after the market fell) cannot be used to buy.
    env.price = Pubkey::new_unique();
    env.set_price(usd(62.0), T0 - 5);
    assert_err(
        env.try_buy(&trader, 1, usd(58.0), 100 * USDC, DAY, u64::MAX),
        WickGuardError::WrongPriceAccount,
    );

    env.price = live;
    let cover = env.buy(&trader, 1, usd(58.0), 100 * USDC, DAY);

    // Later a keeper posts its own verified update of a wick inside the window and uses it.
    env.set_time(T0 + 7_200);
    env.price = Pubkey::new_unique();
    env.set_price(usd(57.5), T0 + 3_000);
    env.try_trigger(cover, trader.usdc).unwrap();
    assert_eq!(env.cover(cover).status, CoverStatus::Triggered);
    assert_eq!(env.cover(cover).settled_price, usd(57.5));
}

#[test]
fn expire_releases_the_payout_after_the_grace_period_and_underwriters_keep_the_premium() {
    let (mut env, lp, trader) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let cover = env.buy(&trader, 1, usd(58.0), 100 * USDC, 3_600);
    let premium = env.cover(cover).premium;

    env.set_time(T0 + 3_600 + SETTLEMENT_GRACE_SECS);
    assert_err(env.try_expire(cover), WickGuardError::TooEarlyToExpire);

    env.set_time(T0 + 3_600 + SETTLEMENT_GRACE_SECS + 1);
    env.try_expire(cover).unwrap();
    assert_eq!(env.cover(cover).status, CoverStatus::Expired);
    let cfg = env.config();
    assert_eq!((cfg.total_locked, cfg.covers_expired), (0, 1));

    // Once expired, even a valid in-window touch cannot trigger it.
    env.set_price(usd(57.0), T0 + 1_000);
    assert_err(env.try_trigger(cover, trader.usdc), WickGuardError::CoverNotActive);
    assert_err(env.try_expire(cover), WickGuardError::CoverNotActive);

    // The underwriter withdraws everything and has earned (almost all of) the premium.
    let shares = env.balance(lp.shares);
    let ix = env.withdraw_ix(&lp, shares);
    env.send(&[ix], &[&lp.kp]).unwrap();
    let got = env.balance(lp.usdc);
    assert!(got > 10_000 * USDC && got <= 10_000 * USDC + premium, "got {got}");
}

#[test]
fn underwriters_cannot_withdraw_money_locked_for_covers() {
    let (mut env, lp, trader) = Env::with_liquidity(1_000 * USDC, 1_000 * USDC);
    env.buy(&trader, 1, usd(50.0), 700 * USDC, 3_600);
    let shares = env.balance(lp.shares);
    let ix = env.withdraw_ix(&lp, shares);
    assert_err(env.send(&[ix], &[&lp.kp]), WickGuardError::WithdrawTooLarge);
    let ix = env.withdraw_ix(&lp, shares / 4); // about 250 of the ~303 unlocked
    env.send(&[ix], &[&lp.kp]).unwrap();
}

#[test]
fn only_the_admin_can_change_parameters_and_pause() {
    let (mut env, _lp, trader) = Env::with_liquidity(10_000 * USDC, 1_000 * USDC);
    let mut paused = default_params();
    paused.paused = true;

    let mallory = Keypair::new();
    env.svm.airdrop(&mallory.pubkey(), 1_000_000_000).unwrap();
    let ix = env.update_ix(mallory.pubkey(), paused);
    assert_err(env.send(&[ix], &[&mallory]), WickGuardError::Unauthorized);

    let admin = Keypair::new();
    env.svm.airdrop(&admin.pubkey(), 1_000_000_000).unwrap();
    env.set_admin_for_test(admin.pubkey());

    let mut bad = default_params();
    bad.sigma_bps = 0;
    let ix = env.update_ix(admin.pubkey(), bad);
    assert_err(env.send(&[ix], &[&admin]), WickGuardError::InvalidParams);

    let ix = env.update_ix(admin.pubkey(), paused);
    env.send(&[ix], &[&admin]).unwrap();
    assert!(env.config().params.paused);
    assert_err(env.try_buy(&trader, 1, usd(58.0), 100 * USDC, DAY, u64::MAX), WickGuardError::Paused);
}
