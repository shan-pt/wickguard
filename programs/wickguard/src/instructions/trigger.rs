use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::WickGuardError,
    events::CoverTriggered,
    pyth,
    state::{Config, Cover, CoverStatus},
};

/// Anyone (a keeper bot, the trader, a stranger) can trigger a cover by pointing at a verified
/// Pyth price from inside the cover window that is at or below the line. Any fully verified update
/// counts (the live feed account or one posted by the caller), as long as its confidence band is
/// at most `TRIGGER_MAX_CONF_BPS` of the price. The payout always goes to the cover's owner.
#[derive(Accounts)]
pub struct Trigger<'info> {
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [COVER_SEED, cover.owner.as_ref(), &cover.nonce.to_le_bytes()],
        bump = cover.bump
    )]
    pub cover: Account<'info, Cover>,
    /// CHECK: validated by `pyth::read_price` (Pyth Receiver owner, discriminator, full
    /// verification, feed id); its publish time must fall inside the cover window.
    pub price_update: UncheckedAccount<'info>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, address = config.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = usdc_mint, token::authority = cover.owner)]
    pub owner_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_trigger(ctx: Context<Trigger>) -> Result<()> {
    let cover = &ctx.accounts.cover;
    require!(cover.status == CoverStatus::Active, WickGuardError::CoverNotActive);

    let oracle = pyth::read_price(
        &ctx.accounts.price_update.to_account_info(),
        &ctx.accounts.config.feed_id,
    )?;
    require!(oracle.exponent == cover.exponent, WickGuardError::ExponentMismatch);
    require!(
        oracle.publish_time > cover.start_ts && oracle.publish_time <= cover.end_ts,
        WickGuardError::PriceOutsideWindow
    );
    require!(oracle.price <= cover.line_price, WickGuardError::PriceAboveLine);
    require!(
        oracle.is_precise(TRIGGER_MAX_CONF_BPS),
        WickGuardError::PriceTooUncertain
    );
    let payout = cover.payout;
    let owner = cover.owner;

    let bump = [ctx.accounts.config.bump];
    let seeds: &[&[u8]] = &[CONFIG_SEED, &bump];
    let signer: &[&[&[u8]]] = &[seeds];
    token::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.owner_usdc.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            signer,
        ),
        payout,
        TOKEN_DECIMALS,
    )?;

    let now = Clock::get()?.unix_timestamp;
    let cover_key = ctx.accounts.cover.key();
    let config = &mut ctx.accounts.config;
    config.total_locked = config
        .total_locked
        .checked_sub(payout)
        .ok_or(error!(WickGuardError::MathOverflow))?;
    config.total_paid = config
        .total_paid
        .checked_add(payout)
        .ok_or(error!(WickGuardError::MathOverflow))?;
    config.covers_triggered = config
        .covers_triggered
        .checked_add(1)
        .ok_or(error!(WickGuardError::MathOverflow))?;

    let cover = &mut ctx.accounts.cover;
    cover.status = CoverStatus::Triggered;
    cover.settled_price = oracle.price;
    cover.settled_publish_time = oracle.publish_time;
    cover.settled_at = now;

    emit!(CoverTriggered {
        cover: cover_key,
        owner,
        price: oracle.price,
        publish_time: oracle.publish_time,
        payout,
    });
    Ok(())
}
