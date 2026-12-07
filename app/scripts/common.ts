// Shared helpers for the devnet scripts. Run them inside the Docker image with the keys volume:
//   node scripts/<name>.ts
// Keys are devnet-only files in the Docker volume; scripts print public addresses only.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { Connection, Keypair, Transaction } from "@solana/web3.js";
import type { Signer, TransactionInstruction } from "@solana/web3.js";

import { DEFAULT_RPC_URL, explorerTx } from "../src/lib/constants.ts";
import { LAUNCH_PARAMS } from "../src/lib/params.ts";

export const connection = new Connection(process.env.RPC_URL ?? DEFAULT_RPC_URL, "confirmed");
const KEY_DIR = process.env.KEY_DIR ?? "/root/.config/solana";

/** Risk settings used to open the devnet vault (see README: "Risk settings"). */
export const DEVNET_PARAMS = LAUNCH_PARAMS;

export function log(...args: unknown[]): void {
  console.log(new Date().toISOString().slice(0, 19).replace("T", " "), ...args);
}

function keyPath(name: string): string {
  return `${KEY_DIR}/${name}.json`;
}

/** Loads a devnet-only key from the keys volume. Never prints the secret. */
export function loadKey(name: string): Keypair {
  const path = keyPath(name);
  if (!existsSync(path)) throw new Error(`key "${name}" not found in ${KEY_DIR} (run inside Docker with the keys volume)`);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
}

/** Loads a key, creating it first if needed (file mode 600). Prints only the public address. */
export function loadOrCreateKey(name: string): Keypair {
  const path = keyPath(name);
  if (!existsSync(path)) {
    const kp = Keypair.generate();
    writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    log(`created devnet key "${name}": ${kp.publicKey.toBase58()}`);
    return kp;
  }
  return loadKey(name);
}

/** Signs, sends and confirms one transaction. Throws with the program logs on failure. */
export async function send(
  label: string,
  ixs: TransactionInstruction[],
  payer: Keypair,
  extraSigners: Signer[] = [],
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
  tx.sign(payer, ...extraSigners);
  let signature: string;
  try {
    signature = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
  } catch (e) {
    const logs = (e as { logs?: string[] }).logs;
    throw new Error(`${label} failed in simulation: ${e instanceof Error ? e.message : String(e)}${logs ? `\n  ${logs.join("\n  ")}` : ""}`);
  }
  const result = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (result.value.err) throw new Error(`${label} failed: ${JSON.stringify(result.value.err)} ${explorerTx(signature)}`);
  log(`${label} ✓ ${explorerTx(signature)}`);
  return signature;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function arg(index: number, fallback: string): string {
  return process.argv[2 + index] ?? fallback;
}
