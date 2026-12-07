import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import type { TransactionInstruction } from "@solana/web3.js";
import { useEffect, useMemo, useState } from "react";

import type { Snapshot } from "../lib/chain.ts";
import { BPS } from "../lib/constants.ts";
import { formatAmount, formatDuration, formatPercent, formatPrice, formatTime, parseAmount, parsePrice } from "../lib/format.ts";
import { buyCoverIx, randomNonce } from "../lib/instructions.ts";
import { LAUNCH_PARAMS } from "../lib/params.ts";
import { highestLine, quote } from "../lib/pricing.ts";

const DURATIONS = [
  { secs: 600, label: "10 min" },
  { secs: 3_600, label: "1 hour" },
  { secs: 4 * 3_600, label: "4 hours" },
  { secs: 86_400, label: "1 day" },
  { secs: 3 * 86_400, label: "3 days" },
  { secs: 7 * 86_400, label: "7 days" },
];
const DISTANCES = [2, 5, 10, 15];
const PAYOUTS = [50, 100, 250, 500, 1000];

type Props = {
  snap: Snapshot | null;
  now: number;
  send: (label: string, ixs: TransactionInstruction[], onDone?: () => void) => Promise<boolean>;
  pending: string | null;
  onBought: () => void;
  onFaucet: () => void;
};

