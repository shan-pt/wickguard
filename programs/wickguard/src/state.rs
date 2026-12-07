use anchor_lang::prelude::*;

use crate::{
    constants::{BPS, VIRTUAL_ASSETS, VIRTUAL_SHARES},
    error::WickGuardError,
};

/// Risk settings, chosen by the admin.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub struct RiskParams {
    /// Yearly volatility used for pricing, in bps (8_000 = 80%).
    pub sigma_bps: u32,
    /// Added on top of the modelled fair price, in bps (2_000 = +20%).
    pub margin_bps: u32,
    /// Flat fee as a share of the payout, in bps.
    pub fee_bps: u32,
    /// Minimum premium as a share of the payout, in bps.
    pub min_premium_bps: u32,
    /// Covers likelier than this are not sold, in bps.
    pub max_probability_bps: u32,
    /// The line must be at least this far below the price, in bps.
    pub min_distance_bps: u32,
    /// The oracle only updates after a large enough move or a heartbeat, so the market may already
    /// be this far below the oracle price. Covers are priced as if it is, in bps.
    pub lag_buffer_bps: u32,
    /// Maximum age of the oracle price when buying, in seconds.
    pub max_price_age_secs: u32,
    /// Maximum oracle confidence interval as a share of the price, in bps.
    pub max_conf_bps: u32,
    pub min_duration_secs: u32,
    pub max_duration_secs: u32,
    /// Maximum payout of one cover, in token base units.
    pub max_payout: u64,
    /// Locked payouts may use at most this share of the vault, in bps.
    pub max_utilization_bps: u32,
    /// When true, no new covers can be bought (everything else keeps working).
    pub paused: bool,
}

impl RiskParams {
    pub fn validate(&self) -> Result<()> {
        let full = BPS as u32;
        let ok = (1_000..=50_000).contains(&self.sigma_bps)
            && self.margin_bps <= full
            && self.fee_bps <= 1_000
            && (1..=5_000).contains(&self.min_premium_bps)
            && (1..=9_500).contains(&self.max_probability_bps)
            && (10..=5_000).contains(&self.min_distance_bps)
            && self.lag_buffer_bps <= 1_000
            && (5..=900).contains(&self.max_price_age_secs)
            && (1..=1_000).contains(&self.max_conf_bps)
            && self.min_duration_secs >= 60
            && self.max_duration_secs <= 30 * 86_400
            && self.min_duration_secs <= self.max_duration_secs
            && self.max_payout > 0
            && (1..=full).contains(&self.max_utilization_bps);
        require!(ok, WickGuardError::InvalidParams);
        Ok(())
    }
}

/// The single vault. PDA `["config"]`.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// Test USDC mint (PDA `["test_usdc"]`, minted only by the faucet).
    pub usdc_mint: Pubkey,
    /// Underwriter share mint (PDA `["shares"]`).
    pub share_mint: Pubkey,
    /// Token account holding the vault's test USDC (PDA `["vault"]`).
    pub vault: Pubkey,
    /// Pyth price feed this vault settles on (SOL/USD).
    pub feed_id: [u8; 32],
    pub params: RiskParams,
    /// Sum of payouts reserved for active covers.
    pub total_locked: u64,
    pub total_premiums: u64,
    pub total_paid: u64,
    pub covers_sold: u64,
    pub covers_triggered: u64,
    pub covers_expired: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum CoverStatus {
    Active,
    Triggered,
    Expired,
}

/// One cover bought by a trader. PDA `["cover", owner, nonce]`.
#[account]
#[derive(InitSpace)]
pub struct Cover {
    pub owner: Pubkey,
    pub nonce: u64,
    /// Sequence number in the vault (for display).
    pub id: u64,
    /// The line: pays out if the oracle price is at or below it. Same units as the oracle price.
    pub line_price: i64,
    /// Oracle price when the cover was bought.
    pub spot_price: i64,
    /// Oracle price exponent: real price = price × 10^exponent.
    pub exponent: i32,
    pub payout: u64,
    pub premium: u64,
    /// Modelled chance of a payout at purchase, in bps.
    pub probability_bps: u32,
    pub start_ts: i64,
    pub end_ts: i64,
    pub status: CoverStatus,
    pub settled_price: i64,
    pub settled_publish_time: i64,
    pub settled_at: i64,
    pub bump: u8,
}

/// Shares minted for a deposit (rounded down, in favour of the vault).
pub fn shares_for_deposit(amount: u64, total_assets: u64, total_shares: u64) -> Option<u64> {
    let shares = u128::from(amount).checked_mul(u128::from(total_shares) + VIRTUAL_SHARES)?
        / (u128::from(total_assets) + VIRTUAL_ASSETS);
    u64::try_from(shares).ok()
}

/// Test USDC paid out for burning shares (rounded down, in favour of the vault).
pub fn assets_for_shares(shares: u64, total_assets: u64, total_shares: u64) -> Option<u64> {
    let assets = u128::from(shares).checked_mul(u128::from(total_assets) + VIRTUAL_ASSETS)?
        / (u128::from(total_shares) + VIRTUAL_SHARES);
    u64::try_from(assets).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_deposit_is_one_to_one_and_rounding_favours_the_vault() {
        assert_eq!(shares_for_deposit(5_000_000, 0, 0), Some(5_000_000));
        // After premiums the vault is worth more, so new shares cost more.
        let shares = shares_for_deposit(1_000_000, 10_100_000, 10_000_000).unwrap();
        assert!(shares < 1_000_000);
        let back = assets_for_shares(shares, 11_100_000, 10_000_000 + shares).unwrap();
        assert!(back <= 1_000_000);
    }
}
