// Checks that the hand-written client (src/lib) matches the program's IDL: discriminators,
// account order of each instruction, and the cover account layout.
//   node scripts/check-idl.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { DISCRIMINATORS } from "../src/lib/codec.ts";

type IdlIx = { name: string; discriminator: number[]; accounts: { name: string; writable?: boolean; signer?: boolean }[] };
const idl = JSON.parse(readFileSync(new URL("../src/idl/wickguard.json", import.meta.url), "utf8")) as {
  address: string;
  instructions: IdlIx[];
  accounts: { name: string; discriminator: number[] }[];
  types: { name: string; type: { kind: string; fields?: { name: string }[] } }[];
};

const table = DISCRIMINATORS as Record<string, readonly number[]>;
for (const ix of idl.instructions) assert.deepEqual([...table[ix.name]], ix.discriminator, `instruction ${ix.name}`);
for (const acc of idl.accounts) assert.deepEqual([...table[acc.name]], acc.discriminator, `account ${acc.name}`);

const expectedOrder: Record<string, string[]> = {
  init_config: ["payer", "config", "usdc_mint", "share_mint", "vault", "token_program", "system_program"],
  update_config: ["admin", "config"],
  faucet: ["user", "config", "usdc_mint", "user_usdc", "token_program"],
  deposit: ["user", "config", "usdc_mint", "share_mint", "vault", "user_usdc", "user_shares", "token_program"],
  withdraw: ["user", "config", "usdc_mint", "share_mint", "vault", "user_usdc", "user_shares", "token_program"],
  buy_cover: ["buyer", "config", "price_update", "cover", "usdc_mint", "vault", "buyer_usdc", "token_program", "system_program"],
  trigger: ["config", "cover", "price_update", "usdc_mint", "vault", "owner_usdc", "token_program"],
  expire: ["config", "cover"],
};
for (const ix of idl.instructions) {
  assert.deepEqual(ix.accounts.map((a) => a.name), expectedOrder[ix.name], `accounts of ${ix.name}`);
}
const cover = idl.types.find((t) => t.name === "Cover");
assert.deepEqual(cover?.type.fields?.map((f) => f.name), [
  "owner", "nonce", "id", "line_price", "spot_price", "exponent", "payout", "premium", "probability_bps",
  "start_ts", "end_ts", "status", "settled_price", "settled_publish_time", "settled_at", "bump",
]);
const risk = idl.types.find((t) => t.name === "RiskParams");
assert.deepEqual(risk?.type.fields?.map((f) => f.name), [
  "sigma_bps", "margin_bps", "fee_bps", "min_premium_bps", "max_probability_bps", "min_distance_bps", "lag_buffer_bps",
  "max_price_age_secs", "max_conf_bps", "min_duration_secs", "max_duration_secs", "max_payout", "max_utilization_bps", "paused",
]);
console.log(`IDL check passed: ${idl.instructions.length} instructions, ${idl.accounts.length} accounts (program ${idl.address})`);
