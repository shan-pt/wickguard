//! WickGuard: liquidation cover for perp traders, settled by Pyth prices on Solana.
//!
//! A trader buys cover against SOL/USD touching a line (their liquidation price) before a set
//! time. If a verified Pyth price inside the window is at or below the line, anyone can trigger
//! the cover and the payout goes to the trader. Underwriters fund the vault and earn the premiums.
//! Every payout is fully collateralized: it is locked in the vault when the cover is sold.
//!
//! Devnet demo: the vault uses a test USDC mint with a faucet. No real money.

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod pricing;
pub mod pyth;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("FVkFqapnwVMSJaj8Jq3Xs5VsPcHbPoWtb9uVD4ecGXVP");

#[program]
pub mod wickguard {
    use super::*;

    /// Create the vault (config, test-USDC mint, share mint, vault account).
    pub fn init_config(ctx: Context<InitConfig>, params: RiskParams) -> Result<()> {
        crate::instructions::init_config::handle_init_config(ctx, params)
    }

    /// Admin only: change the risk settings.
    pub fn update_config(ctx: Context<UpdateConfig>, params: RiskParams) -> Result<()> {
        crate::instructions::update_config::handle_update_config(ctx, params)
    }

    /// Devnet only: get free test USDC.
    pub fn faucet(ctx: Context<Faucet>, amount: u64) -> Result<()> {
        crate::instructions::faucet::handle_faucet(ctx, amount)
    }

    /// Underwriters: deposit test USDC, receive vault shares.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        crate::instructions::deposit::handle_deposit(ctx, amount)
    }

    /// Underwriters: burn shares, take back unlocked test USDC.
    pub fn withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
        crate::instructions::withdraw::handle_withdraw(ctx, shares)
    }

    /// Traders: buy cover against the price touching `line_price` within `duration_secs`.
    pub fn buy_cover(
        ctx: Context<BuyCover>,
        nonce: u64,
        line_price: i64,
        payout: u64,
        duration_secs: u32,
        max_premium: u64,
    ) -> Result<()> {
        crate::instructions::buy_cover::handle_buy_cover(
            ctx,
            nonce,
            line_price,
            payout,
            duration_secs,
            max_premium,
        )
    }

    /// Anyone: pay out a cover with a Pyth price from its window at or below the line.
    pub fn trigger(ctx: Context<Trigger>) -> Result<()> {
        crate::instructions::trigger::handle_trigger(ctx)
    }

    /// Anyone: close a cover that ended without a touch and release its locked payout.
    pub fn expire(ctx: Context<Expire>) -> Result<()> {
        crate::instructions::expire::handle_expire(ctx)
    }
}
