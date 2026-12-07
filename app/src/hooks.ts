import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import type { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { useCallback, useEffect, useRef, useState } from "react";

import { fetchCovers, fetchSnapshot } from "./lib/chain.ts";
import type { Snapshot } from "./lib/chain.ts";
import type { Cover } from "./lib/codec.ts";
import { explainError } from "./lib/errors.ts";
import { useToast } from "./toasts.tsx";

/** Current unix time in seconds, ticking every second. */
export function useNow(): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function usePolling<T>(load: () => Promise<T>, everyMs: number, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const refresh = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setError(null);
    } catch (e) {
      setError(explainError(e));
    }
  }, []);
  useEffect(() => {
    let stopped = false;
    void refresh();
    const t = setInterval(() => {
      if (!stopped && document.visibilityState === "visible") void refresh();
    }, everyMs);
    return () => {
      stopped = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, refresh };
}

/** Vault, price and the wallet's balances (one RPC call every 5 s). */
export function useSnapshot() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  return usePolling<Snapshot>(() => fetchSnapshot(connection, publicKey), 5_000, [connection, publicKey?.toBase58()]);
}

export function useCovers(owner?: PublicKey | null, everyMs = 15_000) {
  const { connection } = useConnection();
  return usePolling<Cover[]>(
    () => (owner === null ? Promise.resolve([]) : fetchCovers(connection, owner ? { owner } : {})),
    everyMs,
    [connection, owner === null ? "none" : owner?.toBase58() ?? "all"],
  );
}

/**
 * Simulates, then asks the wallet to sign and send, then waits for confirmation.
 * Simulation first means program errors are shown in plain words before the wallet opens.
 */
export function useSendTx() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);

  const send = useCallback(
    async (label: string, ixs: TransactionInstruction[], onDone?: () => void): Promise<boolean> => {
      if (!publicKey) {
        toast.push({ kind: "error", text: "Connect your wallet first." });
        return false;
      }
      setPending(label);
      try {
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          const err = new Error(JSON.stringify(sim.value.err)) as Error & { logs?: string[] };
          err.logs = sim.value.logs ?? [];
          throw err;
        }
        const signature = await sendTransaction(tx, connection);
        const result = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
        if (result.value.err) throw new Error(JSON.stringify(result.value.err));
        toast.push({ kind: "ok", text: `${label}: done.`, signature });
        onDone?.();
        return true;
      } catch (e) {
        toast.push({ kind: "error", text: `${label}: ${explainError(e)}` });
        return false;
      } finally {
        setPending(null);
      }
    },
    [connection, publicKey, sendTransaction, toast],
  );
  return { send, pending };
}
