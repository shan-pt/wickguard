use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::WickGuardError,
    events::Withdrawn,
    state::{assets_for_shares, Config},
};

/// Underwriters burn shares and take back test USDC. Money locked for active covers cannot
/// leave the vault, so every cover can always be paid.
#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, address = config.share_mint)]
    pub share_mint: Account<'info, Mint>,
    #[account(mut, address = config.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = usdc_mint, token::authority = user)]
    pub user_usdc: Account<'info, TokenAccount>,
    #[account(mut, token::mint = share_mint, token::authority = user)]
    pub user_shares: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
    require!(shares > 0, WickGuardError::ZeroAmount);
    let total_assets = ctx.accounts.vault.amount;
    let amount = assets_for_shares(shares, total_assets, ctx.accounts.share_mint.supply)
        .ok_or(error!(WickGuardError::MathOverflow))?;
    require!(amount > 0, WickGuardError::AmountTooSmall);
    let free = total_assets
        .checked_sub(ctx.accounts.config.total_locked)
        .ok_or(error!(WickGuardError::MathOverflow))?;
    require!(amount <= free, WickGuardError::WithdrawTooLarge);

    token::burn(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Burn {
                mint: ctx.accounts.share_mint.to_account_info(),
                from: ctx.accounts.user_shares.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
        ),
        shares,
    )?;

    let bump = [ctx.accounts.config.bump];
    let seeds: &[&[u8]] = &[CONFIG_SEED, &bump];
    let signer: &[&[&[u8]]] = &[seeds];
    token::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.user_usdc.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            signer,
        ),
        amount,
        TOKEN_DECIMALS,
    )?;

    emit!(Withdrawn {
        user: ctx.accounts.user.key(),
        amount,
        shares,
    });
    Ok(())
}
