// Risk settings the devnet vault is opened with (scripts/admin-init.ts). The app also uses them to
// preview quotes before the vault is open; once it is, the on-chain settings are used.
import type { RiskParams } from "./codec.ts";
import { USDC } from "./constants.ts";

export const LAUNCH_PARAMS: RiskParams = {
  sigmaBps: 8_000, // 80% yearly volatility (SOL's realised volatility is usually lower)
  marginBps: 2_000, // +20% on top of the modelled fair price
  feeBps: 25, // +0.25% of the payout
  minPremiumBps: 50, // premium is at least 0.5% of the payout
  maxProbabilityBps: 7_000, // covers likelier than 70% are not sold
  minDistanceBps: 100, // the line must be at least 1% below the price
  lagBufferBps: 50, // the feed may lag the market by up to 0.5%
  maxPriceAgeSecs: 180, // the sponsored feed updates at least every ~90 s
  maxConfBps: 100, // Pyth confidence band at most 1% of the price when buying
  minDurationSecs: 600, // 10 minutes
  maxDurationSecs: 7 * 86_400, // 7 days
  maxPayout: 1_000n * USDC, // 1,000 test USDC per cover
  maxUtilizationBps: 8_000, // at most 80% of the vault can back active covers
  paused: false,
};
