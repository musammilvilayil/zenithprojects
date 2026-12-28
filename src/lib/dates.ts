/**
 * Business dates are calendar days in India, kept as "YYYY-MM-DD" strings and
 * stored in DATE columns (midnight UTC in JavaScript). Timestamps stay as Date.
 */
export const TIME_ZONE = "Asia/Kolkata";

export type Day = string;

const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isDay(value: string): value is Day {
  if (!DAY_PATTERN.test(value)) return false;
  return toDay(fromDay(value)) === value;
}

export function today(now: Date = new Date()): Day {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function fromDay(day: Day): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function toDay(date: Date): Day {
  return date.toISOString().slice(0, 10);
}

/** The moment a day starts in India, for comparing with timestamps. */
export function dayStart(day: Day): Date {
  return new Date(`${day}T00:00:00+05:30`);
}

/** Today as a Date that can be written to or compared with a DATE column. */
export function todayDate(): Date {
  return fromDay(today());
}

export function addDays(day: Day, amount: number): Day {
  const date = fromDay(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return toDay(date);
}

export function addMonths(day: Day, amount: number): Day {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(year, month - 1 + amount, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(date, last));
  return toDay(first);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((fromDay(to).getTime() - fromDay(from).getTime()) / 86_400_000);
}

export function startOfMonth(day: Day): Day {
  return `${day.slice(0, 7)}-01`;
}

export function endOfMonth(day: Day): Day {
  return addDays(addMonths(startOfMonth(day), 1), -1);
}

/** Weeks start on Monday. */
export function startOfWeek(day: Day): Day {
  const weekday = (fromDay(day).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

export function monthKey(day: Day): string {
  return day.slice(0, 7);
}

/** Every month from the one containing `from` to the one containing `to`. */
export function monthsBetween(from: Day, to: Day): string[] {
  const months: string[] = [];
  for (let cursor = startOfMonth(from); cursor <= to; cursor = addMonths(cursor, 1)) months.push(monthKey(cursor));
  return months;
}

export function formatDay(value: Day | Date | null | undefined, style: "short" | "long" = "short"): string {
  if (!value) return "—";
  const date = typeof value === "string" ? fromDay(value) : value;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(style === "long" ? { weekday: "short" } : {}),
  }).format(date);
}

export function formatMonth(key: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short", year: "2-digit" }).format(fromDay(`${key}-01`));
}

export function formatTimestamp(value: Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(value);
}

export function formatTime(value: Date): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(value);
}

export function relativeDay(day: Day, from: Day = today()): string {
  const diff = daysBetween(from, day);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return diff > 0 ? `In ${diff} days` : `${-diff} days ago`;
}

export function timeAgo(value: Date, now: Date = new Date()): string {
  const minutes = Math.round((now.getTime() - value.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : formatDay(today(value));
}

// ---------------------------------------------------------------- Ranges

export const RANGE_PRESETS = ["today", "week", "month", "year", "all", "custom"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export interface DayRange {
  preset: RangePreset;
  from: Day | null;
  to: Day | null;
  label: string;
}

const PRESET_LABELS: Record<RangePreset, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  year: "This year",
  all: "All time",
  custom: "Custom range",
};

export function resolveRange(params: { range?: string; from?: string; to?: string }, fallback: RangePreset = "month"): DayRange {
  const now = today();
  let preset = (RANGE_PRESETS as readonly string[]).includes(params.range ?? "") ? (params.range as RangePreset) : fallback;
  const from = params.from && isDay(params.from) ? params.from : null;
  const to = params.to && isDay(params.to) ? params.to : null;
  if (preset === "custom" && !from && !to) preset = fallback;
  switch (preset) {
    case "today":
      return { preset, from: now, to: now, label: PRESET_LABELS.today };
    case "week":
      return { preset, from: startOfWeek(now), to: addDays(startOfWeek(now), 6), label: PRESET_LABELS.week };
    case "month":
      return { preset, from: startOfMonth(now), to: endOfMonth(now), label: PRESET_LABELS.month };
    case "year":
      return { preset, from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31`, label: PRESET_LABELS.year };
    case "custom": {
      const [start, end] = from && to && from > to ? [to, from] : [from, to];
      const label = start && end ? `${formatDay(start)} to ${formatDay(end)}` : start ? `From ${formatDay(start)}` : `Up to ${formatDay(end)}`;
      return { preset, from: start, to: end, label };
    }
    default:
      return { preset: "all", from: null, to: null, label: PRESET_LABELS.all };
  }
}

export function inRange(day: Day, range: { from: Day | null; to: Day | null }): boolean {
  return (!range.from || day >= range.from) && (!range.to || day <= range.to);
}

/** Prisma filter for a DATE column. */
export function dateFilter(range: { from: Day | null; to: Day | null }): { gte?: Date; lte?: Date } | undefined {
  if (!range.from && !range.to) return undefined;
  return { ...(range.from ? { gte: fromDay(range.from) } : {}), ...(range.to ? { lte: fromDay(range.to) } : {}) };
}
