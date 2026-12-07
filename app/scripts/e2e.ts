// End-to-end run on devnet with the "tester" key: faucet, deposit, withdraw, buy a short cover,
// check that the app's quote equals the premium the program charged, then (with "wait") wait
// for the keeper to settle the cover.
//   node scripts/e2e.ts [wait]
import assert from "node:assert/strict";

import { fetchCovers, fetchSnapshot } from "../src/lib/chain.ts";
import { BPS, SHARE_MINT, USDC, USDC_MINT, coverAddress } from "../src/lib/constants.ts";
import { formatAmount, formatPercent, formatPrice } from "../src/lib/format.ts";
import { buyCoverIx, createAtaIdempotentIx, depositIx, faucetIx, randomNonce, withdrawIx } from "../src/lib/instructions.ts";
import { quote } from "../src/lib/pricing.ts";
import { arg, connection, loadOrCreateKey, log, send, sleep } from "./common.ts";

const tester = loadOrCreateKey("tester");
const me = tester.publicKey;
log(`tester ${me.toBase58()}`);
if ((await connection.getBalance(me)) < 20_000_000) throw new Error("tester needs devnet SOL: run scripts/fund-keys.ts");

// 1. Test USDC from the faucet.
await send(
  "token accounts + faucet 2,000 test USDC",
  [createAtaIdempotentIx(me, me, USDC_MINT), createAtaIdempotentIx(me, me, SHARE_MINT), faucetIx(me, 1_000n * USDC), faucetIx(me, 1_000n * USDC)],
  tester,
);

// 2. Underwrite: deposit 300, withdraw half of the shares.
await send("deposit 300 test USDC", [depositIx(me, 300n * USDC)], tester);
let snap = await fetchSnapshot(connection, me);
const shares = snap.user?.shares ?? 0n;
assert.ok(shares > 0n, "got shares");
await send(`withdraw ${formatAmount(shares / 2n)} shares`, [withdrawIx(me, shares / 2n)], tester);

// 3. Buy a 10-minute cover 1.5% below the live price.
snap = await fetchSnapshot(connection, me);
assert.ok(snap.config && snap.price, "vault open and price readable");
const config = snap.config!;
const price = snap.price!;
const line = (price.price * BigInt(BPS - 150)) / BigInt(BPS);
const payout = 50n * USDC;
const duration = 600;
const q = quote(config.params, price.price, line, payout, duration);
assert.ok(q.ok, q.ok ? "" : q.reason);
const expected = q.ok ? q.quote : null!;
log(
  `quote: SOL ${formatPrice(price.price, price.exponent, 4)}, line ${formatPrice(line, price.exponent, 4)}, 10 min, payout 50 → ` +
    `chance ${formatPercent(expected.probability, 2)}, premium ${formatAmount(expected.premium, 6)}`,
);
const nonce = randomNonce();
const maxPremium = expected.premium + expected.premium / 50n + 10n; // +2% tolerance
await send("buy cover", [buyCoverIx(me, { nonce, linePrice: line, payout, durationSecs: duration, maxPremium })], tester);

// 4. The program priced it from the price it read; the app's formula must give the same premium.
const cover = (await fetchCovers(connection, { owner: me })).find((c) => c.address.equals(coverAddress(me, nonce)));
assert.ok(cover, "cover on chain");
const again = quote(config.params, cover!.spotPrice, cover!.linePrice, cover!.payout, cover!.endTs - cover!.startTs);
assert.ok(again.ok);
const diff = again.ok ? again.quote.premium - cover!.premium : 0n;
log(
  `on chain: cover #${cover!.id} premium ${formatAmount(cover!.premium, 6)}, chance ${cover!.probabilityBps / 100}% ` +
    `(app formula at the same price: ${again.ok ? formatAmount(again.quote.premium, 6) : "-"}, difference ${diff} base units)`,
);
assert.ok(diff >= -1n && diff <= 1n, "app quote matches the program within 1 base unit");
assert.equal(again.ok ? again.quote.probabilityBps : -1, cover!.probabilityBps);

// 5. Optionally wait for the keeper to settle it (expiry needs 10 min + 5 min grace).
if (arg(0, "") === "wait") {
  const deadline = Date.now() + 25 * 60_000;
  for (;;) {
    const c = (await fetchCovers(connection, { owner: me })).find((x) => x.address.equals(cover!.address));
    if (c && c.status !== "active") {
      log(`cover #${c.id} settled by the keeper: ${c.status}${c.status === "triggered" ? ` at ${formatPrice(c.settledPrice, c.exponent)}` : ""}`);
      break;
    }
    if (Date.now() > deadline) throw new Error("the keeper did not settle the cover in 25 minutes");
    await sleep(15_000);
  }
}
log("e2e passed ✓");
