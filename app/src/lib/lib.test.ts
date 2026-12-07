// Unit tests for the shared library: run with `npm test` (Node's built-in test runner).
import assert from "node:assert/strict";
import { test } from "node:test";

import { PublicKey } from "@solana/web3.js";

import { DISCRIMINATORS, Reader, Writer, base58, decodeCover, readRiskParams, writeRiskParams } from "./codec.ts";
import type { RiskParams } from "./codec.ts";
import { CONFIG, PROGRAM_ID, SOL_USD_PRICE_ACCOUNT, USDC_MINT, coverAddress } from "./constants.ts";
import { formatAmount, formatPrice, parseAmount, parsePrice } from "./format.ts";
import { erfc, pricingSpot, quote, touchProbability } from "./pricing.ts";
import { isPrecise, parsePriceUpdate } from "./pyth.ts";

const DAY = 86_400;

const params: RiskParams = {
  sigmaBps: 8_000,
  marginBps: 2_000,
  feeBps: 25,
  minPremiumBps: 50,
  maxProbabilityBps: 9_000,
  minDistanceBps: 100,
  lagBufferBps: 0,
  maxPriceAgeSecs: 180,
  maxConfBps: 100,
  minDurationSecs: 600,
  maxDurationSecs: 7 * DAY,
  maxPayout: 10_000_000_000n,
  maxUtilizationBps: 8_000,
  paused: false,
};

test("erfc matches reference values", () => {
  const cases: [number, number][] = [
    [0, 1],
    [0.1, 0.8875370839817152],
    [0.5, 0.4795001221869535],
    [1, 0.15729920705028513],
    [1.5, 0.033894853524689274],
    [2, 0.004677734981047266],
    [2.5, 0.0004069520174449590],
    [3, 2.209049699858544e-5],
    [4, 1.541725790028002e-8],
    [-1, 1.8427007929497148],
  ];
  for (const [x, want] of cases) {
    const got = erfc(x);
    assert.ok(Math.abs(got - want) <= 1e-12 * Math.max(1e-300, Math.abs(want)) + 1e-16, `erfc(${x}) = ${got}, want ${want}`);
  }
});

test("same numbers as the program's pricing tests", () => {
  // Rust: ten_percent_line_one_day_is_about_1_2_percent
  const p10 = touchProbability(100_0000_0000n, 90_0000_0000n, 8_000, DAY);
  assert.ok(Math.abs(p10 - 0.01187) < 0.0005, `p = ${p10}`);
  // Rust: one_percent_line_one_day_is_likely
  const p1 = touchProbability(100_0000_0000n, 99_0000_0000n, 8_000, DAY);
  assert.ok(Math.abs(p1 - 0.8103) < 0.001, `p = ${p1}`);
  // Rust: premium_matches_formula_and_rounds_up
  const q = quote(params, 100_0000_0000n, 90_0000_0000n, 100_000_000n, DAY);
  assert.ok(q.ok);
  if (q.ok) {
    assert.ok(q.quote.premium > 1_660_000n && q.quote.premium < 1_690_000n, `premium = ${q.quote.premium}`);
    assert.ok(q.quote.probabilityBps >= 115 && q.quote.probabilityBps <= 122);
  }
  // Rust: minimum_premium_applies_to_unlikely_covers
  const low = quote(params, 100_0000_0000n, 70_0000_0000n, 100_000_000n, 600);
  assert.ok(low.ok && low.quote.premium === 500_000n);
  // Rust: lag_buffer_prices_as_if_the_market_already_moved
  assert.equal(pricingSpot(100_0000_0000n, 50), 99_5000_0000n);
  const short = quote({ ...params, lagBufferBps: 50 }, 100_0000_0000n, 99_0000_0000n, 100_000_000n, 600);
  assert.ok(short.ok && short.quote.probabilityBps >= 1_400 && short.quote.probabilityBps <= 1_600);
  // Too likely
  const likely = quote({ ...params, maxProbabilityBps: 5_000 }, 100_0000_0000n, 99_0000_0000n, 100_000_000n, DAY);
  assert.equal(likely.ok, false);
});

test("risk params round-trip through the byte layout", () => {
  const bytes = writeRiskParams(new Writer(), params).done();
  assert.equal(bytes.length, 11 * 4 + 8 + 4 + 1);
  assert.deepEqual(readRiskParams(new Reader(bytes)), params);
});

test("cover decoding", () => {
  const owner = PublicKey.unique();
  const w = new Writer()
    .raw(DISCRIMINATORS.Cover)
    .raw(owner.toBytes())
    .u64(7n)
    .u64(3n)
    .i64(58_0000_0000n)
    .i64(62_0000_0000n)
    .raw(new Uint8Array(new Int32Array([-8]).buffer))
    .u64(100_000_000n)
    .u64(13_000_000n)
    .u32(1_100)
    .i64(1_000n)
    .i64(87_400n)
    .u8(1)
    .i64(57_9000_0000n)
    .i64(5_000n)
    .i64(5_010n)
    .u8(254);
  const data = w.done();
  assert.equal(data.length, 138);
  const c = decodeCover(PublicKey.default, data);
  assert.equal(c.owner.toBase58(), owner.toBase58());
  assert.equal(c.exponent, -8);
  assert.equal(c.status, "triggered");
  assert.equal(c.settledPrice, 57_9000_0000n);
  assert.equal(c.endTs, 87_400);
});

test("pyth price update parsing", () => {
  const feed = Uint8Array.from(Buffer.from("ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", "hex"));
  const data = new Writer()
    .raw([0x22, 0xf1, 0x23, 0x63, 0x9d, 0x7e, 0xf4, 0xcd])
    .raw(new Uint8Array(32))
    .u8(1)
    .raw(feed)
    .i64(6_236_780_000n)
    .u64(1_570_000n)
    .raw(new Uint8Array(new Int32Array([-8]).buffer))
    .i64(1_765_040_601n)
    .done();
  const p = parsePriceUpdate(data);
  assert.equal(p.price, 6_236_780_000n);
  assert.equal(p.publishTime, 1_765_040_601);
  assert.ok(p.fullyVerified);
  assert.ok(isPrecise(p, 100n));
});

test("addresses and base58", () => {
  assert.equal(base58([0]), "1");
  assert.equal(base58(SOL_USD_PRICE_ACCOUNT.toBytes()), SOL_USD_PRICE_ACCOUNT.toBase58());
  assert.equal(PROGRAM_ID.toBase58(), "FVkFqapnwVMSJaj8Jq3Xs5VsPcHbPoWtb9uVD4ecGXVP");
  assert.notEqual(CONFIG.toBase58(), USDC_MINT.toBase58());
  assert.notEqual(coverAddress(PublicKey.default, 1n).toBase58(), coverAddress(PublicKey.default, 2n).toBase58());
});

test("amount and price parsing", () => {
  assert.equal(parseAmount("1,000.5"), 1_000_500_000n);
  assert.equal(parseAmount("0.0000001"), null);
  assert.equal(parseAmount("abc"), null);
  assert.equal(parsePrice("$61.38", -8), 6_138_000_000n);
  assert.equal(parsePrice("61.123456789", -8), 6_112_345_678n);
  assert.equal(formatAmount(1_234_567_890n), "1,234.56");
  assert.equal(formatPrice(6_138_000_000n, -8), "$61.38");
});
