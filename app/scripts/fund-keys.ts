// Creates the keeper and tester keys (if missing) and tops them up with devnet SOL from the admin.
//   node scripts/fund-keys.ts [SOL each, default 0.1]
import { SystemProgram } from "@solana/web3.js";

import { arg, connection, loadKey, loadOrCreateKey, log, send } from "./common.ts";

const admin = loadKey("id");
const target = Math.round(Number(arg(0, "0.1")) * 1e9);
for (const name of ["keeper", "tester"]) {
  const kp = loadOrCreateKey(name);
  const balance = await connection.getBalance(kp.publicKey);
  if (balance < target) {
    const lamports = target - balance;
    await send(
      `send ${(lamports / 1e9).toFixed(3)} SOL to ${name}`,
      [SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: kp.publicKey, lamports })],
      admin,
    );
  }
  log(`${name} ${kp.publicKey.toBase58()} has ${((await connection.getBalance(kp.publicKey)) / 1e9).toFixed(4)} SOL`);
}
log(`admin ${admin.publicKey.toBase58()} has ${((await connection.getBalance(admin.publicKey)) / 1e9).toFixed(4)} SOL`);
