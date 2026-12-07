use anchor_lang::prelude::*;

#[error_code]
pub enum WickGuardError {
    #[msg("Only the admin can do this")]
    Unauthorized,
    #[msg("New covers are paused")]
    Paused,
    #[msg("Risk parameters are out of range")]
    InvalidParams,
    #[msg("Amount must be above zero")]
    ZeroAmount,
    #[msg("Amount is too small")]
    AmountTooSmall,
    #[msg("The faucet gives at most 1,000 test USDC per call")]
    FaucetLimit,
    #[msg("Not a valid Pyth price update account")]
    InvalidOracleAccount,
    #[msg("The Pyth price update is not fully verified")]
    OracleNotFullyVerified,
    #[msg("The price update is for a different price feed")]
    WrongPriceFeed,
    #[msg("The oracle price is invalid")]
    InvalidOraclePrice,
    #[msg("The oracle price is too old")]
    StalePrice,
    #[msg("The oracle price is too uncertain right now")]
    PriceTooUncertain,
    #[msg("The line must be below the price by at least the minimum distance")]
    LineTooClose,
    #[msg("Cover length is out of range")]
    InvalidDuration,
    #[msg("Payout is above the per-cover limit")]
    PayoutTooLarge,
    #[msg("This cover is too likely to pay out to be sold")]
    CoverTooLikely,
    #[msg("Premium is above your maximum")]
    PremiumAboveMax,
    #[msg("Not enough free money in the vault for this cover")]
    NotEnoughLiquidity,
    #[msg("This cover is not active")]
    CoverNotActive,
    #[msg("The price is not from inside the cover window")]
    PriceOutsideWindow,
    #[msg("The price did not touch the line")]
    PriceAboveLine,
    #[msg("The price exponent changed")]
    ExponentMismatch,
    #[msg("Too early: the cover and its grace period have not ended")]
    TooEarlyToExpire,
    #[msg("Not enough unlocked money in the vault")]
    WithdrawTooLarge,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Covers are sold only at the live Pyth SOL/USD price account")]
    WrongPriceAccount,
}
