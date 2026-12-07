//! Reading Pyth prices on Solana without extra dependencies.
//!
//! Pyth publishes prices on Solana in `PriceUpdateV2` accounts owned by the Pyth Receiver program.
//! "Sponsored" feeds (like SOL/USD) are kept up to date by Pyth itself; anyone can also post a
//! verified update. This module validates such an account by hand (owner, discriminator,
//! verification level, feed id) and reads the price. Layout (borsh, from `pyth-solana-receiver-sdk`):
//!
//! ```text
//! discriminator [8] | write_authority [32] | verification_level (Partial = 0 + u8, Full = 1)
//! | feed_id [32] | price i64 | conf u64 | exponent i32 | publish_time i64
//! | prev_publish_time i64 | ema_price i64 | ema_conf u64 | posted_slot u64
//! ```

use anchor_lang::prelude::*;

use crate::{
    constants::{BPS, PYTH_RECEIVER_COMPAT, PYTH_RECEIVER_CORE},
    error::WickGuardError,
};

/// Anchor discriminator of `PriceUpdateV2`: `sha256("account:PriceUpdateV2")[..8]`.
pub const PRICE_UPDATE_V2_DISCRIMINATOR: [u8; 8] = [0x22, 0xf1, 0x23, 0x63, 0x9d, 0x7e, 0xf4, 0xcd];

const VERIFICATION_PARTIAL: u8 = 0;
const VERIFICATION_FULL: u8 = 1;

/// A validated oracle price. `price * 10^exponent` is the price in USD.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OraclePrice {
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
}

impl OraclePrice {
    /// True if the confidence band is at most `max_bps` of the price.
    pub fn is_precise(&self, max_bps: u64) -> bool {
        u128::from(self.conf) * u128::from(BPS) <= (self.price as u128) * u128::from(max_bps)
    }
}

fn take<const N: usize>(data: &[u8], offset: &mut usize) -> Result<[u8; N]> {
    let end = offset
        .checked_add(N)
        .ok_or(error!(WickGuardError::InvalidOracleAccount))?;
    let bytes: [u8; N] = data
        .get(*offset..end)
        .and_then(|s| s.try_into().ok())
        .ok_or(error!(WickGuardError::InvalidOracleAccount))?;
    *offset = end;
    Ok(bytes)
}

/// Validates a Pyth `PriceUpdateV2` account and returns its price.
///
/// Checks: owned by a Pyth Receiver program, correct discriminator, **fully** verified,
/// the expected feed id, a positive price and a sane exponent.
pub fn read_price(account: &AccountInfo, expected_feed_id: &[u8; 32]) -> Result<OraclePrice> {
    require!(
        *account.owner == PYTH_RECEIVER_CORE || *account.owner == PYTH_RECEIVER_COMPAT,
        WickGuardError::InvalidOracleAccount
    );
    let data = account.try_borrow_data()?;
    parse_price_update(&data, expected_feed_id)
}

/// Parses the account data (owner already checked). Split out so it can be unit-tested.
pub fn parse_price_update(data: &[u8], expected_feed_id: &[u8; 32]) -> Result<OraclePrice> {
    let mut o = 0usize;
    let discriminator: [u8; 8] = take(data, &mut o)?;
    require!(
        discriminator == PRICE_UPDATE_V2_DISCRIMINATOR,
        WickGuardError::InvalidOracleAccount
    );
    let _write_authority: [u8; 32] = take(data, &mut o)?;
    let [level] = take::<1>(data, &mut o)?;
    match level {
        VERIFICATION_FULL => {}
        VERIFICATION_PARTIAL => return err!(WickGuardError::OracleNotFullyVerified),
        _ => return err!(WickGuardError::InvalidOracleAccount),
    }
    let feed_id: [u8; 32] = take(data, &mut o)?;
    require!(&feed_id == expected_feed_id, WickGuardError::WrongPriceFeed);
    let price = i64::from_le_bytes(take(data, &mut o)?);
    let conf = u64::from_le_bytes(take(data, &mut o)?);
    let exponent = i32::from_le_bytes(take(data, &mut o)?);
    let publish_time = i64::from_le_bytes(take(data, &mut o)?);
    require!(price > 0, WickGuardError::InvalidOraclePrice);
    require!((-12..=0).contains(&exponent), WickGuardError::InvalidOraclePrice);
    Ok(OraclePrice {
        price,
        conf,
        exponent,
        publish_time,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED: [u8; 32] = [7u8; 32];

    fn update(level: &[u8], feed: [u8; 32], price: i64, exponent: i32, publish_time: i64) -> Vec<u8> {
        let mut d = Vec::new();
        d.extend_from_slice(&PRICE_UPDATE_V2_DISCRIMINATOR);
        d.extend_from_slice(&[9u8; 32]); // write authority
        d.extend_from_slice(level);
        d.extend_from_slice(&feed);
        d.extend_from_slice(&price.to_le_bytes());
        d.extend_from_slice(&15_700u64.to_le_bytes()); // conf
        d.extend_from_slice(&exponent.to_le_bytes());
        d.extend_from_slice(&publish_time.to_le_bytes());
        d.extend_from_slice(&(publish_time - 1).to_le_bytes()); // prev publish time
        d.extend_from_slice(&price.to_le_bytes()); // ema price
        d.extend_from_slice(&15_700u64.to_le_bytes()); // ema conf
        d.extend_from_slice(&123u64.to_le_bytes()); // posted slot
        d
    }

    #[test]
    fn reads_a_fully_verified_update() {
        let d = update(&[1], FEED, 6_236_780_000, -8, 1_765_040_601);
        assert_eq!(d.len(), 133);
        let p = parse_price_update(&d, &FEED).unwrap();
        assert_eq!(p.price, 6_236_780_000);
        assert_eq!(p.conf, 15_700);
        assert_eq!(p.exponent, -8);
        assert_eq!(p.publish_time, 1_765_040_601);
    }

    #[test]
    fn refuses_partial_verification_wrong_feed_and_bad_data() {
        assert!(parse_price_update(&update(&[0, 5], FEED, 1, -8, 1), &FEED).is_err());
        assert!(parse_price_update(&update(&[1], [8u8; 32], 1, -8, 1), &FEED).is_err());
        assert!(parse_price_update(&update(&[1], FEED, 0, -8, 1), &FEED).is_err());
        assert!(parse_price_update(&update(&[1], FEED, 1, 3, 1), &FEED).is_err());
        let mut wrong_disc = update(&[1], FEED, 1, -8, 1);
        wrong_disc[0] ^= 1;
        assert!(parse_price_update(&wrong_disc, &FEED).is_err());
        let short = &update(&[1], FEED, 1, -8, 1)[..60];
        assert!(parse_price_update(short, &FEED).is_err());
    }

    #[test]
    fn precision_check_compares_conf_to_the_price() {
        let p = OraclePrice { price: 10_000, conf: 100, exponent: -8, publish_time: 1 };
        assert!(p.is_precise(100)); // conf is exactly 1%
        assert!(!p.is_precise(99));
    }
}
