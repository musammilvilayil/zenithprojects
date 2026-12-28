/** Key used to spot the same name typed differently ("SNGCE, Kolenchery" and "sngce kolenchery"). */
export function nameKey(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function phoneDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/** Last ten digits, so "+91 90000 00001", "090000 00001" and "9000000001" match. */
export function phoneKey(value: string | null | undefined): string | null {
  const digits = phoneDigits(value);
  return digits.length >= 7 ? digits.slice(-10) : null;
}

/** Digits with country code, as WhatsApp expects. Ten-digit numbers are taken as Indian. */
export function toWaId(value: string): string {
  const digits = phoneDigits(value).replace(/^0+/, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

export function formatPhone(value: string | null | undefined): string {
  if (!value) return "—";
  const digits = phoneDigits(value);
  if (digits.length === 10) return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return value;
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("");
}

export function truncate(value: string, length: number): string {
  return value.length <= length ? value : `${value.slice(0, length - 1).trimEnd()}…`;
}

const STOP_WORDS = new Set(["a", "an", "and", "the", "of", "for", "in", "on", "using", "with", "based", "to", "by", "system", "project", "application", "app"]);

function tokens(value: string): Set<string> {
  return new Set(nameKey(value).split(" ").filter((word) => word.length > 1 && !STOP_WORDS.has(word)));
}

/** 0 to 1: how much two titles or paragraphs share, ignoring filler words. */
export function similarity(a: string, b: string): number {
  const left = tokens(a);
  const right = tokens(b);
  if (!left.size || !right.size) return nameKey(a) === nameKey(b) && nameKey(a) !== "" ? 1 : 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return (2 * shared) / (left.size + right.size);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (!minutes) return "—";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
