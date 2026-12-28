import { z } from "zod";
import { isDay, today, type Day } from "../dates";
import { MAX_PAISE, parsePercent, parseRupees, type Paise } from "../money";
import { phoneDigits } from "../text";

/** Building blocks for form schemas. Inputs are strings as typed; outputs are clean values. */

const blank = (value: string | null | undefined) => (value ?? "").trim();

export const text = (label: string, max = 200) =>
  z.string().trim().min(1, `Enter ${label}`).max(max, `Keep this under ${max} characters`);

export const optionalText = (max = 200) =>
  z.string().max(max, `Keep this under ${max} characters`).nullish().transform((value) => blank(value) || null);

export const longText = (max = 10_000) => optionalText(max);

export const id = (label: string) => z.string({ error: `Choose ${label}` }).trim().min(1, `Choose ${label}`).max(60);

export const optionalId = z.string().max(60).nullish().transform((value) => blank(value) || null);

export type RefOrNew = { id: string } | { name: string } | null;
export const NEW_PREFIX = "new:";

/** A picked record, or "new:Some name" when the person typed one that does not exist yet. */
export const refOrNew = z
  .string()
  .max(200)
  .nullish()
  .transform((value): RefOrNew => {
    const clean = blank(value);
    if (!clean) return null;
    return clean.startsWith(NEW_PREFIX) ? { name: clean.slice(NEW_PREFIX.length).trim() } : { id: clean };
  });

export const money = (label = "an amount", options: { allowZero?: boolean } = {}) =>
  z.string({ error: `Enter ${label}` }).transform((value, ctx): Paise => {
    const paise = value.trim() ? parseRupees(value) : null;
    if (paise === null) {
      ctx.addIssue({ code: "custom", message: value.trim() ? "Enter an amount like 30,000 or 1500.50" : `Enter ${label}` });
      return z.NEVER;
    }
    if (paise < 0n || (paise === 0n && !options.allowZero)) {
      ctx.addIssue({ code: "custom", message: options.allowZero ? "The amount cannot be negative" : "The amount must be more than zero" });
      return z.NEVER;
    }
    if (paise > MAX_PAISE) {
      ctx.addIssue({ code: "custom", message: "That amount is above the ₹10 crore limit" });
      return z.NEVER;
    }
    return paise;
  });

export const optionalMoney = z.string().nullish().transform((value, ctx): Paise | null => {
  const clean = blank(value);
  if (!clean) return null;
  const paise = parseRupees(clean);
  if (paise === null || paise < 0n || paise > MAX_PAISE) {
    ctx.addIssue({ code: "custom", message: "Enter an amount like 30,000 or 1500.50" });
    return z.NEVER;
  }
  return paise;
});

/** Plus or minus, for commission adjustments. */
export const signedMoney = z.string().transform((value, ctx): Paise => {
  const paise = parseRupees(value);
  if (paise === null || paise === 0n || paise > MAX_PAISE || paise < -MAX_PAISE) {
    ctx.addIssue({ code: "custom", message: "Enter an amount. Use a minus sign to reduce the commission" });
    return z.NEVER;
  }
  return paise;
});

export const percent = z.string().transform((value, ctx): number => {
  const bps = parsePercent(value);
  if (bps === null) {
    ctx.addIssue({ code: "custom", message: "Enter a percentage from 0 to 100" });
    return z.NEVER;
  }
  return bps;
});

export const day = (label = "a date") =>
  z.string({ error: `Choose ${label}` }).trim().min(1, `Choose ${label}`).refine(isDay, "Enter a valid date");

/** For things that have already happened: payments, expenses, withdrawals. */
export const pastDay = (label = "a date") => day(label).refine((value) => value <= today(), "The date cannot be in the future");

export const optionalDay = z.string().nullish().transform((value, ctx): Day | null => {
  const clean = blank(value);
  if (!clean) return null;
  if (!isDay(clean)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid date" });
    return z.NEVER;
  }
  return clean;
});

export const optionalPhone = z.string().nullish().transform((value, ctx): string | null => {
  const clean = blank(value);
  if (!clean) return null;
  const digits = phoneDigits(clean);
  if (digits.length < 7 || digits.length > 15 || !/^[+\d\s()-]+$/.test(clean)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid phone number" });
    return z.NEVER;
  }
  return clean.startsWith("+") ? `+${digits}` : digits;
});

export const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));

export const optionalEmail = z.string().nullish().transform((value, ctx): string | null => {
  const clean = blank(value).toLowerCase();
  if (!clean) return null;
  if (!z.email().safeParse(clean).success) {
    ctx.addIssue({ code: "custom", message: "Enter a valid email address" });
    return z.NEVER;
  }
  return clean;
});

export const optionalUrl = z.string().nullish().transform((value, ctx): string | null => {
  const clean = blank(value);
  if (!clean) return null;
  const full = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  if (!URL.canParse(full)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid web address" });
    return z.NEVER;
  }
  return full;
});

export function optionalEnum<const T extends readonly [string, ...string[]]>(values: T) {
  return z.string().nullish().transform((value, ctx): T[number] | null => {
    const clean = blank(value);
    if (!clean) return null;
    if (!(values as readonly string[]).includes(clean)) {
      ctx.addIssue({ code: "custom", message: "Choose one of the options" });
      return z.NEVER;
    }
    return clean as T[number];
  });
}

/** Hours typed as "2" or "1.5", stored as minutes. */
export const optionalHours = z.string().nullish().transform((value, ctx): number | null => {
  const clean = blank(value);
  if (!clean) return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean)) {
    ctx.addIssue({ code: "custom", message: "Enter hours, for example 1.5" });
    return z.NEVER;
  }
  return Math.round(Number(clean) * 60);
});

/** One item per line. */
export const lines = z.string().nullish().transform((value) =>
  (value ?? "").split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-•*–]|\d+[.)])\s+/, "").trim()).filter(Boolean).slice(0, 60),
);

export const tags = z.string().nullish().transform((value) => [...new Set((value ?? "").split(/[,\n]/).map((tag) => tag.trim()).filter(Boolean))].slice(0, 40));

/** A form sends one key per opening, so a double click or a retry cannot save twice. */
export const idempotencyKey = z.string().min(8).max(80);

export const confirmed = z.boolean().optional().default(false);
