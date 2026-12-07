// Reading on-chain state with as few RPC calls as possible.
import { Connection, PublicKey } from "@solana/web3.js";
import type { GetProgramAccountsFilter } from "@solana/web3.js";

import {
  COVER_ACCOUNT_SIZE,
  COVER_OWNER_OFFSET,
  COVER_STATUS_OFFSET,
  DISCRIMINATORS,
  base58,
  decodeConfig,
  decodeCover,
  decodeMintSupply,
  decodeTokenAmount,
} from "./codec.ts";
import type { Config, Cover, CoverStatus } from "./codec.ts";
import {
  CONFIG,
  PROGRAM_ID,
  SHARE_MINT,
  SOL_USD_PRICE_ACCOUNT,
  USDC_MINT,
  VAULT,
  associatedTokenAddress,
} from "./constants.ts";
import { readPriceAccount } from "./pyth.ts";
import type { OraclePrice } from "./pyth.ts";

export type Snapshot = {
  slot: number;
  /** null until the vault is opened (init_config). */
  config: Config | null;
  price: OraclePrice | null;
  priceError: string | null;
  vaultBalance: bigint;
  shareSupply: bigint;
  /** Only when a wallet is given. null = the token account does not exist yet. */
  user: { usdc: bigint | null; shares: bigint | null; sol: bigint } | null;
};

/** One RPC call: config, price, vault, share mint and (optionally) the user's balances. */
export async function fetchSnapshot(connection: Connection, wallet?: PublicKey | null): Promise<Snapshot> {
  const keys = [CONFIG, SOL_USD_PRICE_ACCOUNT, VAULT, SHARE_MINT];
  if (wallet) {
    keys.push(associatedTokenAddress(wallet, USDC_MINT), associatedTokenAddress(wallet, SHARE_MINT), wallet);
  }
  const { context, value } = await connection.getMultipleAccountsInfoAndContext(keys, "confirmed");
  const [config, price, vault, shareMint, userUsdc, userShares, userMain] = value;
  let parsedPrice: OraclePrice | null = null;
  let priceError: string | null = null;
  try {
    parsedPrice = readPriceAccount(price ? { ...price, data: new Uint8Array(price.data) } : null);
  } catch (e) {
    priceError = e instanceof Error ? e.message : String(e);
  }
  return {
    slot: context.slot,
    config: config ? decodeConfig(new Uint8Array(config.data)) : null,
    price: parsedPrice,
    priceError,
    vaultBalance: vault ? decodeTokenAmount(new Uint8Array(vault.data)) : 0n,
    shareSupply: shareMint ? decodeMintSupply(new Uint8Array(shareMint.data)) : 0n,
    user: wallet
      ? {
          usdc: userUsdc ? decodeTokenAmount(new Uint8Array(userUsdc.data)) : null,
          shares: userShares ? decodeTokenAmount(new Uint8Array(userShares.data)) : null,
          sol: BigInt(userMain?.lamports ?? 0),
        }
      : null,
  };
}

/** Covers, newest first. Filter by owner and/or status. */
export async function fetchCovers(
  connection: Connection,
  opts: { owner?: PublicKey; status?: CoverStatus } = {},
): Promise<Cover[]> {
  const filters: GetProgramAccountsFilter[] = [
    { dataSize: COVER_ACCOUNT_SIZE },
    { memcmp: { offset: 0, bytes: base58(DISCRIMINATORS.Cover) } },
  ];
  if (opts.owner) filters.push({ memcmp: { offset: COVER_OWNER_OFFSET, bytes: opts.owner.toBase58() } });
  if (opts.status) {
    const index = ["active", "triggered", "expired"].indexOf(opts.status);
    filters.push({ memcmp: { offset: COVER_STATUS_OFFSET, bytes: base58([index]) } });
  }
  const accounts = await connection.getProgramAccounts(PROGRAM_ID, { commitment: "confirmed", filters });
  return accounts
    .map((a) => decodeCover(a.pubkey, new Uint8Array(a.account.data)))
    .sort((a, b) => Number(b.id - a.id));
}

/** Total vault value per share (for display), with the same virtual offsets as the program. */
export function shareValue(shares: bigint, vaultBalance: bigint, shareSupply: bigint): bigint {
  const VIRTUAL = 1_000_000n;
  return (shares * (vaultBalance + VIRTUAL)) / (shareSupply + VIRTUAL);
}

export function sharesForDeposit(amount: bigint, vaultBalance: bigint, shareSupply: bigint): bigint {
  const VIRTUAL = 1_000_000n;
  return (amount * (shareSupply + VIRTUAL)) / (vaultBalance + VIRTUAL);
}
