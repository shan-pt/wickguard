// Prints the live state of the devnet vault: price, settings, totals and covers. No keys needed.
//   node scripts/status.ts
import { fetchCovers, fetchSnapshot } from "../src/lib/chain.ts";
import { CONFIG, PROGRAM_ID, SOL_USD_PRICE_ACCOUNT, explorerAddress } from "../src/lib/constants.ts";
import { formatAmount, formatDuration, formatPrice } from "../src/lib/format.ts";
import { connection } from "./common.ts";

const snap = await fetchSnapshot(connection);
const now = Math.floor(Date.now() / 1000);
console.log(`program   ${PROGRAM_ID.toBase58()}  ${explorerAddress(PROGRAM_ID)}`);
const programInfo = await connection.getAccountInfo(PROGRAM_ID);
console.log(`deployed  ${programInfo ? `yes (executable: ${programInfo.executable})` : "NO"}`);
if (snap.price) {
  console.log(
    `price     SOL/USD ${formatPrice(snap.price.price, snap.price.exponent, 4)} ± ${formatPrice(snap.price.conf, snap.price.exponent, 4)}` +
      `  (${now - snap.price.publishTime}s old, ${snap.price.fullyVerified ? "fully verified" : "PARTIAL"})  ${SOL_USD_PRICE_ACCOUNT.toBase58()}`,
  );
} else {
  console.log(`price     unavailable: ${snap.priceError}`);
}
if (!snap.config) {
  console.log(`vault     not opened yet (config ${CONFIG.toBase58()} does not exist)`);
  process.exit(0);
}
const c = snap.config;
const p = c.params;
console.log(`admin     ${c.admin.toBase58()}`);
console.log(
  `settings  sigma ${p.sigmaBps / 100}%  margin ${p.marginBps / 100}%  fee ${p.feeBps / 100}%  min premium ${p.minPremiumBps / 100}%  ` +
    `max chance ${p.maxProbabilityBps / 100}%  min distance ${p.minDistanceBps / 100}%  lag buffer ${p.lagBufferBps / 100}%`,
);
console.log(
  `          price age <= ${p.maxPriceAgeSecs}s  conf <= ${p.maxConfBps / 100}%  length ${formatDuration(p.minDurationSecs)}..${formatDuration(p.maxDurationSecs)}  ` +
    `max payout ${formatAmount(p.maxPayout, 0)}  max utilisation ${p.maxUtilizationBps / 100}%  paused ${p.paused}`,
);
console.log(
  `vault     ${formatAmount(snap.vaultBalance)} test USDC  locked ${formatAmount(c.totalLocked)}  shares ${formatAmount(snap.shareSupply)}`,
);
console.log(
  `totals    premiums ${formatAmount(c.totalPremiums)}  paid ${formatAmount(c.totalPaid)}  covers sold ${c.coversSold}  ` +
    `triggered ${c.coversTriggered}  expired ${c.coversExpired}`,
);
const covers = await fetchCovers(connection);
console.log(`covers    ${covers.length} on chain`);
for (const cv of covers.slice(0, 20)) {
  const left = cv.endTs - now;
  console.log(
    `  #${cv.id} ${cv.status.padEnd(9)} line ${formatPrice(cv.linePrice, cv.exponent)} (spot ${formatPrice(cv.spotPrice, cv.exponent)})  ` +
      `payout ${formatAmount(cv.payout)}  premium ${formatAmount(cv.premium)}  chance ${(cv.probabilityBps / 100).toFixed(2)}%  ` +
      `${cv.status === "active" ? (left > 0 ? `ends in ${formatDuration(left)}` : `ended ${formatDuration(-left)} ago`) : ""}` +
      `${cv.status === "triggered" ? `paid at ${formatPrice(cv.settledPrice, cv.exponent)}` : ""}  owner ${cv.owner.toBase58().slice(0, 6)}…`,
  );
}
