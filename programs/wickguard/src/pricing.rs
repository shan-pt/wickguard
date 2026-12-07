//! Premium pricing.
//!
//! A cover pays out if the oracle price touches the line (a price below the current price) before the
//! cover ends. For a driftless geometric Brownian motion, the reflection principle gives the chance of
//! touching a lower line L from the current price S within time T (in years) at yearly volatility σ:
//!
//! ```text
//!     p = 2 · N( ln(L/S) / (σ·√T) )  =  erfc( |ln(L/S)| / (σ·√T·√2) )
//! ```
//!
//! The premium is `payout · max( p·(1 + margin) + fee, min_premium )`, rounded up so the vault never
//! undercharges. Real prices have fatter tails than this model, which is why the volatility used is
//! deliberately high and a minimum premium applies.
//!
//! The oracle price can lag the market: the sponsored feed only updates after a large enough move
//! or a heartbeat. So `S` is not the oracle price itself but the oracle price minus a lag buffer
//! (`lag_buffer_bps`): covers are priced as if the market had already moved that far towards the
//! line. Without this, a buyer watching a faster price source could buy short covers at a stale,
//! too-low premium.

use anchor_lang::prelude::*;

use crate::{
    constants::{BPS, SECONDS_PER_YEAR},
    error::WickGuardError,
    state::RiskParams,
};

/// The result of pricing one cover.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Quote {
    /// Modelled chance that the line is touched, in basis points (0..=10_000).
    pub probability_bps: u32,
    /// Premium in token base units (rounded up).
    pub premium: u64,
}

