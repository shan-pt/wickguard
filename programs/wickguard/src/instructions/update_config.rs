use anchor_lang::prelude::*;

use crate::{
    constants::CONFIG_SEED,
    error::WickGuardError,
    events::ParamsUpdated,
    state::{Config, RiskParams},
};

/// Admin only: change the risk settings (for example volatility, fees, limits, pause).
/// The admin can never move the vault's money.
#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ WickGuardError::Unauthorized
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_update_config(ctx: Context<UpdateConfig>, params: RiskParams) -> Result<()> {
    params.validate()?;
    ctx.accounts.config.params = params;
    emit!(ParamsUpdated { params });
    Ok(())
}
