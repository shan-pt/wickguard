import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";

import { explorerTx } from "./lib/constants.ts";

type Toast = { id: number; kind: "ok" | "error" | "info"; text: string; signature?: string };
type ToastApi = { push: (t: Omit<Toast, "id">) => void };

const ToastContext = createContext<ToastApi>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.kind === "error" ? 12_000 : 8_000);
  }, []);
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <span>{t.text}</span>
            {t.signature && (
              <a href={explorerTx(t.signature)} target="_blank" rel="noreferrer">
                View on explorer ↗
              </a>
            )}
            <button className="toast-close" aria-label="Close" onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}
