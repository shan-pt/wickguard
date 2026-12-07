import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useEffect, useState } from "react";

import { About } from "./components/About.tsx";
import { Activity } from "./components/Activity.tsx";
import { MyCovers } from "./components/MyCovers.tsx";
import { Protect } from "./components/Protect.tsx";
import { Underwrite } from "./components/Underwrite.tsx";
import { useCovers, useNow, useSendTx, useSnapshot } from "./hooks.ts";
import { FAUCET_MAX_PER_CALL, PROGRAM_ID, USDC_MINT, explorerAddress } from "./lib/constants.ts";
import { formatAmount, formatPrice } from "./lib/format.ts";
import { createAtaIdempotentIx, faucetIx } from "./lib/instructions.ts";
import { LAUNCH_PARAMS } from "./lib/params.ts";

const TABS = [
  { id: "protect", label: "Protect" },
  { id: "covers", label: "My covers" },
  { id: "underwrite", label: "Underwrite" },
  { id: "about", label: "How it works" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function tabFromHash(): TabId {
  const h = window.location.hash.replace("#", "");
  return (TABS.find((t) => t.id === h)?.id ?? "protect") as TabId;
}

export function App() {
  const [tab, setTab] = useState<TabId>(tabFromHash);
  const now = useNow();
  const snapshot = useSnapshot();
  const { publicKey } = useWallet();
  const myCovers = useCovers(publicKey ?? null);
  const allCovers = useCovers(undefined, 30_000);
  const { send, pending } = useSendTx();
  const snap = snapshot.data;
  const price = snap?.price ?? null;
  const age = price ? Math.max(0, now - price.publishTime) : null;

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const refreshAll = () => {
    void snapshot.refresh();
    void myCovers.refresh();
    void allCovers.refresh();
  };

  const faucet = () =>
    publicKey &&
    send(
      "Get 1,000 test USDC",
      [createAtaIdempotentIx(publicKey, publicKey, USDC_MINT), faucetIx(publicKey, FAUCET_MAX_PER_CALL)],
      refreshAll,
    );

  const activeCount = myCovers.data?.filter((c) => c.status === "active").length ?? 0;

  return (
    <div className="page">
      <header className="topbar">
        <a className="brand" href="#protect" onClick={() => setTab("protect")}>
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
            <path d="M16 2 4 7v8c0 7.5 5.1 13.4 12 15 6.9-1.6 12-7.5 12-15V7L16 2z" fill="#14b8a6" />
            <path d="M9 17h4l2-6 3 10 2-4h3" fill="none" stroke="#0b1020" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>WickGuard</span>
        </a>
        <div className="topbar-middle">
          <span className="pill pill-net" title="Solana devnet: test money only, no real value">Devnet · test money</span>
          {price ? (
            <span className={`pill ${age !== null && age > (snap?.config?.params.maxPriceAgeSecs ?? 180) ? "pill-warn" : ""}`} title="Live Pyth SOL/USD price (sponsored feed on Solana)">
              SOL/USD <b>{formatPrice(price.price, price.exponent)}</b> <span className="muted">· Pyth · {age}s ago</span>
            </span>
          ) : (
            <span className="pill pill-warn">{snapshot.error ?? snap?.priceError ?? "Loading price…"}</span>
          )}
        </div>
        <div className="topbar-right">
          {publicKey && snap?.config && (
            <button className="btn btn-ghost" onClick={faucet} disabled={pending !== null}>
              {pending === "Get 1,000 test USDC" ? "Minting…" : "+1,000 test USDC"}
            </button>
          )}
          {publicKey && snap?.user && (
            <span className="balance" title="Your test USDC">
              {formatAmount(snap.user.usdc ?? 0n)} <span className="muted">tUSDC</span>
            </span>
          )}
          <WalletMultiButton />
        </div>
      </header>

      <section className="hero">
        <h1>Get paid when a wick hits your liquidation price.</h1>
        <p>
          Pick the SOL/USD price where your perp position would be liquidated. If a verified Pyth price touches it before your cover
          ends, the payout goes to your wallet automatically, from a fully collateralised vault. No claims process, no one to trust.
        </p>
      </section>

      {!snap?.config && snapshot.data && (
        <div className="notice">
          The vault is not open yet on devnet. It opens as soon as the program is deployed; prices and quotes below are live.
        </div>
      )}
      {snap?.config?.params.paused && <div className="notice notice-warn">New covers are paused by the admin. Claims and withdrawals still work.</div>}

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <a
            key={t.id}
            href={`#${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            className={`tab ${tab === t.id ? "tab-active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === "covers" && activeCount > 0 && <span className="tab-count">{activeCount}</span>}
          </a>
        ))}
      </nav>

      <main>
        {tab === "protect" && (
          <>
            <Protect snap={snap} now={now} send={send} pending={pending} onBought={refreshAll} onFaucet={faucet} />
            <Activity covers={allCovers.data} now={now} />
          </>
        )}
        {tab === "covers" && <MyCovers covers={myCovers.data} snap={snap} now={now} send={send} pending={pending} onChange={refreshAll} />}
        {tab === "underwrite" && <Underwrite snap={snap} send={send} pending={pending} onChange={refreshAll} />}
        {tab === "about" && <About params={snap?.config?.params ?? LAUNCH_PARAMS} />}
      </main>

      <footer className="footer">
        <span>
          Program{" "}
          <a href={explorerAddress(PROGRAM_ID)} target="_blank" rel="noreferrer">
            {PROGRAM_ID.toBase58().slice(0, 8)}…
          </a>{" "}
          on Solana devnet · prices by Pyth · test USDC has no value
        </span>
        <span className="muted">Demo software, not financial advice. Never use a wallet that holds real funds for testing.</span>
      </footer>
    </div>
  );
}
