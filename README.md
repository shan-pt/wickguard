# WickGuard: liquidation cover for perp traders on Solana

**Pick the SOL/USD price where your perp position would be liquidated. If a verified Pyth price touches it
before your cover ends, you get paid automatically, from a fully collateralised on-chain vault.**

- **Live demo (devnet):** https://wickguard-app.vercel.app
- **Video (2:51):** https://youtu.be/oQCAexGs4kQ
- **Technical walkthrough (5:04):** https://youtu.be/DG_nJhQYH1c (the program, Pyth checks, pricing, tests, keeper)
- **Program (devnet):** [`FVkFqapnwVMSJaj8Jq3Xs5VsPcHbPoWtb9uVD4ecGXVP`](https://explorer.solana.com/address/FVkFqapnwVMSJaj8Jq3Xs5VsPcHbPoWtb9uVD4ecGXVP?cluster=devnet)

> Devnet demo with a free "test USDC" token. No real money is involved anywhere.

## The problem

Perp traders are liquidated by **wicks**: a fast drop touches the liquidation price for seconds, then the
price recovers. The position is gone even though the trade idea was right. A stop-loss sells into the same
wick, and lower leverage costs returns all the time. Exchanges know this is real. Synthetix, for example,
added [wick insurance](https://docs.synthetix.io/trading/wick-insurance) to its own perps. But that only
helps on one venue.

## The product

WickGuard is a separate **cover market** that works for a position on any venue:

| Trader (buys cover) | Underwriter (sells cover) |
|---|---|
| 1. Enters the line (their liquidation price), the payout and the length (10 min to 7 days). | Deposits test USDC into the vault and receives vault shares. |
| 2. Pays a premium, priced on chain from the live Pyth price. | Earns every premium. Pays the payouts of covers that are touched. |
| 3. If a fully verified Pyth price **at or below the line** is published inside the window, anyone can trigger the cover and the payout goes to the trader's wallet. | Withdraws any time, except money locked for active covers. |

The payout of every cover is **locked in the vault when the cover is sold**, so the vault can always pay
every active cover in full.

## Why Solana

- **Pyth prices on chain, verified.** Pyth's sponsored SOL/USD account is updated on Solana about every 90 seconds and
  after every 0.5% move. Anyone can post any other fully verified Pyth update. The program checks the Wormhole
  verification level itself.
- **Cheap, fast settlement.** A trigger is one small transaction (a fraction of a cent), so even a
  10-minute cover can settle automatically.
- **Composable.** Covers are plain accounts (`["cover", owner, nonce]`). A perp venue or a wallet could sell
  them next to its order form.

## How it works on chain

```
            buy_cover (premium)                 trigger (any verified Pyth price
  trader ─────────────────────────► vault ───── at or below the line, inside the window)
                                      │                     │
  underwriters ── deposit/withdraw ───┤                     ▼
                                      │              payout to the trader
                                      └── expire (window over + 5 min grace): payout unlocked
```

| Instruction | Who | What it checks |
|---|---|---|
| `init_config` | once | creates the vault, test-USDC mint, share mint; admin is fixed in the program |
| `faucet` | anyone | at most 1,000 test USDC per call (test money only) |
| `deposit` / `withdraw` | underwriters | shares priced with virtual offsets (no inflation attack); withdrawals only from unlocked money |
| `buy_cover` | traders | live Pyth account only; fresh (≤ 180 s), fully verified, confidence ≤ 1%; line at least 1% below the price; chance ≤ 70%; payout ≤ cap; utilisation ≤ 80%; premium ≤ trader's maximum |
| `trigger` | anyone | any fully verified Pyth SOL/USD update; publish time inside the window; price ≤ line; confidence ≤ 2%; pays once, only to the owner's token account |
| `expire` | anyone | window ended more than 5 minutes ago; unlocks the payout |
| `update_config` | admin | new risk settings for **new** covers only; can pause sales (claims and withdrawals keep working) |

## Pricing

The chance that a driftless random walk with yearly volatility σ touches a lower line L from price S within
time T (reflection principle):

```
chance  = erfc( ln(S / L) / (σ · √T · √2) )
premium = payout · max( chance · (1 + margin) + fee, minimum )      (rounded up)
```

| Setting | Devnet value | Why |
|---|---|---|
| σ (yearly volatility) | 80% | above SOL's usual realised volatility: real prices have fat tails |
| margin / fee | +20% / +0.25% | underwriters' edge |
| minimum premium | 0.5% of the payout | |
| lag buffer | 0.5% | the sponsored feed can lag the market by up to 0.5%, so each cover is priced as if SOL were already 0.5% lower. Without this, a buyer watching a faster price source could buy short covers too cheaply. |
| max chance | 70% | near-certain covers are not sold |

Example (SOL at $62, 24 h): a line 10% below costs about **2.2%** of the payout; 5% below costs about 33%.

The web app computes the same quote in TypeScript before you sign, and the end-to-end script checks it against
the premium the program actually charged.

## Security

The program was reviewed for oracle attacks before deployment. Each fix has a test:

- **Forged prices:** a price account must be owned by the Pyth Receiver, carry the `PriceUpdateV2`
  discriminator, be **fully** verified, and have the SOL/USD feed id. Partial verification, other feeds and
  look-alike accounts fail.
- **Old-price trick:** covers can only be bought at the live sponsored account, which Pyth only moves forward
  in time. Otherwise a buyer could post an older, higher verified price after a drop and buy a cover that pays
  at once.
- **No touch before purchase:** the window starts after the price used for pricing, so that price can never
  trigger the cover.
- **Fixed terms:** trigger rules (window, line, 2% confidence limit, 5-minute grace) are fixed in the cover
  and the program. The admin cannot change them for covers already sold and has no access to the vault.
- **No double payout, no wrong receiver, no over-selling:** status checks, owner-bound token account, and a
  utilisation cap with every payout locked.

Tests: 13 unit tests (pricing, Pyth parsing, share maths, the feed address derivation) and **14 end-to-end
tests in LiteSVM**. The end-to-end tests run the compiled program with fake but correctly formatted Pyth
accounts: forged owner, wrong feed, partial verification, stale price, old-price trick, price outside the
window, price above the line, shaky price, payout to a thief, double trigger, over-selling,
withdrawing locked money, admin-only settings, pause.

## Try it (devnet)

1. Install a Solana wallet extension (Solflare or Phantom), create a **test wallet**, and switch it to **Devnet**.
2. Get a little free devnet SOL for fees at [faucet.solana.com](https://faucet.solana.com).
3. Open the demo, connect, press **+1,000 test USDC**, then buy a cover on **Protect**.
4. Watch it on **My covers**. The keeper bot triggers it if SOL/USD touches your line, or closes it after the window.
5. Or deposit on **Underwrite** and earn the premiums.

## Run it yourself

Requirements: Anchor 1.2.2 and Solana CLI 4.1 (or the Docker image `quay.io/ottersec/anchor:v1.2.2`),
Node.js 22+.

```bash
anchor build && cargo test          # program + 27 Rust tests (LiteSVM)

cd app
npm ci                              # exact versions; install scripts are disabled in .npmrc
npm test                            # TypeScript client tests (pricing, layouts, Pyth parsing)
node scripts/check-idl.ts           # client matches the program's IDL
npm run dev                         # web app on http://localhost:5173
node scripts/status.ts              # live devnet state: price, vault, covers
```

Devnet scripts that sign (`admin-init.ts`, `fund-keys.ts`, `keeper.ts`, `e2e.ts`) read devnet-only key files
from `~/.config/solana/` and print only public addresses.

## Repository

```
programs/wickguard/src/       Anchor program
  pricing.rs                  touch probability + premium
  pyth.rs                     PriceUpdateV2 parsing and checks (no extra dependencies)
  instructions/               one file per instruction
programs/wickguard/tests/     LiteSVM end-to-end tests
app/src/lib/                  TypeScript client shared by the web app and the scripts
app/src/components/           React web app (Vite)
app/scripts/                  keeper bot, vault setup, status, end-to-end devnet run
```

## Limits and next steps

- Devnet only; the test USDC has no value. One market (SOL/USD), cover against drops only (long positions).
- The live Pyth account keeps only the latest price, so a wick between two updates can be missed unless someone
  posts that price. On mainnet, the keeper would stream every Pyth update.
- The program is upgradeable by its deployer. A production version would put upgrades behind a multisig and an audit.
- Next: more markets and short-side cover, volatility from Pyth's own data instead of a fixed σ, tranches for
  underwriters, and integration with a perp venue so cover can be added with one click.

## Built with

All of our own code is new and MIT-licensed ([LICENSE](LICENSE)). It builds on these open-source projects:

- [Anchor](https://www.anchor-lang.com/) 1.2.2 (Rust program framework) and the Solana CLI
- [Pyth](https://www.pyth.network/) price feeds: we parse the public `PriceUpdateV2` account format ourselves (`pyth.rs`)
- [LiteSVM](https://github.com/LiteSVM/litesvm) for the end-to-end program tests
- [@solana/web3.js](https://github.com/solana-foundation/solana-web3.js) 1.x and the
  [Solana wallet adapter](https://github.com/anza-xyz/wallet-adapter) for the web app
- [React](https://react.dev/) and [Vite](https://vite.dev/)

Dependency note: `npm audit` reports moderate advisories in `jayson`'s dependencies (`stream-json`, `uuid`),
which `@solana/web3.js` 1.x uses for RPC. We only connect to the public Solana devnet RPC, and the affected
functions are not called. All 408 packages have verified npm registry signatures.
