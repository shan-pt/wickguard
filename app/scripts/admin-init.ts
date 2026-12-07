// Opens the devnet vault (once) and adds starting liquidity. Signs with the admin key "id".
//   node scripts/admin-init.ts [liquidity in test USDC, default 20000]
import { PublicKey } from "@solana/web3.js";

import { fetchSnapshot } from "../src/lib/chain.ts";
import { FAUCET_MAX_PER_CALL, SHARE_MINT, USDC, USDC_MINT } from "../src/lib/constants.ts";
import { formatAmount } from "../src/lib/format.ts";
import { createAtaIdempotentIx, depositIx, faucetIx, initConfigIx } from "../src/lib/instructions.ts";
import { DEVNET_PARAMS, arg, connection, loadKey, log, send } from "./common.ts";

const ADMIN = new PublicKey("2rDTMRVe6qpW28PSCby49YL9CqWtz4PHQdagLAuw9X1d");
const admin = loadKey("id");
if (!admin.publicKey.equals(ADMIN)) throw new Error("the key 'id' is not the program admin");
const liquidity = BigInt(arg(0, "20000")) * USDC;

let snap = await fetchSnapshot(connection, admin.publicKey);
if (!snap.config) {
  await send("init_config", [initConfigIx(admin.publicKey, DEVNET_PARAMS)], admin);
  snap = await fetchSnapshot(connection, admin.publicKey);
} else {
  log("vault already open");
}

if (liquidity > 0n) {
  await send(
    "create admin token accounts",
    [createAtaIdempotentIx(admin.publicKey, admin.publicKey, USDC_MINT), createAtaIdempotentIx(admin.publicKey, admin.publicKey, SHARE_MINT)],
    admin,
  );
  let left = liquidity;
  while (left > 0n) {
    const ixs = [];
    for (let i = 0; i < 8 && left > 0n; i++) {
      const chunk = left < FAUCET_MAX_PER_CALL ? left : FAUCET_MAX_PER_CALL;
      ixs.push(faucetIx(admin.publicKey, chunk));
      left -= chunk;
    }
    await send(`faucet ${ixs.length} x up to 1,000 test USDC`, ixs, admin);
  }
  await send(`deposit ${formatAmount(liquidity, 0)} test USDC`, [depositIx(admin.publicKey, liquidity)], admin);
}

snap = await fetchSnapshot(connection, admin.publicKey);
log(`vault holds ${formatAmount(snap.vaultBalance)} test USDC; admin has ${formatAmount(snap.user?.shares ?? 0n)} shares`);
