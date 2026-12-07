import type { Cover } from "../lib/codec.ts";
import { explorerAddress } from "../lib/constants.ts";
import { formatAmount, formatDuration, formatPercent, formatPrice, shortAddress } from "../lib/format.ts";
import { StatusBadge } from "./MyCovers.tsx";

export function Activity({ covers, now }: { covers: Cover[] | null; now: number }) {
  if (!covers || covers.length === 0) return null;
  return (
    <section className="card">
      <div className="card-head">
        <h2>Latest covers</h2>
        <span className="muted small">All wallets, live from the chain</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Status</th>
              <th>Line</th>
              <th>Below price</th>
              <th>Length</th>
              <th>Payout</th>
              <th>Premium</th>
              <th>Chance</th>
              <th>Owner</th>
            </tr>
          </thead>
          <tbody>
            {covers.slice(0, 12).map((c) => (
              <tr key={c.address.toBase58()}>
                <td>
                  <a href={explorerAddress(c.address)} target="_blank" rel="noreferrer">
                    {c.id.toString()}
                  </a>
                </td>
                <td>
                  <StatusBadge cover={c} now={now} />
                </td>
                <td>{formatPrice(c.linePrice, c.exponent)}</td>
                <td>{formatPercent(Number(c.spotPrice - c.linePrice) / Number(c.spotPrice))}</td>
                <td>{formatDuration(c.endTs - c.startTs)}</td>
                <td>{formatAmount(c.payout)}</td>
                <td>{formatAmount(c.premium)}</td>
                <td>{formatPercent(c.probabilityBps / 10_000)}</td>
                <td className="mono">{shortAddress(c.owner)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
