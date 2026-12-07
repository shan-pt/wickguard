// Byte-level encoding of the program's accounts and instructions (Anchor / Borsh layout).
// Layouts come from the program's IDL (src/idl/wickguard.json); `scripts/check-idl.ts` checks
// that the discriminators below still match it.
import { PublicKey } from "@solana/web3.js";

export const DISCRIMINATORS = {
  // accounts
  Config: [155, 12, 170, 224, 30, 250, 204, 130],
  Cover: [104, 157, 160, 193, 104, 133, 228, 74],
  // instructions
  init_config: [23, 235, 115, 232, 168, 96, 1, 231],
  update_config: [29, 158, 252, 191, 10, 83, 219, 99],
  faucet: [0, 98, 59, 30, 144, 142, 113, 12],
  deposit: [242, 35, 198, 137, 82, 225, 242, 182],
  withdraw: [183, 18, 70, 156, 148, 109, 161, 34],
  buy_cover: [43, 59, 234, 123, 199, 21, 0, 167],
  trigger: [215, 172, 161, 36, 115, 157, 116, 147],
  expire: [243, 83, 205, 58, 57, 201, 247, 146],
} as const;

export const COVER_ACCOUNT_SIZE = 138;
export const COVER_OWNER_OFFSET = 8;
export const COVER_STATUS_OFFSET = 112;

