// Instruction builders for the WickGuard program (account order = the program's IDL).
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import type { AccountMeta } from "@solana/web3.js";

import { DISCRIMINATORS, Writer, writeRiskParams } from "./codec.ts";
import type { RiskParams } from "./codec.ts";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  CONFIG,
  PROGRAM_ID,
  SHARE_MINT,
  SOL_USD_PRICE_ACCOUNT,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  USDC_MINT,
  VAULT,
  associatedTokenAddress,
  coverAddress,
} from "./constants.ts";

const w = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: false });

function ix(keys: AccountMeta[], data: Uint8Array): TransactionInstruction {
  return new TransactionInstruction({ programId: PROGRAM_ID, keys, data: Buffer.from(data) });
}

/** Creates `owner`'s associated token account for `mint` if it does not exist yet. */
export function createAtaIdempotentIx(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      w(payer, true),
      w(associatedTokenAddress(owner, mint)),
      r(owner),
      r(mint),
      r(SYSTEM_PROGRAM_ID),
      r(TOKEN_PROGRAM_ID),
    ],
    data: Buffer.from([1]),
  });
}

export function initConfigIx(payer: PublicKey, params: RiskParams) {
  const data = writeRiskParams(new Writer().raw(DISCRIMINATORS.init_config), params).done();
  return ix(
    [w(payer, true), w(CONFIG), w(USDC_MINT), w(SHARE_MINT), w(VAULT), r(TOKEN_PROGRAM_ID), r(SYSTEM_PROGRAM_ID)],
    data,
  );
}

export function updateConfigIx(admin: PublicKey, params: RiskParams) {
  const data = writeRiskParams(new Writer().raw(DISCRIMINATORS.update_config), params).done();
  return ix([r(admin, true), w(CONFIG)], data);
}

/** Free test USDC (at most 1,000 per call) into the user's associated token account. */
export function faucetIx(user: PublicKey, amount: bigint) {
  return ix(
    [r(user, true), r(CONFIG), w(USDC_MINT), w(associatedTokenAddress(user, USDC_MINT)), r(TOKEN_PROGRAM_ID)],
    new Writer().raw(DISCRIMINATORS.faucet).u64(amount).done(),
  );
}

function vaultKeys(user: PublicKey): AccountMeta[] {
  return [
    r(user, true),
    r(CONFIG),
    r(USDC_MINT),
    w(SHARE_MINT),
    w(VAULT),
    w(associatedTokenAddress(user, USDC_MINT)),
    w(associatedTokenAddress(user, SHARE_MINT)),
    r(TOKEN_PROGRAM_ID),
  ];
}

export function depositIx(user: PublicKey, amount: bigint) {
  return ix(vaultKeys(user), new Writer().raw(DISCRIMINATORS.deposit).u64(amount).done());
}

export function withdrawIx(user: PublicKey, shares: bigint) {
  return ix(vaultKeys(user), new Writer().raw(DISCRIMINATORS.withdraw).u64(shares).done());
}

export type BuyCoverArgs = {
  nonce: bigint;
  linePrice: bigint;
  payout: bigint;
  durationSecs: number;
  maxPremium: bigint;
};

export function buyCoverIx(buyer: PublicKey, a: BuyCoverArgs) {
  const data = new Writer()
    .raw(DISCRIMINATORS.buy_cover)
    .u64(a.nonce)
    .i64(a.linePrice)
    .u64(a.payout)
    .u32(a.durationSecs)
    .u64(a.maxPremium)
    .done();
  return ix(
    [
      w(buyer, true),
      w(CONFIG),
      r(SOL_USD_PRICE_ACCOUNT),
      w(coverAddress(buyer, a.nonce)),
      r(USDC_MINT),
      w(VAULT),
      w(associatedTokenAddress(buyer, USDC_MINT)),
      r(TOKEN_PROGRAM_ID),
      r(SYSTEM_PROGRAM_ID),
    ],
    data,
  );
}

/** Pays out `cover` to its owner, using the price in `priceAccount` (default: the live feed). */
export function triggerIx(cover: PublicKey, owner: PublicKey, priceAccount = SOL_USD_PRICE_ACCOUNT) {
  return ix(
    [
      w(CONFIG),
      w(cover),
      r(priceAccount),
      r(USDC_MINT),
      w(VAULT),
      w(associatedTokenAddress(owner, USDC_MINT)),
      r(TOKEN_PROGRAM_ID),
    ],
    new Writer().raw(DISCRIMINATORS.trigger).done(),
  );
}

export function expireIx(cover: PublicKey) {
  return ix([w(CONFIG), w(cover)], new Writer().raw(DISCRIMINATORS.expire).done());
}

/** A random u64 to make each cover address unique. */
export function randomNonce(): bigint {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return new DataView(b.buffer).getBigUint64(0, true);
}
