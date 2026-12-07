use anchor_lang::prelude::*;

use crate::state::RiskParams;

#[event]
pub struct VaultInitialized {
    pub config: Pubkey,
    pub usdc_mint: Pubkey,
    pub share_mint: Pubkey,
    pub vault: Pubkey,
}

#[event]
pub struct ParamsUpdated {
    pub params: RiskParams,
}

#[event]
pub struct Deposited {
    pub user: Pubkey,
    pub amount: u64,
    pub shares: u64,
}

#[event]
pub struct Withdrawn {
    pub user: Pubkey,
    pub amount: u64,
    pub shares: u64,
}

#[event]
pub struct CoverBought {
    pub cover: Pubkey,
    pub owner: Pubkey,
    pub id: u64,
    pub line_price: i64,
    pub spot_price: i64,
    pub exponent: i32,
    pub payout: u64,
    pub premium: u64,
    pub probability_bps: u32,
    pub start_ts: i64,
    pub end_ts: i64,
}

#[event]
pub struct CoverTriggered {
    pub cover: Pubkey,
    pub owner: Pubkey,
    pub price: i64,
    pub publish_time: i64,
    pub payout: u64,
}

#[event]
pub struct CoverExpired {
    pub cover: Pubkey,
    pub owner: Pubkey,
}