export class Writer {
  private bytes: number[] = [];
  raw(data: ArrayLike<number>): this {
    for (let i = 0; i < data.length; i++) this.bytes.push(data[i]);
    return this;
  }
  u8(v: number): this {
    this.bytes.push(v & 0xff);
    return this;
  }
  bool(v: boolean): this {
    return this.u8(v ? 1 : 0);
  }
  u32(v: number): this {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v, true);
    return this.raw(b);
  }
  u64(v: bigint): this {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, v, true);
    return this.raw(b);
  }
  i64(v: bigint): this {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigInt64(0, v, true);
    return this.raw(b);
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

export class Reader {
  private data: Uint8Array;
  private view: DataView;
  offset: number;
  constructor(data: Uint8Array, offset = 0) {
    this.data = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    this.offset = offset;
  }
  private need(n: number): number {
    if (this.offset + n > this.data.length) throw new Error("account data too short");
    const at = this.offset;
    this.offset += n;
    return at;
  }
  bytes(n: number): Uint8Array {
    const at = this.need(n);
    return this.data.slice(at, at + n);
  }
  u8(): number {
    return this.view.getUint8(this.need(1));
  }
  bool(): boolean {
    return this.u8() !== 0;
  }
  i32(): number {
    return this.view.getInt32(this.need(4), true);
  }
  u32(): number {
    return this.view.getUint32(this.need(4), true);
  }
  u64(): bigint {
    return this.view.getBigUint64(this.need(8), true);
  }
  i64(): bigint {
    return this.view.getBigInt64(this.need(8), true);
  }
  pubkey(): PublicKey {
    return new PublicKey(this.bytes(32));
  }
}

export function hasDiscriminator(data: Uint8Array, disc: readonly number[]): boolean {
  return data.length >= 8 && disc.every((b, i) => data[i] === b);
}

// ---- types ----

export type RiskParams = {
  sigmaBps: number;
  marginBps: number;
  feeBps: number;
  minPremiumBps: number;
  maxProbabilityBps: number;
  minDistanceBps: number;
  lagBufferBps: number;
  maxPriceAgeSecs: number;
  maxConfBps: number;
  minDurationSecs: number;
  maxDurationSecs: number;
  maxPayout: bigint;
  maxUtilizationBps: number;
  paused: boolean;
};

export type Config = {
  admin: PublicKey;
  usdcMint: PublicKey;
  shareMint: PublicKey;
  vault: PublicKey;
  feedId: Uint8Array;
  params: RiskParams;
  totalLocked: bigint;
  totalPremiums: bigint;
  totalPaid: bigint;
  coversSold: bigint;
  coversTriggered: bigint;
  coversExpired: bigint;
  bump: number;
};

export type CoverStatus = "active" | "triggered" | "expired";

export type Cover = {
  address: PublicKey;
  owner: PublicKey;
  nonce: bigint;
  id: bigint;
  linePrice: bigint;
  spotPrice: bigint;
  exponent: number;
  payout: bigint;
  premium: bigint;
  probabilityBps: number;
  startTs: number;
  endTs: number;
  status: CoverStatus;
  settledPrice: bigint;
  settledPublishTime: number;
  settledAt: number;
};

const STATUSES: CoverStatus[] = ["active", "triggered", "expired"];

export function writeRiskParams(w: Writer, p: RiskParams): Writer {
  return w
    .u32(p.sigmaBps)
    .u32(p.marginBps)
    .u32(p.feeBps)
    .u32(p.minPremiumBps)
    .u32(p.maxProbabilityBps)
    .u32(p.minDistanceBps)
    .u32(p.lagBufferBps)
    .u32(p.maxPriceAgeSecs)
    .u32(p.maxConfBps)
    .u32(p.minDurationSecs)
    .u32(p.maxDurationSecs)
    .u64(p.maxPayout)
    .u32(p.maxUtilizationBps)
    .bool(p.paused);
}

export function readRiskParams(r: Reader): RiskParams {
  return {
    sigmaBps: r.u32(),
    marginBps: r.u32(),
    feeBps: r.u32(),
    minPremiumBps: r.u32(),
    maxProbabilityBps: r.u32(),
    minDistanceBps: r.u32(),
    lagBufferBps: r.u32(),
    maxPriceAgeSecs: r.u32(),
    maxConfBps: r.u32(),
    minDurationSecs: r.u32(),
    maxDurationSecs: r.u32(),
    maxPayout: r.u64(),
    maxUtilizationBps: r.u32(),
    paused: r.bool(),
  };
}

export function decodeConfig(data: Uint8Array): Config {
  if (!hasDiscriminator(data, DISCRIMINATORS.Config)) throw new Error("not a WickGuard config account");
  const r = new Reader(data, 8);
  return {
    admin: r.pubkey(),
    usdcMint: r.pubkey(),
    shareMint: r.pubkey(),
    vault: r.pubkey(),
    feedId: r.bytes(32),
    params: readRiskParams(r),
    totalLocked: r.u64(),
    totalPremiums: r.u64(),
    totalPaid: r.u64(),
    coversSold: r.u64(),
    coversTriggered: r.u64(),
    coversExpired: r.u64(),
    bump: r.u8(),
  };
}

export function decodeCover(address: PublicKey, data: Uint8Array): Cover {
  if (!hasDiscriminator(data, DISCRIMINATORS.Cover)) throw new Error("not a WickGuard cover account");
  const r = new Reader(data, 8);
  const cover = {
    address,
    owner: r.pubkey(),
    nonce: r.u64(),
    id: r.u64(),
    linePrice: r.i64(),
    spotPrice: r.i64(),
    exponent: r.i32(),
    payout: r.u64(),
    premium: r.u64(),
    probabilityBps: r.u32(),
    startTs: Number(r.i64()),
    endTs: Number(r.i64()),
    status: STATUSES[r.u8()] ?? "expired",
    settledPrice: r.i64(),
    settledPublishTime: Number(r.i64()),
    settledAt: Number(r.i64()),
  };
  return cover;
}

/** SPL token account: amount (u64 at offset 64). */
export function decodeTokenAmount(data: Uint8Array): bigint {
  return new Reader(data, 64).u64();
}

/** SPL mint: supply (u64 at offset 36). */
export function decodeMintSupply(data: Uint8Array): bigint {
  return new Reader(data, 36).u64();
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 (for getProgramAccounts memcmp filters). */
export function base58(bytes: ArrayLike<number>): string {
  let n = 0n;
  for (let i = 0; i < bytes.length; i++) n = n * 256n + BigInt(bytes[i]);
  let out = "";
  while (n > 0n) {
    out = BASE58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out = "1" + out;
  return out;
}
