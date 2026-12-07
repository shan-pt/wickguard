use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

#[constant]
pub const TEST_USDC_SEED: &[u8] = b"test_usdc";

#[constant]
pub const SHARE_MINT_SEED: &[u8] = b"shares";

#[constant]
pub const VAULT_SEED: &[u8] = b"vault";

#[constant]
pub const COVER_SEED: &[u8] = b"cover";

/// Test USDC and vault shares both use 6 decimals, like USDC.
#[constant]
pub const TOKEN_DECIMALS: u8 = 6;

/// The faucet gives at most 1,000 test USDC per call. Test money only: it has no value.
#[constant]
pub const FAUCET_MAX_PER_CALL: u64 = 1_000_000_000;

/// After a cover ends, a price proof from inside its window can still trigger it during this time.
#[constant]
pub const SETTLEMENT_GRACE_SECS: i64 = 300;

/// Pyth price feed id of SOL/USD (the same on every network).
pub const SOL_USD_FEED_ID: [u8; 32] = [
    0xef, 0x0d, 0x8b, 0x6f, 0xda, 0x2c, 0xeb, 0xa4, 0x1d, 0xa1, 0x5d, 0x40, 0x95, 0xd1, 0xda, 0x39,
    0x2a, 0x0d, 0x2f, 0x8e, 0xd0, 0xc6, 0xc7, 0xbc, 0x0f, 0x4c, 0xfa, 0xc8, 0xc2, 0x80, 0xb5, 0x6d,
];

/// The only key that may change risk parameters: the devnet deployer of this program.
pub const ADMIN: Pubkey = pubkey!("2rDTMRVe6qpW28PSCby49YL9CqWtz4PHQdagLAuw9X1d");

/// Pyth Receiver programs ("Pyth Core" and "Pyth Core Compatible"). A price update account must be
/// owned by one of them. Same addresses on mainnet and devnet.
pub const PYTH_RECEIVER_CORE: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
pub const PYTH_RECEIVER_COMPAT: Pubkey = pubkey!("rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp");

/// Pyth push oracle: the program that keeps the sponsored price feed accounts up to date.
pub const PYTH_PUSH_ORACLE: Pubkey = pubkey!("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

/// The sponsored SOL/USD price feed account (PDA of the push oracle: shard 0 + feed id). Covers are
/// only sold at its price. The push oracle only moves it forward in time, so a buyer cannot choose
/// an older, higher price after the market has already fallen.
pub const SOL_USD_PRICE_ACCOUNT: Pubkey = pubkey!("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");

/// A price can trigger a cover only if its confidence band is at most 2% of the price, so a broken
/// price cannot cause a payout. Fixed in the program (not an admin setting), so the terms of a
/// cover cannot change after it is sold.
#[constant]
pub const TRIGGER_MAX_CONF_BPS: u64 = 200;

/// 100% in basis points.
pub const BPS: u64 = 10_000;

pub const SECONDS_PER_YEAR: f64 = 31_536_000.0;

/// Virtual shares and assets protect the first underwriter against share-price manipulation.
pub const VIRTUAL_SHARES: u128 = 1_000_000;
pub const VIRTUAL_ASSETS: u128 = 1_000_000;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sol_usd_price_account_is_the_push_oracle_feed_for_shard_0() {
        let (address, _) = Pubkey::find_program_address(
            &[&0u16.to_le_bytes(), &SOL_USD_FEED_ID],
            &PYTH_PUSH_ORACLE,
        );
        assert_eq!(address, SOL_USD_PRICE_ACCOUNT);
    }
}
