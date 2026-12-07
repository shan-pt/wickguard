// Display helpers. Amounts are bigint base units (6 decimals); prices are oracle units.
import { TOKEN_DECIMALS } from "./constants.ts";

/** "1234.5" (6 decimals) → bigint base units. Returns null for invalid input. */
export function parseAmount(text: string, decimals = TOKEN_DECIMALS): bigint | null {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const [whole, frac = ""] = t.split(".");
  if (frac.length > decimals) return null;
  return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/** Decimal USD text → oracle units with exponent `exponent` (extra digits are cut, never rounded up). */
export function parsePrice(text: string, exponent: number): bigint | null {
  const t = text.trim().replace(/[$,]/g, "");
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const digits = -exponent;
  const [whole, frac = ""] = t.split(".");
  return BigInt(whole || "0") * 10n ** BigInt(digits) + BigInt((frac + "0".repeat(digits)).slice(0, digits) || "0");
}

/** Base units → "1,234.56" (2 decimals by default, rounded down). */
export function formatAmount(value: bigint, shown = 2, decimals = TOKEN_DECIMALS): string {
  const negative = value < 0n;
  const v = negative ? -value : value;
  const unit = 10n ** BigInt(decimals);
  const whole = v / unit;
  const frac = (v % unit).toString().padStart(decimals, "0").slice(0, shown);
  const wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${wholeText}${shown > 0 ? `.${frac}` : ""}`;
}

/** Oracle units → "$61.38" with `shown` decimals. */
export function formatPrice(value: bigint, exponent: number, shown = 2): string {
  return `$${formatAmount(value, shown, -exponent)}`;
}

export function formatPercent(fraction: number, digits = 1): string {
  if (!Number.isFinite(fraction)) return "-";
  if (fraction > 0 && fraction < 0.001) return "<0.1%";
  return `${(fraction * 100).toFixed(digits)}%`;
}

export function formatDuration(secs: number): string {
  if (secs <= 0) return "0s";
  const d = Math.floor(secs / 86_400);
  const h = Math.floor((secs % 86_400) / 3_600);
  const m = Math.floor((secs % 3_600) / 60);
  const s = Math.floor(secs % 60);
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return s > 0 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

export function formatTime(unixSecs: number): string {
  return new Date(unixSecs * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function shortAddress(address: { toString(): string }): string {
  const s = address.toString();
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}
