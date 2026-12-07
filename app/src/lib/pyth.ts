// Reads a Pyth `PriceUpdateV2` account, with the same checks as programs/wickguard/src/pyth.rs.
import type { AccountInfo } from "@solana/web3.js";

import { Reader, hasDiscriminator } from "./codec.ts";
import { PYTH_RECEIVERS, SOL_USD_FEED_ID_HEX } from "./constants.ts";

const PRICE_UPDATE_V2 = [0x22, 0xf1, 0x23, 0x63, 0x9d, 0x7e, 0xf4, 0xcd];

export type OraclePrice = {
  price: bigint;
  conf: bigint;
  exponent: number;
  publishTime: number;
  fullyVerified: boolean;
};

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function parsePriceUpdate(data: Uint8Array, feedIdHex = SOL_USD_FEED_ID_HEX): OraclePrice {
  if (!hasDiscriminator(data, PRICE_UPDATE_V2)) throw new Error("not a Pyth price update account");
  const r = new Reader(data, 8);
  r.bytes(32); // write authority
  const level = r.u8();
  if (level === 0) r.u8(); // Partial { num_signatures }
  else if (level !== 1) throw new Error("unknown verification level");
  const feed = hex(r.bytes(32));
  if (feed !== feedIdHex) throw new Error("price update for another feed");
  const price = r.i64();
  const conf = r.u64();
  const exponent = r.i32();
  const publishTime = Number(r.i64());
  return { price, conf, exponent, publishTime, fullyVerified: level === 1 };
}

export function readPriceAccount(info: AccountInfo<Uint8Array> | null): OraclePrice {
  if (!info) throw new Error("price account not found");
  if (!PYTH_RECEIVERS.includes(info.owner.toBase58())) throw new Error("price account not owned by Pyth");
  return parsePriceUpdate(info.data);
}

/** True if the confidence band is at most `maxBps` of the price (as the program checks). */
export function isPrecise(p: OraclePrice, maxBps: bigint): boolean {
  return p.conf * 10_000n <= p.price * maxBps;
}

/** Price as a JS number in USD (display only). */
export function toUsd(value: bigint, exponent: number): number {
  return Number(value) * 10 ** exponent;
}

/** USD number → oracle units (rounded down, so a line is never above what the user typed). */
export function fromUsd(usd: number, exponent: number): bigint {
  return BigInt(Math.floor(usd * 10 ** -exponent + 1e-6));
}
