use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::WickGuardError,
    events::CoverExpired,
    state::{Config, Cover, CoverStatus},
};

/// Anyone can close a cover that ended without a touch (after the grace period). Its locked
/// payout is released back to the underwriters; the premium stays with them as profit.
#[derive(Accounts)]
pub struct Expire<'info> {
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [COVER_SEED, cover.owner.as_ref(), &cover.nonce.to_le_bytes()],
        bump = cover.bump
    )]
    pub cover: Account<'info, Cover>,
}

pub fn handle_expire(ctx: Context<Expire>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let cover = &ctx.accounts.cover;
    require!(cover.status == CoverStatus::Active, WickGuardError::CoverNotActive);
    require!(
        now > cover.end_ts.saturating_add(SETTLEMENT_GRACE_SECS),
        WickGuardError::TooEarlyToExpire
    );
    let payout = cover.payout;
    let owner = cover.owner;
    let cover_key = cover.key();

    let config = &mut ctx.accounts.config;
    config.total_locked = config
        .total_locked
        .checked_sub(payout)
        .ok_or(error!(WickGuardError::MathOverflow))?;
    config.covers_expired = config
        .covers_expired
        .checked_add(1)
        .ok_or(error!(WickGuardError::MathOverflow))?;

    let cover = &mut ctx.accounts.cover;
    cover.status = CoverStatus::Expired;
    cover.settled_at = now;

    emit!(CoverExpired {
        cover: cover_key,
        owner,
    });
    Ok(())
}
