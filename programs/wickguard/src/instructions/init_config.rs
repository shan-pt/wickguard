use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*,
    events::VaultInitialized,
    state::{Config, RiskParams},
};

/// Creates the vault: config, test-USDC mint, share mint and vault token account (all PDAs).
///
/// Anyone may pay for this, but the admin is always the fixed `ADMIN` key and the price feed is
/// always SOL/USD, so racing to initialize gains nothing.
#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = payer,
        seeds = [TEST_USDC_SEED],
        bump,
        mint::decimals = TOKEN_DECIMALS,
        mint::authority = config
    )]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = payer,
        seeds = [SHARE_MINT_SEED],
        bump,
        mint::decimals = TOKEN_DECIMALS,
        mint::authority = config
    )]
    pub share_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = payer,
        seeds = [VAULT_SEED],
        bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_config(ctx: Context<InitConfig>, params: RiskParams) -> Result<()> {
    params.validate()?;

    let usdc_mint = ctx.accounts.usdc_mint.key();
    let share_mint = ctx.accounts.share_mint.key();
    let vault = ctx.accounts.vault.key();
    let config_key = ctx.accounts.config.key();

    let config = &mut ctx.accounts.config;
    config.admin = ADMIN;
    config.usdc_mint = usdc_mint;
    config.share_mint = share_mint;
    config.vault = vault;
    config.feed_id = SOL_USD_FEED_ID;
    config.params = params;
    config.total_locked = 0;
    config.total_premiums = 0;
    config.total_paid = 0;
    config.covers_sold = 0;
    config.covers_triggered = 0;
    config.covers_expired = 0;
    config.bump = ctx.bumps.config;

    emit!(VaultInitialized {
        config: config_key,
        usdc_mint,
        share_mint,
        vault,
    });
    Ok(())
}
