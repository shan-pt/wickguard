// Premium quote: the same model as programs/wickguard/src/pricing.rs, so the app can show the price
// before the user signs. The program computes the real premium; the app sends a maximum premium
// with a small tolerance, so the purchase fails safely if the price moved.
import type { RiskParams } from "./codec.ts";
import { BPS, SECONDS_PER_YEAR } from "./constants.ts";

/**
 * Complementary error function. Taylor series below 2, continued fraction above. Relative error
 * well under 1e-10 in the range used here (the program uses libm's erfc; tiny differences only
 * matter for the last unit of a premium, which the tolerance covers).
 */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x < 0) return 2 - erfc(-x);
  if (x === Infinity) return 0;
  if (x < 2) {
    // erf(x) = 2/sqrt(pi) * sum (-1)^n x^(2n+1) / (n! (2n+1))
    const x2 = x * x;
    let term = x;
    let sum = x;
    for (let n = 1; n < 100; n++) {
      term *= -x2 / n;
      const add = term / (2 * n + 1);
      sum += add;
      if (Math.abs(add) <= 1e-17 * Math.abs(sum)) break;
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * sum;
  }
  // erfc(x) = exp(-x^2) / sqrt(pi) / (x + (1/2)/(x + 1/(x + (3/2)/(x + 2/(x + ...)))))
  let t = x;
  for (let n = 120; n >= 1; n--) t = x + n / 2 / t;
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / t;
}

/** Chance (0..1) that a driftless GBM at `spot` touches the lower `line` within `durationSecs`. */
export function touchProbability(
  spot: bigint,
  line: bigint,
  sigmaBps: number,
  durationSecs: number,
): number {
  if (spot <= 0n || line <= 0n || durationSecs <= 0 || sigmaBps === 0) return 0;
  if (line >= spot) return 1;
  const sigma = sigmaBps / BPS;
  const spread = sigma * Math.sqrt(durationSecs / SECONDS_PER_YEAR);
  if (!(spread > 0)) return 0;
  const distance = Math.log(Number(spot) / Number(line));
  const p = erfc(distance / (spread * Math.SQRT2));
  return Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
}

/** The oracle price lowered by the lag buffer (rounded down), as the program prices it. */
export function pricingSpot(oraclePrice: bigint, lagBufferBps: number): bigint {
  const keep = BigInt(Math.max(0, BPS - lagBufferBps));
  return (oraclePrice * keep) / BigInt(BPS);
}

export type Quote = { probabilityBps: number; premium: bigint; probability: number };
export type QuoteResult = { ok: true; quote: Quote } | { ok: false; reason: string };

export function quote(
  params: RiskParams,
  oraclePrice: bigint,
  line: bigint,
  payout: bigint,
  durationSecs: number,
): QuoteResult {
  const spot = pricingSpot(oraclePrice, params.lagBufferBps);
  const p = touchProbability(spot, line, params.sigmaBps, durationSecs);
  const probabilityBps = Math.round(p * BPS);
  if (probabilityBps > params.maxProbabilityBps) {
    return { ok: false, reason: "This cover is too likely to pay out to be sold. Lower the line or shorten it." };
  }
  const margin = 1 + params.marginBps / BPS;
  const fee = params.feeBps / BPS;
  const minRate = params.minPremiumBps / BPS;
  const rate = Math.max(p * margin + fee, minRate);
  const premium = Math.ceil(Number(payout) * rate);
  if (!Number.isFinite(premium) || premium < 1 || premium >= Number(payout)) {
    return { ok: false, reason: "This cover is too likely to pay out to be sold." };
  }
  return { ok: true, quote: { probabilityBps, premium: BigInt(premium), probability: p } };
}

/** The highest line the program accepts for a given oracle price (min distance below it). */
export function highestLine(oraclePrice: bigint, minDistanceBps: number): bigint {
  return (oraclePrice * BigInt(BPS - minDistanceBps)) / BigInt(BPS);
}
