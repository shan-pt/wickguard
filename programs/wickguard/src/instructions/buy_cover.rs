use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::WickGuardError,
    events::CoverBought,
    pricing, pyth,
    state::{Config, Cover, CoverStatus},
};

/// A trader buys cover: "pay me `payout` if SOL/USD touches `line_price` within `duration_secs`".
/// The premium is priced from the live Pyth price, and the payout is locked in the vault.
#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct BuyCover<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// CHECK: must be the live sponsored SOL/USD feed account (so a buyer cannot pick an older
    /// verified price); `pyth::read_price` also checks its owner, discriminator, full verification
    /// and feed id, and the price is checked for freshness and precision below.
    #[account(address = SOL_USD_PRICE_ACCOUNT @ WickGuardError::WrongPriceAccount)]
    pub price_update: UncheckedAccount<'info>,
    #[account(
        init,
        payer = buyer,
        space = 8 + Cover::INIT_SPACE,
        seeds = [COVER_SEED, buyer.key().as_ref(), &nonce.to_le_bytes()],
        bump
    )]
    pub cover: Account<'info, Cover>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, address = config.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = usdc_mint, token::authority = buyer)]
    pub buyer_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_buy_cover(
    ctx: Context<BuyCover>,
    nonce: u64,
    line_price: i64,
    payout: u64,
    duration_secs: u32,
    max_premium: u64,
) -> Result<()> {
    let params = ctx.accounts.config.params;
    require!(!params.paused, WickGuardError::Paused);
    require!(payout > 0, WickGuardError::ZeroAmount);
    require!(payout <= params.max_payout, WickGuardError::PayoutTooLarge);
    require!(
        (params.min_duration_secs..=params.max_duration_secs).contains(&duration_secs),
        WickGuardError::InvalidDuration
    );

    // 1. A fresh, precise, fully verified SOL/USD price.
    let now = Clock::get()?.unix_timestamp;
    let oracle = pyth::read_price(
        &ctx.accounts.price_update.to_account_info(),
        &ctx.accounts.config.feed_id,
    )?;
    require!(
        now.saturating_sub(oracle.publish_time) <= i64::from(params.max_price_age_secs),
        WickGuardError::StalePrice
    );
    require!(
        oracle.is_precise(u64::from(params.max_conf_bps)),
        WickGuardError::PriceTooUncertain
    );

    // 2. The line must be clearly below the current price (no buying cover after a touch).
    let highest_line = i128::from(oracle.price) * i128::from(BPS - u64::from(params.min_distance_bps))
        / i128::from(BPS);
    require!(
        line_price > 0 && i128::from(line_price) <= highest_line,
        WickGuardError::LineTooClose
    );

    // 3. Price it (as if the market were already `lag_buffer_bps` below the oracle price).
    let quote = pricing::quote(&params, oracle.price, line_price, payout, i64::from(duration_secs))?;
    require!(quote.premium <= max_premium, WickGuardError::PremiumAboveMax);

    // 4. The vault must be able to pay: locked payouts stay within the utilization cap.
    let assets_after = u128::from(ctx.accounts.vault.amount) + u128::from(quote.premium);
    let locked_after = u128::from(ctx.accounts.config.total_locked) + u128::from(payout);
    require!(
        locked_after * u128::from(BPS) <= assets_after * u128::from(params.max_utilization_bps),
        WickGuardError::NotEnoughLiquidity
    );

    // 5. Take the premium.
    token::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.buyer_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.buyer.to_account_info(),
            },
        ),
        quote.premium,
        TOKEN_DECIMALS,
    )?;

    // 6. Record it. The window starts after the price used for pricing, so that price can never
    //    count as a touch.
    let start_ts = now.max(oracle.publish_time);
    let end_ts = start_ts
        .checked_add(i64::from(duration_secs))
        .ok_or(error!(WickGuardError::MathOverflow))?;
    let buyer = ctx.accounts.buyer.key();
    let cover_key = ctx.accounts.cover.key();

    let config = &mut ctx.accounts.config;
    let id = config.covers_sold;
    config.covers_sold = id.checked_add(1).ok_or(error!(WickGuardError::MathOverflow))?;
    config.total_locked =
        u64::try_from(locked_after).map_err(|_| error!(WickGuardError::MathOverflow))?;
    config.total_premiums = config
        .total_premiums
        .checked_add(quote.premium)
        .ok_or(error!(WickGuardError::MathOverflow))?;

    let cover = &mut ctx.accounts.cover;
    cover.owner = buyer;
    cover.nonce = nonce;
    cover.id = id;
    cover.line_price = line_price;
    cover.spot_price = oracle.price;
    cover.exponent = oracle.exponent;
    cover.payout = payout;
    cover.premium = quote.premium;
    cover.probability_bps = quote.probability_bps;
    cover.start_ts = start_ts;
    cover.end_ts = end_ts;
    cover.status = CoverStatus::Active;
    cover.settled_price = 0;
    cover.settled_publish_time = 0;
    cover.settled_at = 0;
    cover.bump = ctx.bumps.cover;

    emit!(CoverBought {
        cover: cover_key,
        owner: buyer,
        id,
        line_price,
        spot_price: oracle.price,
        exponent: oracle.exponent,
        payout,
        premium: quote.premium,
        probability_bps: quote.probability_bps,
        start_ts,
        end_ts,
    });
    Ok(())
}
