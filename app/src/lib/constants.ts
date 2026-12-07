// Addresses and numbers shared by the web app and the devnet scripts. They mirror
// programs/wickguard/src/constants.rs.
import { PublicKey } from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey("FVkFqapnwVMSJaj8Jq3Xs5VsPcHbPoWtb9uVD4ecGXVP");
export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);
export const SYSTEM_PROGRAM_ID = new PublicKey("11111111111111111111111111111111");

/** The live Pyth SOL/USD price account (a sponsored feed that Pyth keeps up to date). */
export const SOL_USD_PRICE_ACCOUNT = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
/** Pyth Receiver programs: price update accounts must be owned by one of them. */
export const PYTH_RECEIVERS = [
  "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ",
  "rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp",
];
export const SOL_USD_FEED_ID_HEX =
  "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

export const DEFAULT_RPC_URL = "https://api.devnet.solana.com";
export const EXPLORER = "https://explorer.solana.com";
export const CLUSTER_QUERY = "?cluster=devnet";

export const TOKEN_DECIMALS = 6;
/** One test USDC in base units. */
export const USDC = 1_000_000n;
export const FAUCET_MAX_PER_CALL = 1_000n * USDC;
export const SETTLEMENT_GRACE_SECS = 300;
export const TRIGGER_MAX_CONF_BPS = 200n;
export const BPS = 10_000;
export const SECONDS_PER_YEAR = 31_536_000;

const text = new TextEncoder();
export const SEEDS = {
  config: text.encode("config"),
  testUsdc: text.encode("test_usdc"),
  shares: text.encode("shares"),
  vault: text.encode("vault"),
  cover: text.encode("cover"),
};

export function pda(...seeds: Uint8Array[]): PublicKey {
  return PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
}

export const CONFIG = pda(SEEDS.config);
export const USDC_MINT = pda(SEEDS.testUsdc);
export const SHARE_MINT = pda(SEEDS.shares);
export const VAULT = pda(SEEDS.vault);

export function u64Bytes(value: bigint): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, value, true);
  return out;
}

export function coverAddress(owner: PublicKey, nonce: bigint): PublicKey {
  return pda(SEEDS.cover, owner.toBytes(), u64Bytes(nonce));
}

export function associatedTokenAddress(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBytes(), TOKEN_PROGRAM_ID.toBytes(), mint.toBytes()],
    ASSOCIATED_TOKEN_PROGRAM_ID,
  )[0];
}

export function explorerTx(signature: string): string {
  return `${EXPLORER}/tx/${signature}${CLUSTER_QUERY}`;
}

export function explorerAddress(address: PublicKey | string): string {
  return `${EXPLORER}/address/${address.toString()}${CLUSTER_QUERY}`;
}
