import "./polyfills.ts";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./styles.css";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.tsx";
import { DEFAULT_RPC_URL } from "./lib/constants.ts";
import { ToastProvider } from "./toasts.tsx";

const endpoint = (import.meta.env.VITE_RPC_URL as string | undefined) ?? DEFAULT_RPC_URL;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
      {/* Wallets that support the Wallet Standard (Solflare, Phantom, Backpack, ...) are detected automatically. */}
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  </StrictMode>,
);
