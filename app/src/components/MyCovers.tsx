import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import type { TransactionInstruction } from "@solana/web3.js";

import type { Snapshot } from "../lib/chain.ts";
import type { Cover } from "../lib/codec.ts";
import { SETTLEMENT_GRACE_SECS, TRIGGER_MAX_CONF_BPS, USDC_MINT, explorerAddress } from "../lib/constants.ts";
import { formatAmount, formatDuration, formatPercent, formatPrice, formatTime } from "../lib/format.ts";
import { createAtaIdempotentIx, expireIx, triggerIx } from "../lib/instructions.ts";
import { isPrecise } from "../lib/pyth.ts";

type Props = {
  covers: Cover[] | null;
  snap: Snapshot | null;
  now: number;
  send: (label: string, ixs: TransactionInstruction[], onDone?: () => void) => Promise<boolean>;
  pending: string | null;
  onChange: () => void;
};

export function StatusBadge({ cover, now }: { cover: Cover; now: number }) {
  if (cover.status === "triggered") return <span className="badge badge-paid">Paid out</span>;
  if (cover.status === "expired") return <span className="badge badge-ended">Ended</span>;
  if (now > cover.endTs) return <span className="badge badge-ended">Settling</span>;
  return <span className="badge badge-active">Active</span>;
}

export function MyCovers({ covers, snap, now, send, pending, onChange }: Props) {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const price = snap?.price ?? null;

  if (!publicKey) {
    return (
      <section className="card empty">
        <h2>My covers</h2>
        <p className="muted">Connect your wallet to see your covers.</p>
        <button className="btn btn-primary" onClick={() => setVisible(true)}>
          Connect a wallet (devnet)
        </button>
      </section>
    );
  }
  if (covers === null) return <section className="card empty muted">Loading your covers…</section>;
  if (covers.length === 0) {
    return (
      <section className="card empty">
        <h2>My covers</h2>
        <p className="muted">No covers yet. Buy one on the Protect tab.</p>
        <a className="btn btn-primary" href="#protect">
          Protect a position
        </a>
      </section>
    );
  }

  const totals = covers.reduce(
    (t, c) => ({
      paid: t.paid + c.premium,
      received: t.received + (c.status === "triggered" ? c.payout : 0n),
    }),
    { paid: 0n, received: 0n },
  );

  return (
    <section className="card">
      <div className="card-head">
        <h2>My covers</h2>
        <span className="muted small">
          Premiums paid {formatAmount(totals.paid)} · payouts received {formatAmount(totals.received)} test USDC
        </span>
      </div>
      <div className="cover-list">
        {covers.map((c) => {
          const active = c.status === "active";
          const touching =
            active &&
            price !== null &&
            price.fullyVerified &&
            price.exponent === c.exponent &&
            price.publishTime > c.startTs &&
            price.publishTime <= c.endTs &&
            price.price <= c.linePrice &&
            isPrecise(price, TRIGGER_MAX_CONF_BPS);
          const canClose = active && now > c.endTs + SETTLEMENT_GRACE_SECS;
          const progress = Math.min(1, Math.max(0, (now - c.startTs) / Math.max(1, c.endTs - c.startTs)));
          const gap = price && active ? Number(price.price - c.linePrice) / Number(price.price) : null;
          return (
            <article key={c.address.toBase58()} className={`cover cover-${c.status}`}>
              <div className="cover-top">
                <div>
                  <StatusBadge cover={c} now={now} /> <span className="muted">#{c.id.toString()}</span>
                </div>
                <a className="muted small" href={explorerAddress(c.address)} target="_blank" rel="noreferrer">
                  account ↗
                </a>
              </div>
              <div className="cover-grid">
                <div>
                  <div className="label">Line</div>
                  <div className="value">{formatPrice(c.linePrice, c.exponent)}</div>
                  <div className="muted small">price was {formatPrice(c.spotPrice, c.exponent)}</div>
                </div>
                <div>
                  <div className="label">Payout</div>
                  <div className="value">{formatAmount(c.payout)}</div>
                  <div className="muted small">premium {formatAmount(c.premium)}</div>
                </div>
                <div>
                  <div className="label">Chance at purchase</div>
                  <div className="value">{formatPercent(c.probabilityBps / 10_000)}</div>
                  <div className="muted small">{gap !== null ? `now ${formatPercent(Math.max(0, gap))} above the line` : " "}</div>
                </div>
                <div>
                  <div className="label">Window</div>
                  <div className="value small">{formatTime(c.startTs)} → {formatTime(c.endTs)}</div>
                  <div className="muted small">
                    {active && now < c.endTs ? `${formatDuration(c.endTs - now)} left` : c.status === "triggered" ? `paid at ${formatPrice(c.settledPrice, c.exponent)}` : "ended"}
                  </div>
                </div>
              </div>
              {active && now < c.endTs && (
                <div className="progress" aria-hidden="true">
                  <div style={{ width: `${progress * 100}%` }} />
                </div>
              )}
              {c.status === "triggered" && (
                <p className="cover-note ok">
                  Pyth published {formatPrice(c.settledPrice, c.exponent)} at {formatTime(c.settledPublishTime)}: the line was touched and{" "}
                  {formatAmount(c.payout)} test USDC was sent to your wallet.
                </p>
              )}
              {(touching || canClose) && (
                <div className="cover-actions">
                  {touching && (
                    <button
                      className="btn btn-primary btn-small"
                      disabled={pending !== null}
                      onClick={() =>
                        send("Claim payout", [createAtaIdempotentIx(publicKey, c.owner, USDC_MINT), triggerIx(c.address, c.owner)], onChange)
                      }
                    >
                      Claim payout now
                    </button>
                  )}
                  {canClose && (
                    <button className="btn btn-small" disabled={pending !== null} onClick={() => send("Close cover", [expireIx(c.address)], onChange)}>
                      Close (no touch)
                    </button>
                  )}
                  <span className="muted small">The keeper bot does this automatically; anyone can.</span>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
