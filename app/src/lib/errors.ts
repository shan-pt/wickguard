// Friendly messages for program errors (codes 6000+ in the program's error enum) and common
// wallet/RPC failures.
const PROGRAM_ERRORS: Record<number, string> = {
  6000: "Only the admin can do this.",
  6001: "New covers are paused right now.",
  6002: "Risk settings are out of range.",
  6003: "The amount must be above zero.",
  6004: "The amount is too small.",
  6005: "The faucet gives at most 1,000 test USDC per request.",
  6006: "That is not a valid Pyth price account.",
  6007: "The Pyth price is not fully verified.",
  6008: "The price is for a different feed.",
  6009: "The oracle price is invalid.",
  6010: "The Pyth price is too old right now. Wait for the next update (about 1 to 2 minutes) and try again.",
  6011: "The Pyth price is too uncertain right now. Try again shortly.",
  6012: "Your line must be at least 1% below the current price.",
  6013: "Cover length is out of range.",
  6014: "Payout is above the per-cover limit.",
  6015: "This cover is too likely to pay out to be sold. Lower the line or shorten it.",
  6016: "The price moved and the premium went above your maximum. Check the new quote and try again.",
  6017: "The vault does not have enough free money for this cover. Try a smaller payout.",
  6018: "This cover is already settled.",
  6019: "That price is not from inside the cover window.",
  6020: "The price has not touched the line.",
  6021: "The price format changed.",
  6022: "Too early: the cover and its 5-minute grace period have not ended.",
  6023: "Not enough unlocked money in the vault. Some of it backs active covers; try a smaller amount.",
  6024: "Math overflow.",
  6025: "Covers can only be bought at the live Pyth SOL/USD price.",
};

export function explainError(e: unknown): string {
  const text = e instanceof Error ? `${e.message} ${(e as { logs?: string[] }).logs?.join(" ") ?? ""}` : String(e);
  const custom = text.match(/"Custom":\s*(\d+)/) ?? text.match(/custom program error: 0x([0-9a-f]+)/i);
  if (custom) {
    const code = custom[0].includes("0x") ? parseInt(custom[1], 16) : Number(custom[1]);
    if (PROGRAM_ERRORS[code]) return PROGRAM_ERRORS[code];
  }
  const anchorCode = text.match(/Error Number: (\d+)/);
  if (anchorCode && PROGRAM_ERRORS[Number(anchorCode[1])]) return PROGRAM_ERRORS[Number(anchorCode[1])];
  if (/User rejected|rejected the request|Transaction cancelled/i.test(text)) return "You cancelled the transaction.";
  if (/insufficient lamports|insufficient funds for fee|Attempt to debit an account but found no record/i.test(text)) {
    return "Your wallet needs a little devnet SOL for fees. Get some free at faucet.solana.com.";
  }
  if (/insufficient funds/i.test(text)) return "Not enough test USDC. Use the faucet first.";
  if (/blockhash not found|block height exceeded/i.test(text)) return "The network was slow and the transaction expired. Please try again.";
  if (/429|Too many requests/i.test(text)) return "The public devnet RPC is busy (rate limit). Wait a few seconds and try again.";
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}
