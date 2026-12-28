/**
 * Money is integer paise held in a bigint. JavaScript refuses to mix bigint
 * with floating-point numbers, so a rounding bug cannot slip in unnoticed.
 */
export type Paise = bigint;

export const BPS = 10_000n;

/** Largest single amount accepted in a form: ₹10 crore. */
export const MAX_PAISE = 10_00_00_000_00n;

/** Parses what a person types ("30,000", "₹ 1500.50") into paise. Returns null when it is not an amount. */
export function parseRupees(input: string): Paise | null {
  const cleaned = input.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  const match = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = BigInt(match[2]!) * 100n;
  const fraction = BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  const value = whole + fraction;
  return match[1] ? -value : value;
}

/** "3000000" paise → "30000" (or "30000.50"), for form fields. */
export function toRupeeInput(paise: Paise | null | undefined): string {
  if (paise === null || paise === undefined) return "";
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const fraction = abs % 100n;
  const text = `${abs / 100n}${fraction ? `.${fraction.toString().padStart(2, "0")}` : ""}`;
  return negative ? `-${text}` : text;
}

function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last}`;
}

/** ₹1,25,000 — paise are shown only when they are not zero. */
export function formatMoney(paise: Paise | null | undefined, options: { symbol?: string } = {}): string {
  if (paise === null || paise === undefined) return "—";
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const fraction = abs % 100n;
  const text = `${options.symbol ?? "₹"}${groupIndian((abs / 100n).toString())}${fraction ? `.${fraction.toString().padStart(2, "0")}` : ""}`;
  return negative ? `−${text}` : text;
}

/** Chart axes only: ₹1.2L, ₹45K. */
export function formatCompact(rupees: number): string {
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? "−" : "";
  const trim = (value: number) => value.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

/** For charts and spreadsheets, where a plain number is required. Never feed the result back into a calculation. */
export function toRupeeNumber(paise: Paise): number {
  return Number(paise) / 100;
}

export function sum(values: Iterable<Paise>): Paise {
  let total = 0n;
  for (const value of values) total += value;
  return total;
}

/** amount × bps / 10000, rounded half away from zero. */
export function percentOf(amount: Paise, bps: number): Paise {
  const product = amount * BigInt(bps);
  const negative = product < 0n;
  const abs = negative ? -product : product;
  const rounded = (abs + BPS / 2n) / BPS;
  return negative ? -rounded : rounded;
}

/**
 * Splits an amount by ratio so the parts always add up to the whole.
 * Leftover paise go to the largest remainders, then to the earlier partner.
 */
export function splitByBps(amount: Paise, bps: readonly number[]): Paise[] {
  const total = bps.reduce((a, b) => a + b, 0);
  if (total !== 10_000) throw new Error(`Shares must add up to 100%, got ${total / 100}%`);
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const parts = bps.map((share, index) => {
    const product = abs * BigInt(share);
    return { index, value: product / BPS, remainder: product % BPS };
  });
  let left = abs - sum(parts.map((part) => part.value));
  for (const part of [...parts].sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1))) {
    if (left <= 0n) break;
    part.value += 1n;
    left -= 1n;
  }
  return parts.map((part) => (negative ? -part.value : part.value));
}

/** 1250 → "12.5%" */
export function formatBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return "—";
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}

/** "12.5" → 1250. Null when it is not between 0 and 100 with at most two decimals. */
export function parsePercent(input: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(input.replace(/[%\s]/g, ""));
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
  return bps > 10_000 ? null : bps;
}
