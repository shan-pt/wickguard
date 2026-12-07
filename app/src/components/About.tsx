import type { RiskParams } from "../lib/codec.ts";
import { PROGRAM_ID, SOL_USD_PRICE_ACCOUNT, explorerAddress } from "../lib/constants.ts";

export function About({ params }: { params: RiskParams | null }) {
  const p = params;
  return (
    <div className="about">
      <section className="card">
        <h2>The problem</h2>
        <p>
          Perp traders get liquidated by wicks: a fast drop that touches their liquidation price for seconds, then recovers. The position is gone
          even though the trader was right about the direction. Stop-losses do not help (they sell into the wick), and lowering leverage costs
          returns all the time.
        </p>
        <h2>The product</h2>
        <ol className="steps">
          <li>
            <b>Pick your line.</b> Usually your liquidation price on your perp exchange. It must be at least {p ? p.minDistanceBps / 100 : 1}% below
            the current SOL/USD price.
          </li>
          <li>
            <b>Pick the payout and the length</b> ({p ? `${Math.round(p.minDurationSecs / 60)} minutes` : "10 minutes"} to{" "}
            {p ? `${Math.round(p.maxDurationSecs / 86_400)} days` : "7 days"}).
          </li>
          <li>
            <b>Pay the premium.</b> The program prices it from the live Pyth price and locks the full payout in the vault.
          </li>
          <li>
            <b>If a verified Pyth price at or below your line is published inside your window, you are paid.</b> Anyone can trigger the payout
            (our keeper bot does it automatically, and so can you), and the money always goes to your wallet.
          </li>
        </ol>
      </section>

      <section className="card">
        <h2>How the premium is computed</h2>
        <p>
          The chance that SOL/USD touches a lower line L from price S within time T is, for a random walk with yearly volatility σ (the
          reflection principle):
        </p>
        <pre className="formula">chance = erfc( ln(S / L) / (σ · √T · √2) )</pre>
        <p>
          Premium = payout × max(chance × (1 + margin) + fee, minimum). Current settings:{" "}
          {p
            ? `σ = ${p.sigmaBps / 100}%, margin = ${p.marginBps / 100}%, fee = ${p.feeBps / 100}%, minimum = ${p.minPremiumBps / 100}%, covers likelier than ${p.maxProbabilityBps / 100}% are not sold.`
            : "loading…"}
        </p>
        <p>
          The oracle can lag the market (the sponsored Pyth feed updates after a {p ? p.lagBufferBps / 100 : 0.5}% move or about every 90
          seconds), so the program prices every cover as if SOL were already {p ? p.lagBufferBps / 100 : 0.5}% lower. Real prices have fatter
          tails than this model; the high volatility, the margin and the minimum premium are there for that.
        </p>
      </section>

      <section className="card">
        <h2>Why it is safe to use</h2>
        <ul className="checks">
          <li>
            <b>Fully collateralised.</b> A cover can only be sold if the vault's free money covers its whole payout; the payout is locked until the
            cover settles.
          </li>
          <li>
            <b>Prices come only from Pyth.</b> Covers are sold at the live Pyth SOL/USD account; a trigger needs a fully verified Pyth price from
            inside the cover window with a confidence band of at most 2%. Forged or partially verified price accounts are rejected.
          </li>
          <li>
            <b>Fixed terms.</b> The admin can change risk settings for new covers and pause new sales, but cannot touch the vault's money or change
            the terms of a cover that was already sold. Claims and withdrawals work even when sales are paused.
          </li>
          <li>
            <b>No double payouts, no wrong receiver.</b> A cover pays once, only to its owner's token account.
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>Limits of this demo (honest list)</h2>
        <ul className="checks checks-warn">
          <li>Solana devnet only. The "test USDC" comes from a free faucet and has no value.</li>
          <li>
            The live Pyth account keeps only the latest price. A wick between two updates can be missed unless someone posts that price (any fully
            verified Pyth update from inside the window counts). On mainnet, a keeper would use Pyth's price service for every update.
          </li>
          <li>One market (SOL/USD), long positions only (cover against a drop), one shared vault.</li>
          <li>The program is upgradeable by its deployer on devnet. A production version would lock upgrades behind a multisig and an audit.</li>
        </ul>
        <p className="muted small">
          Program:{" "}
          <a href={explorerAddress(PROGRAM_ID)} target="_blank" rel="noreferrer">
            {PROGRAM_ID.toBase58()}
          </a>
          <br />
          Pyth SOL/USD account:{" "}
          <a href={explorerAddress(SOL_USD_PRICE_ACCOUNT)} target="_blank" rel="noreferrer">
            {SOL_USD_PRICE_ACCOUNT.toBase58()}
          </a>
        </p>
      </section>
    </div>
  );
}
