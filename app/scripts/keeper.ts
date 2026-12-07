// Keeper: watches the live Pyth SOL/USD price and settles covers.
//  - trigger: when a price inside a cover's window is at or below its line (payout to the owner);
//  - expire:  when a cover ended more than 5 minutes ago without a touch (frees the vault's money).
// Both instructions are permissionless; the keeper key only pays transaction fees.
//   node scripts/keeper.ts
import { fetchCovers } from "../src/lib/chain.ts";
import type { Cover } from "../src/lib/codec.ts";
import { SETTLEMENT_GRACE_SECS, SOL_USD_PRICE_ACCOUNT, TRIGGER_MAX_CONF_BPS, USDC_MINT } from "../src/lib/constants.ts";
import { formatPrice } from "../src/lib/format.ts";
import { createAtaIdempotentIx, expireIx, triggerIx } from "../src/lib/instructions.ts";
import { isPrecise, readPriceAccount } from "../src/lib/pyth.ts";
import type { OraclePrice } from "../src/lib/pyth.ts";
import { connection, loadOrCreateKey, log, send, sleep } from "./common.ts";

const PRICE_POLL_MS = 2_000;
const COVERS_REFRESH_MS = 20_000;

const keeper = loadOrCreateKey("keeper");
log(`keeper ${keeper.publicKey.toBase58()} (pays fees only)`);
const balance = await connection.getBalance(keeper.publicKey);
log(`keeper balance ${(balance / 1e9).toFixed(4)} SOL`);

let covers: Cover[] = [];
let coversAt = 0;
let lastPublish = 0;
const busy = new Set<string>();

async function refreshCovers(): Promise<void> {
  covers = await fetchCovers(connection, { status: "active" });
  coversAt = Date.now();
}

function touches(c: Cover, p: OraclePrice): boolean {
  return (
    p.fullyVerified &&
    p.exponent === c.exponent &&
    p.publishTime > c.startTs &&
    p.publishTime <= c.endTs &&
    p.price <= c.linePrice &&
    isPrecise(p, TRIGGER_MAX_CONF_BPS)
  );
}

async function settle(c: Cover, label: string, run: () => Promise<unknown>): Promise<void> {
  const key = c.address.toBase58();
  if (busy.has(key)) return;
  busy.add(key);
  try {
    await run();
    covers = covers.filter((x) => !x.address.equals(c.address));
  } catch (e) {
    log(`${label} #${c.id} failed: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  } finally {
    busy.delete(key);
  }
}

for (;;) {
  try {
    if (Date.now() - coversAt > COVERS_REFRESH_MS) {
      const before = covers.length;
      await refreshCovers();
      if (covers.length !== before) log(`${covers.length} active cover(s)`);
    }
    const price = readPriceAccount(await connection.getAccountInfo(SOL_USD_PRICE_ACCOUNT, "confirmed"));
    if (price.publishTime !== lastPublish) {
      lastPublish = price.publishTime;
      log(`price ${formatPrice(price.price, price.exponent, 4)} (published ${new Date(price.publishTime * 1000).toISOString().slice(11, 19)})`);
    }
    const now = Math.floor(Date.now() / 1000);
    const jobs: Promise<void>[] = [];
    for (const c of covers) {
      if (touches(c, price)) {
        log(`touch! cover #${c.id} line ${formatPrice(c.linePrice, c.exponent)} price ${formatPrice(price.price, price.exponent)}`);
        jobs.push(
          settle(c, "trigger", () =>
            send(`trigger cover #${c.id}`, [createAtaIdempotentIx(keeper.publicKey, c.owner, USDC_MINT), triggerIx(c.address, c.owner)], keeper),
          ),
        );
      } else if (now > c.endTs + SETTLEMENT_GRACE_SECS + 5) {
        jobs.push(settle(c, "expire", () => send(`expire cover #${c.id}`, [expireIx(c.address)], keeper)));
      }
    }
    await Promise.all(jobs);
  } catch (e) {
    log(`loop error: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
    await sleep(5_000);
  }
  await sleep(PRICE_POLL_MS);
}
