import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import type { TransactionInstruction } from "@solana/web3.js";
import { useState } from "react";

import { shareValue, sharesForDeposit } from "../lib/chain.ts";
import type { Snapshot } from "../lib/chain.ts";
import { BPS, SHARE_MINT, USDC_MINT } from "../lib/constants.ts";
import { formatAmount, formatPercent, parseAmount } from "../lib/format.ts";
import { createAtaIdempotentIx, depositIx, withdrawIx } from "../lib/instructions.ts";

type Props = {
  snap: Snapshot | null;
  send: (label: string, ixs: TransactionInstruction[], onDone?: () => void) => Promise<boolean>;
  pending: string | null;
  onChange: () => void;
};

export function Underwrite({ snap, send, pending, onChange }: Props) {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [depositText, setDepositText] = useState("500");
  const [withdrawPct, setWithdrawPct] = useState(50);

  const config = snap?.config ?? null;
  const vault = snap?.vaultBalance ?? 0n;
  const supply = snap?.shareSupply ?? 0n;
  const locked = config?.totalLocked ?? 0n;
  const free = vault > locked ? vault - locked : 0n;
  const utilization = vault > 0n ? Number(locked) / Number(vault) : 0;
  const myShares = snap?.user?.shares ?? 0n;
  const myValue = shareValue(myShares, vault, supply);
  const myPart = supply > 0n ? Number(myShares) / Number(supply) : 0;

  const deposit = parseAmount(depositText);
  const newShares = deposit !== null ? sharesForDeposit(deposit, vault, supply) : null;
  const withdrawShares = (myShares * BigInt(withdrawPct)) / 100n;
  const withdrawValue = shareValue(withdrawShares, vault, supply);
  const tooMuch = withdrawValue > free;

  const stats = [
    { label: "Vault (test USDC)", value: formatAmount(vault) },
    { label: "Locked for active covers", value: formatAmount(locked) },
    { label: "Free", value: formatAmount(free) },
    { label: "Utilisation", value: formatPercent(utilization), hint: config ? `cap ${config.params.maxUtilizationBps / 100}%` : "" },
    { label: "Premiums earned", value: formatAmount(config?.totalPremiums ?? 0n) },
    { label: "Paid to traders", value: formatAmount(config?.totalPaid ?? 0n) },
    { label: "Covers sold", value: (config?.coversSold ?? 0n).toString() },
    {
      label: "Paid out / ended",
      value: `${(config?.coversTriggered ?? 0n).toString()} / ${(config?.coversExpired ?? 0n).toString()}`,
    },
  ];

  return (
    <div className="grid-2">
      <section className="card">
        <h2>The vault</h2>
        <p className="muted small">
          Underwriters fund the vault and earn the premiums. Every cover's payout is locked when it is sold, so the vault can always pay every
          active cover in full.
        </p>
        <div className="stats">
          {stats.map((s) => (
            <div key={s.label} className="stat">
              <div className="label">{s.label}</div>
              <div className="value">{s.value}</div>
              {s.hint && <div className="muted small">{s.hint}</div>}
            </div>
          ))}
        </div>
        <div className="meter meter-wide" title="Utilisation" aria-hidden="true">
          <div style={{ width: `${Math.min(100, utilization * 100)}%` }} />
          {config && <span className="meter-cap" style={{ left: `${config.params.maxUtilizationBps / (BPS / 100)}%` }} />}
        </div>
      </section>

      <section className="card">
        <h2>Your position</h2>
        {!publicKey ? (
          <>
            <p className="muted">Connect your wallet to deposit test USDC and earn premiums.</p>
            <button className="btn btn-primary" onClick={() => setVisible(true)}>
              Connect a wallet (devnet)
            </button>
          </>
        ) : (
          <>
            <div className="stats stats-3">
              <div className="stat">
                <div className="label">Your shares</div>
                <div className="value">{formatAmount(myShares)}</div>
              </div>
              <div className="stat">
                <div className="label">Worth now</div>
                <div className="value">{formatAmount(myValue)}</div>
              </div>
              <div className="stat">
                <div className="label">Share of vault</div>
                <div className="value">{formatPercent(myPart)}</div>
              </div>
            </div>

            <label className="field">
              <span>Deposit test USDC (you have {formatAmount(snap?.user?.usdc ?? 0n)})</span>
              <div className="input-row">
                <input inputMode="decimal" value={depositText} onChange={(e) => setDepositText(e.target.value)} />
                <button className="chip" onClick={() => setDepositText(formatAmount(snap?.user?.usdc ?? 0n, 6).replace(/,/g, ""))}>
                  Max
                </button>
              </div>
              {newShares !== null && <span className="muted small">You receive about {formatAmount(newShares)} shares.</span>}
            </label>
            <button
              className="btn btn-primary"
              disabled={!config || deposit === null || deposit === 0n || deposit > (snap?.user?.usdc ?? 0n) || pending !== null}
              onClick={() =>
                deposit &&
                publicKey &&
                send(
                  "Deposit",
                  [createAtaIdempotentIx(publicKey, publicKey, SHARE_MINT), createAtaIdempotentIx(publicKey, publicKey, USDC_MINT), depositIx(publicKey, deposit)],
                  onChange,
                )
              }
            >
              {pending === "Deposit" ? "Confirm in your wallet…" : "Deposit"}
            </button>

            <div className="field">
              <span>Withdraw</span>
              <div className="chips">
                {[25, 50, 100].map((p) => (
                  <button key={p} className={`chip ${withdrawPct === p ? "chip-on" : ""}`} onClick={() => setWithdrawPct(p)}>
                    {p}%
                  </button>
                ))}
              </div>
              <span className="muted small">
                {formatAmount(withdrawShares)} shares ≈ {formatAmount(withdrawValue)} test USDC
                {tooMuch && ` · only ${formatAmount(free)} is free right now (the rest backs active covers)`}
              </span>
            </div>
            <button
              className="btn"
              disabled={!config || withdrawShares === 0n || tooMuch || pending !== null}
              onClick={() => publicKey && send("Withdraw", [withdrawIx(publicKey, withdrawShares)], onChange)}
            >
              {pending === "Withdraw" ? "Confirm in your wallet…" : "Withdraw"}
            </button>
            <p className="muted small risk">
              Risk: if many covers pay out, the vault loses money and so do its shares. Premiums are priced with a deliberately high volatility and a
              margin, but a crash can still cost underwriters. Test money only.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