export function Protect({ snap, now, send, pending, onBought, onFaucet }: Props) {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const price = snap?.price ?? null;
  const config = snap?.config ?? null;
  // Before the vault is open, preview quotes with the settings it will open with.
  const params = config?.params ?? (snap ? LAUNCH_PARAMS : null);

  const [lineText, setLineText] = useState("");
  const [payoutText, setPayoutText] = useState("100");
  const [duration, setDuration] = useState(86_400);
  const [showHelper, setShowHelper] = useState(false);
  const [entryText, setEntryText] = useState("");
  const [leverageText, setLeverageText] = useState("10");

  // Start with a line 10% below the live price (about where a 10x long is liquidated).
  useEffect(() => {
    if (price && lineText === "") {
      const tenBelow = (price.price * 90n) / 100n;
      setLineText((Number(tenBelow) * 10 ** price.exponent).toFixed(2));
      setEntryText((Number(price.price) * 10 ** price.exponent).toFixed(2));
    }
  }, [price, lineText]);

  const line = price ? parsePrice(lineText, price.exponent) : null;
  const payout = parseAmount(payoutText);
  const maxLine = price && params ? highestLine(price.price, params.minDistanceBps) : null;

  const result = useMemo(() => {
    if (!price || !params || line === null || payout === null || payout === 0n) return null;
    if (maxLine !== null && line > maxLine) return null;
    return quote(params, price.price, line, payout, duration);
  }, [price, params, line, payout, duration, maxLine]);

  const age = price ? now - price.publishTime : 0;
  const premium = result?.ok ? result.quote.premium : null;
  const capacity =
    config && snap && params
      ? (BigInt(params.maxUtilizationBps) * (snap.vaultBalance + (premium ?? 0n))) / BigInt(BPS) - config.totalLocked
      : null;
  const userUsdc = snap?.user?.usdc ?? null;

  const problems: string[] = [];
  if (price && params && line !== null && maxLine !== null && line > maxLine) {
    problems.push(`The line must be at least ${params.minDistanceBps / 100}% below the price: ${formatPrice(maxLine, price.exponent)} or lower.`);
  }
  if (lineText !== "" && line === null) problems.push("Enter the line as a price, for example 55.20.");
  if (payout === null) problems.push("Enter the payout as a number.");
  if (params && payout !== null && payout > params.maxPayout) problems.push(`The payout limit per cover is ${formatAmount(params.maxPayout, 0)} test USDC.`);
  if (capacity !== null && payout !== null && payout > capacity) {
    problems.push(`The vault can back at most ${formatAmount(capacity > 0n ? capacity : 0n, 0)} test USDC of new cover right now.`);
  }
  if (result && !result.ok) problems.push(result.reason);
  if (params && age > params.maxPriceAgeSecs) problems.push(`The Pyth price is ${age}s old (limit ${params.maxPriceAgeSecs}s). Wait for the next update.`);
  if (params?.paused) problems.push("New covers are paused.");
  const needsUsdc = publicKey && premium !== null && (userUsdc ?? 0n) < premium;

  // Helper: liquidation price of an isolated long (estimate).
  const entry = parseFloat(entryText);
  const lev = parseFloat(leverageText);
  const liqEstimate = entry > 0 && lev > 1 ? (entry * (1 - 1 / lev)) / (1 - 0.005) : null;

  const buy = async () => {
    if (!publicKey || !price || line === null || payout === null || premium === null) return;
    const maxPremium = premium + (premium * 3n) / 100n + 10n; // 3% tolerance if the price moves
    await send(
      "Buy cover",
      [buyCoverIx(publicKey, { nonce: randomNonce(), linePrice: line, payout, durationSecs: duration, maxPremium })],
      onBought,
    );
  };

  const distance = price && line !== null && line > 0n ? Number(price.price - line) / Number(price.price) : null;
  const canBuy = publicKey && config && result?.ok && problems.length === 0 && !needsUsdc && pending === null;

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Buy liquidation cover</h2>
        <p className="muted small">You pay a premium now. If SOL/USD touches your line before the cover ends, the payout is sent to your wallet.</p>

        <label className="field">
          <span>Your line (liquidation price), USD</span>
          <div className="input-row">
            <span className="prefix">$</span>
            <input inputMode="decimal" value={lineText} onChange={(e) => setLineText(e.target.value)} placeholder="55.00" />
            {distance !== null && <span className="suffix">{formatPercent(distance)} below</span>}
          </div>
          {price && (
            <div className="chips">
              {DISTANCES.map((d) => (
                <button
                  key={d}
                  className="chip"
                  onClick={() => setLineText(((Number(price.price) * 10 ** price.exponent * (100 - d)) / 100).toFixed(2))}
                >
                  −{d}%
                </button>
              ))}
              <button className="chip chip-link" onClick={() => setShowHelper((s) => !s)}>
                {showHelper ? "Hide helper" : "From my position…"}
              </button>
            </div>
          )}
        </label>

        {showHelper && (
          <div className="helper">
            <div className="helper-row">
              <label>
                Entry price
                <input inputMode="decimal" value={entryText} onChange={(e) => setEntryText(e.target.value)} />
              </label>
              <label>
                Leverage
                <input inputMode="decimal" value={leverageText} onChange={(e) => setLeverageText(e.target.value)} />
              </label>
              <button className="btn btn-small" disabled={liqEstimate === null} onClick={() => liqEstimate && setLineText(liqEstimate.toFixed(2))}>
                Use {liqEstimate ? `$${liqEstimate.toFixed(2)}` : "-"}
              </button>
            </div>
            <p className="muted small">
              Estimate for an isolated long with 0.5% maintenance margin. Your exchange shows the exact liquidation price; use that if it differs.
            </p>
          </div>
        )}

        <label className="field">
          <span>Payout if touched (test USDC)</span>
          <div className="input-row">
            <input inputMode="decimal" value={payoutText} onChange={(e) => setPayoutText(e.target.value)} />
            <span className="suffix">tUSDC</span>
          </div>
          <div className="chips">
            {PAYOUTS.map((p) => (
              <button key={p} className={`chip ${payoutText === String(p) ? "chip-on" : ""}`} onClick={() => setPayoutText(String(p))}>
                {p}
              </button>
            ))}
          </div>
        </label>

        <div className="field">
          <span>Cover length</span>
          <div className="chips">
            {DURATIONS.filter((d) => !params || (d.secs >= params.minDurationSecs && d.secs <= params.maxDurationSecs)).map((d) => (
              <button key={d.secs} className={`chip ${duration === d.secs ? "chip-on" : ""}`} onClick={() => setDuration(d.secs)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card quote">
        <h2>Your quote</h2>
        {!price && <p className="muted">Loading the live price…</p>}
        {price && !config && <p className="muted small">Preview with the launch settings: the vault is not open yet.</p>}
        {price && result?.ok && line !== null && payout !== null && (
          <>
            <div className="quote-main">
              <div>
                <div className="label">Premium</div>
                <div className="big">{formatAmount(result.quote.premium)} <small>tUSDC</small></div>
                <div className="muted small">{formatPercent(Number(result.quote.premium) / Number(payout))} of the payout</div>
              </div>
              <div>
                <div className="label">Chance of a touch (model)</div>
                <div className="big">{formatPercent(result.quote.probability)}</div>
                <div className="meter" aria-hidden="true">
                  <div style={{ width: `${Math.min(100, result.quote.probability * 100)}%` }} />
                </div>
              </div>
            </div>
            <p className="quote-terms">
              If any verified Pyth SOL/USD price at or below <b>{formatPrice(line, price.exponent)}</b> is published before{" "}
              <b>{formatTime(now + duration)}</b> ({formatDuration(duration)} from now), you receive <b>{formatAmount(payout)} test USDC</b>.
              Otherwise the cover ends and the premium stays with the underwriters.
            </p>
          </>
        )}
        {problems.length > 0 && (
          <ul className="problems">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {!publicKey ? (
          <button className="btn btn-primary btn-wide" onClick={() => setVisible(true)}>
            Connect a wallet (devnet)
          </button>
        ) : needsUsdc ? (
          <button className="btn btn-primary btn-wide" onClick={onFaucet} disabled={pending !== null}>
            Get 1,000 test USDC first
          </button>
        ) : (
          <button className="btn btn-primary btn-wide" disabled={!canBuy} onClick={buy}>
            {pending === "Buy cover" ? "Confirm in your wallet…" : premium !== null ? `Buy cover for ${formatAmount(premium)} tUSDC` : "Buy cover"}
          </button>
        )}
        {params && (
          <p className="muted small model-note">
            Priced with {params.sigmaBps / 100}% yearly volatility, +{params.marginBps / 100}% margin and a {params.feeBps / 100}% fee, as if SOL were
            already {params.lagBufferBps / 100}% lower (the oracle can lag). Minimum premium {params.minPremiumBps / 100}%. The payout is locked in the
            vault the moment you buy.
          </p>
        )}
        {snap?.user && snap.user.sol < 5_000_000n && (
          <p className="notice notice-warn small">
            Your wallet has almost no devnet SOL for fees. Get some free at{" "}
            <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
              faucet.solana.com
            </a>
            .
          </p>
        )}
        {capacity !== null && (
          <p className="muted small">Vault capacity for new covers: {formatAmount(capacity > 0n ? capacity : 0n, 0)} test USDC · max {formatAmount(params?.maxPayout ?? 0n, 0)} per cover</p>
        )}
      </section>
    </div>
  );
}