/// Chance (0.0..=1.0) that a driftless GBM starting at `spot` touches `line` (below it) within
/// `duration_secs`, at yearly volatility `sigma_bps` (8_000 = 80%).
pub fn touch_probability(spot: i64, line: i64, sigma_bps: u32, duration_secs: i64) -> f64 {
    if spot <= 0 || line <= 0 || duration_secs <= 0 || sigma_bps == 0 {
        return 0.0;
    }
    if line >= spot {
        return 1.0;
    }
    let sigma = sigma_bps as f64 / BPS as f64;
    let years = duration_secs as f64 / SECONDS_PER_YEAR;
    let spread = sigma * libm::sqrt(years);
    if !(spread > 0.0) {
        return 0.0;
    }
    let distance = libm::log(spot as f64 / line as f64); // = |ln(L/S)| because L < S
    let p = libm::erfc(distance / (spread * core::f64::consts::SQRT_2));
    if p.is_finite() {
        p.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

/// The price used for pricing: the oracle price lowered by the lag buffer (rounded down).
pub fn pricing_spot(oracle_price: i64, lag_buffer_bps: u32) -> i64 {
    let keep = i128::from(BPS.saturating_sub(u64::from(lag_buffer_bps)));
    (i128::from(oracle_price) * keep / i128::from(BPS)) as i64
}

/// Prices a cover from the oracle price. Fails if the cover is too likely to pay out or the
/// premium would reach the payout.
pub fn quote(
    params: &RiskParams,
    oracle_price: i64,
    line: i64,
    payout: u64,
    duration_secs: i64,
) -> Result<Quote> {
    let spot = pricing_spot(oracle_price, params.lag_buffer_bps);
    let p = touch_probability(spot, line, params.sigma_bps, duration_secs);
    let probability_bps = libm::round(p * BPS as f64) as u32;
    require!(
        probability_bps <= params.max_probability_bps,
        WickGuardError::CoverTooLikely
    );

    let margin = 1.0 + params.margin_bps as f64 / BPS as f64;
    let fee = params.fee_bps as f64 / BPS as f64;
    let min_rate = params.min_premium_bps as f64 / BPS as f64;
    let mut rate = p * margin + fee;
    if rate < min_rate {
        rate = min_rate;
    }
    let premium = libm::ceil(payout as f64 * rate);
    require!(
        premium.is_finite() && premium >= 1.0 && premium < payout as f64,
        WickGuardError::CoverTooLikely
    );
    Ok(Quote {
        probability_bps,
        premium: premium as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: i64 = 86_400;

    fn params() -> RiskParams {
        RiskParams {
            sigma_bps: 8_000,
            margin_bps: 2_000,
            fee_bps: 25,
            min_premium_bps: 50,
            max_probability_bps: 9_000,
            min_distance_bps: 100,
            lag_buffer_bps: 0,
            max_price_age_secs: 180,
            max_conf_bps: 100,
            min_duration_secs: 600,
            max_duration_secs: 7 * DAY as u32,
            max_payout: 10_000_000_000,
            max_utilization_bps: 8_000,
            paused: false,
        }
    }

    #[test]
    fn ten_percent_line_one_day_is_about_1_2_percent() {
        // ln(100/90) / (0.8 * sqrt(1/365)) = 2.516 -> 2 * N(-2.516) = 0.01187
        let p = touch_probability(100_0000_0000, 90_0000_0000, 8_000, DAY);
        assert!((p - 0.01187).abs() < 0.0005, "p = {p}");
    }

    #[test]
    fn one_percent_line_one_day_is_likely() {
        // ln(100/99) / 0.041874 = 0.2400 -> 2 * N(-0.24) = 0.8103
        let p = touch_probability(100_0000_0000, 99_0000_0000, 8_000, DAY);
        assert!((p - 0.8103).abs() < 0.001, "p = {p}");
    }

    #[test]
    fn probability_grows_with_time_and_shrinks_with_distance() {
        let s = 62_0000_0000;
        let near = touch_probability(s, 60_0000_0000, 8_000, DAY);
        let far = touch_probability(s, 55_0000_0000, 8_000, DAY);
        let longer = touch_probability(s, 55_0000_0000, 8_000, 7 * DAY);
        assert!(near > far && longer > far);
    }

    #[test]
    fn edge_cases() {
        assert_eq!(touch_probability(100, 100, 8_000, DAY), 1.0);
        assert_eq!(touch_probability(100, 90, 8_000, 0), 0.0);
        assert_eq!(touch_probability(0, 90, 8_000, DAY), 0.0);
        assert_eq!(touch_probability(100, 90, 0, DAY), 0.0);
    }

    #[test]
    fn premium_matches_formula_and_rounds_up() {
        let payout = 100_000_000; // 100 test USDC
        let q = quote(&params(), 100_0000_0000, 90_0000_0000, payout, DAY).unwrap();
        // 0.01187 * 1.2 + 0.0025 = 0.01674 -> about 1.674 USDC
        assert!(q.premium > 1_660_000 && q.premium < 1_690_000, "premium = {}", q.premium);
        assert!((115..=122).contains(&q.probability_bps), "bps = {}", q.probability_bps);
    }

    #[test]
    fn minimum_premium_applies_to_unlikely_covers() {
        let payout = 100_000_000;
        // 30% below in 10 minutes: practically impossible, so the 0.5% minimum applies.
        let q = quote(&params(), 100_0000_0000, 70_0000_0000, payout, 600).unwrap();
        assert_eq!(q.premium, 500_000);
    }

    #[test]
    fn too_likely_covers_are_refused() {
        let mut p = params();
        p.max_probability_bps = 5_000;
        assert!(quote(&p, 100_0000_0000, 99_0000_0000, 100_000_000, DAY).is_err());
    }

    #[test]
    fn lag_buffer_prices_as_if_the_market_already_moved() {
        assert_eq!(pricing_spot(100_0000_0000, 50), 99_5000_0000);
        assert_eq!(pricing_spot(100_0000_0000, 0), 100_0000_0000);
        let mut p = params();
        p.lag_buffer_bps = 50;
        let buffered = quote(&p, 100_0000_0000, 90_0000_0000, 100_000_000, DAY).unwrap();
        let expected = touch_probability(99_5000_0000, 90_0000_0000, 8_000, DAY);
        assert_eq!(buffered.probability_bps, libm::round(expected * 10_000.0) as u32);
        let plain = quote(&params(), 100_0000_0000, 90_0000_0000, 100_000_000, DAY).unwrap();
        assert!(buffered.premium > plain.premium);
        // A 10-minute cover 1% below: the buffer makes it about 15% likely instead of about 0.4%.
        let short = quote(&p, 100_0000_0000, 99_0000_0000, 100_000_000, 600).unwrap();
        assert!((1_400..=1_600).contains(&short.probability_bps), "bps = {}", short.probability_bps);
    }
}
