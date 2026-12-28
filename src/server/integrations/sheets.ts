import "server-only";
import { createSign } from "node:crypto";
import { AppError } from "../errors";
import { recordFailure, recordSuccess, requireIntegration } from "./store";

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export interface SheetData {
  title: string;
  /** The first column is the stable record ID used to find the row again. */
  header: string[];
  rows: (string | number)[][];
}

async function accessToken(clientEmail: string, privateKey: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claim = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: clientEmail, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  let signature: string;
  try {
    signature = createSign("RSA-SHA256").update(claim).sign(privateKey.replace(/\\n/g, "\n"), "base64url");
  } catch {
    throw new AppError("The service account private key is not valid. Paste the whole private_key value.", "NOT_CONFIGURED");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${claim}.${signature}` }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!response.ok || !body.access_token) throw new AppError(`Google rejected the service account: ${body.error_description ?? response.status}`, "EXTERNAL");
  return body.access_token;
}

async function call<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`${API}/${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!response.ok) {
    const hint = response.status === 403 ? " Share the spreadsheet with the service account email as an editor." : "";
    throw new AppError(`Google Sheets answered ${response.status}: ${body.error?.message ?? "unknown error"}.${hint}`, "EXTERNAL");
  }
  return body as T;
}

/**
 * Decides which rows to rewrite and which to append. Matching on the record ID
 * in column A is what stops a second sync from duplicating rows.
 */
export function planUpsert(existingIds: string[], rows: SheetData["rows"]): { updates: { row: number; values: SheetData["rows"][number] }[]; appends: SheetData["rows"] } {
  const positions = new Map<string, number>();
  existingIds.forEach((id, index) => {
    if (id && !positions.has(id)) positions.set(id, index + 2);
  });
  const updates: { row: number; values: SheetData["rows"][number] }[] = [];
  const appends: SheetData["rows"] = [];
  for (const values of rows) {
    const row = positions.get(String(values[0]));
    if (row) updates.push({ row, values });
    else appends.push(values);
  }
  return { updates, appends };
}

async function connect() {
  const { clientEmail, privateKey, spreadsheetId } = await requireIntegration("googleSheets");
  const token = await accessToken(clientEmail!, privateKey!);
  return { token, id: encodeURIComponent(spreadsheetId!) };
}

export async function testSheets(): Promise<string> {
  return guarded(async () => {
    const { token, id } = await connect();
    const sheet = await call<{ properties: { title: string } }>(token, `${id}?fields=properties.title`);
    return `Connected to “${sheet.properties.title}”.`;
  });
}

export async function syncSheets(sheets: SheetData[]): Promise<{ title: string; updated: number; added: number }[]> {
  return guarded(async () => {
    const { token, id } = await connect();
    const meta = await call<{ sheets: { properties: { title: string } }[] }>(token, `${id}?fields=sheets.properties.title`);
    const existing = new Set(meta.sheets.map((sheet) => sheet.properties.title));
    const missing = sheets.filter((sheet) => !existing.has(sheet.title));
    if (missing.length) {
      await call(token, `${id}:batchUpdate`, { method: "POST", body: { requests: missing.map((sheet) => ({ addSheet: { properties: { title: sheet.title } } })) } });
    }
    const results = [];
    for (const sheet of sheets) {
      const column = await call<{ values?: string[][] }>(token, `${id}/values/${encodeURIComponent(`${sheet.title}!A2:A`)}`);
      const plan = planUpsert((column.values ?? []).map((row) => row[0] ?? ""), sheet.rows);
      const data = [{ range: `${sheet.title}!A1`, values: [sheet.header] as SheetData["rows"] }, ...plan.updates.map((item) => ({ range: `${sheet.title}!A${item.row}`, values: [item.values] }))];
      // RAW keeps text such as "=1+1" from being run as a formula.
      await call(token, `${id}/values:batchUpdate`, { method: "POST", body: { valueInputOption: "RAW", data } });
      if (plan.appends.length) {
        await call(token, `${id}/values/${encodeURIComponent(`${sheet.title}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", body: { values: plan.appends } });
      }
      results.push({ title: sheet.title, updated: plan.updates.length, added: plan.appends.length });
    }
    return results;
  });
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    const result = await work();
    await recordSuccess("googleSheets");
    return result;
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_CONFIGURED") throw error;
    const message = error instanceof Error ? error.message : "Google Sheets could not be reached.";
    await recordFailure("googleSheets", message);
    throw error instanceof AppError ? error : new AppError(`Google Sheets could not be reached: ${message}`, "EXTERNAL");
  }
}
