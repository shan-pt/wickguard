use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::WickGuardError,
    events::Deposited,
    state::{shares_for_deposit, Config},
};

/// Underwriters deposit test USDC into the vault and receive shares. Shares grow in value
/// as the vault earns premiums, and shrink when covers pay out.
#[derive(Accounts)]
pub struct Deposit<'info> {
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

pub fn handle_deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, WickGuardError::ZeroAmount);
    let shares = shares_for_deposit(amount, ctx.accounts.vault.amount, ctx.accounts.share_mint.supply)
        .ok_or(error!(WickGuardError::MathOverflow))?;
    require!(shares > 0, WickGuardError::AmountTooSmall);

    token::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.user_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
        ),
        amount,
        TOKEN_DECIMALS,
    )?;

    let bump = [ctx.accounts.config.bump];
    let seeds: &[&[u8]] = &[CONFIG_SEED, &bump];
    let signer: &[&[&[u8]]] = &[seeds];
    token::mint_to(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            MintTo {
                mint: ctx.accounts.share_mint.to_account_info(),
                to: ctx.accounts.user_shares.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            signer,
        ),
        shares,
    )?;

    emit!(Deposited {
        user: ctx.accounts.user.key(),
        amount,
        shares,
    });
    Ok(())
}
