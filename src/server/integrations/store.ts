import "server-only";
import { db } from "../db";
import { decrypt, encrypt } from "../crypto";
import { env } from "../env";
import { AppError } from "../errors";

export interface FieldDefinition {
  key: string;
  label: string;
  env: string;
  secret?: boolean;
  /** The integration cannot work without it. */
  required?: boolean;
  hint?: string;
  multiline?: boolean;
  /** Kept out of the way, because most setups never touch it. */
  advanced?: boolean;
  /** Any random text will do, so the form offers to make one. */
  invent?: boolean;
  options?: { value: string; label: string }[];
}

export interface IntegrationDefinition {
  key: IntegrationKey;
  name: string;
  purpose: string;
  fields: FieldDefinition[];
}

export type IntegrationKey = "whatsapp" | "ai" | "googleSheets" | "email" | "storage";

export const INTEGRATIONS: Record<IntegrationKey, IntegrationDefinition> = {
  whatsapp: {
    key: "whatsapp",
    name: "WhatsApp Business",
    purpose: "Receives enquiries through Meta's official Cloud API and sends replies.",
    fields: [
      { key: "accessToken", label: "Access token", env: "WHATSAPP_ACCESS_TOKEN", secret: true, required: true, hint: "A permanent system-user token, or the token from coexistence onboarding." },
      { key: "phoneNumberId", label: "Phone number ID", env: "WHATSAPP_PHONE_NUMBER_ID", required: true, hint: "Not the phone number itself. It is on the API setup page in the Meta dashboard." },
      { key: "businessAccountId", label: "WhatsApp Business Account ID", env: "WHATSAPP_BUSINESS_ACCOUNT_ID", required: true },
      { key: "appId", label: "Meta app ID", env: "WHATSAPP_APP_ID", advanced: true, hint: "Only needed to keep the number on the Business App too." },
      { key: "appSecret", label: "Meta app secret", env: "WHATSAPP_APP_SECRET", secret: true, required: true, hint: "Used to check that webhooks really come from Meta." },
      { key: "verifyToken", label: "Webhook verify token", env: "WHATSAPP_VERIFY_TOKEN", secret: true, required: true, invent: true, hint: "Any long random text. Meta asks for the same one." },
      { key: "configId", label: "Embedded Signup configuration ID", env: "WHATSAPP_CONFIG_ID", advanced: true, hint: "Only needed to keep the number on the Business App too. Meta must approve the app as a Tech Provider or Solution Partner first." },
      { key: "graphVersion", label: "Graph API version", env: "WHATSAPP_GRAPH_VERSION", advanced: true, hint: "Leave empty for v27.0." },
    ],
  },
  ai: {
    key: "ai",
    name: "AI provider",
    purpose: "Suggests message categories, reads abstracts and rewrites them. Without it, built-in rules do the first two. A person always reviews the result.",
    fields: [
      {
        key: "provider",
        label: "Provider",
        env: "AI_PROVIDER",
        required: true,
        options: [
          { value: "anthropic", label: "Anthropic Claude" },
          { value: "gemini", label: "Google Gemini" },
        ],
      },
      { key: "apiKey", label: "API key", env: "AI_API_KEY", secret: true, required: true },
      { key: "model", label: "Model", env: "AI_MODEL", advanced: true, hint: "Leave empty for claude-opus-5-5 or gemini-flash-latest." },
    ],
  },
  googleSheets: {
    key: "googleSheets",
    name: "Google Sheets",
    purpose: "Copies leads, referrals, projects, payments, expenses and commissions to a spreadsheet. Changes made in the sheet do not come back.",
    fields: [
      { key: "privateKey", label: "Service account key file", env: "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", secret: true, required: true, multiline: true, hint: "Everything in the JSON file, from { to }." },
      { key: "spreadsheetId", label: "Spreadsheet link", env: "GOOGLE_SHEETS_SPREADSHEET_ID", required: true, hint: "Copy it from the address bar while the spreadsheet is open." },
      { key: "clientEmail", label: "Service account email", env: "GOOGLE_SERVICE_ACCOUNT_EMAIL", required: true, advanced: true, hint: "Filled in from the key file." },
    ],
  },
  email: {
    key: "email",
    name: "Email (Resend)",
    purpose: "Sends password-reset links and the notification emails each partner has switched on.",
    fields: [
      { key: "apiKey", label: "Resend API key", env: "RESEND_API_KEY", secret: true, required: true },
      { key: "from", label: "From address", env: "EMAIL_FROM", required: true, hint: "Must use a domain verified in Resend, for example Zenith <no-reply@yourdomain.in>." },
    ],
  },
  storage: {
    key: "storage",
    name: "Cloud storage",
    purpose: "Keeps uploaded files private. It is set on the server, not here.",
    fields: [
      { key: "driver", label: "Driver", env: "STORAGE_DRIVER", hint: "local or supabase" },
      { key: "url", label: "Supabase URL", env: "SUPABASE_URL" },
      { key: "serviceKey", label: "Supabase service role key", env: "SUPABASE_SERVICE_ROLE_KEY", secret: true },
      { key: "bucket", label: "Bucket", env: "SUPABASE_BUCKET" },
    ],
  },
};

export type Values = Record<string, string | undefined>;

function parseSecrets(sealed: string | null | undefined): Values {
  return sealed ? (JSON.parse(decrypt(sealed)) as Values) : {};
}

/** Environment first, then what was saved on the Integrations page. Server only. */
export async function getIntegration(key: IntegrationKey): Promise<Values> {
  const definition = INTEGRATIONS[key];
  const row = await db.integrationSetting.findUnique({ where: { key } });
  const saved: Values = { ...((row?.config ?? {}) as Values) };
  // Only decrypt when the environment does not already cover every secret.
  if (row?.secrets && definition.fields.some((field) => field.secret && !env.text(field.env))) Object.assign(saved, parseSecrets(row.secrets));
  return Object.fromEntries(definition.fields.map((field) => [field.key, env.text(field.env) ?? (saved[field.key] || undefined)]));
}

export function missingFields(key: IntegrationKey, values: Values): string[] {
  return INTEGRATIONS[key].fields.filter((field) => field.required && !values[field.key]).map((field) => field.label);
}

export async function requireIntegration(key: IntegrationKey): Promise<Values> {
  const values = await getIntegration(key);
  const missing = missingFields(key, values);
  if (missing.length) throw new AppError(`${INTEGRATIONS[key].name} is not set up. Missing: ${missing.join(", ")}.`, "NOT_CONFIGURED");
  return values;
}

export interface FieldStatus extends Omit<FieldDefinition, "secret"> {
  secret: boolean;
  source: "environment" | "saved" | null;
  /** Never filled in for secrets. */
  value: string;
}

export interface IntegrationStatus {
  key: IntegrationKey;
  name: string;
  purpose: string;
  fields: FieldStatus[];
  missing: string[];
  /** "not_configured" until every required value is present; "connected" only after a real call has succeeded. */
  state: "not_configured" | "awaiting_test" | "connected" | "error";
  lastSuccessAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
}

/** What the Integrations page may show. Secret values are never included. */
export async function describeIntegration(key: IntegrationKey): Promise<IntegrationStatus> {
  const definition = INTEGRATIONS[key];
  const row = await db.integrationSetting.findUnique({ where: { key } });
  const config = (row?.config ?? {}) as Values;
  let secrets: Values = {};
  let unreadable: string | null = null;
  try {
    secrets = parseSecrets(row?.secrets);
  } catch {
    unreadable = "The saved secrets cannot be read with the current APP_ENCRYPTION_KEY. Enter them again.";
  }
  const fields = definition.fields.map((field): FieldStatus => {
    const fromEnv = env.text(field.env);
    const fromDb = field.secret ? secrets[field.key] : config[field.key];
    return {
      ...field,
      secret: field.secret ?? false,
      source: fromEnv ? "environment" : fromDb ? "saved" : null,
      value: field.secret ? "" : (fromEnv ?? fromDb ?? ""),
    };
  });
  const missing = fields.filter((field) => field.required && !field.source).map((field) => field.label);
  const failedLast = !!row?.lastErrorAt && (!row.lastSuccessAt || row.lastErrorAt > row.lastSuccessAt);
  return {
    key,
    name: definition.name,
    purpose: definition.purpose,
    fields,
    missing,
    state: missing.length ? "not_configured" : failedLast || unreadable ? "error" : row?.lastSuccessAt ? "connected" : "awaiting_test",
    lastSuccessAt: row?.lastSuccessAt ?? null,
    lastError: unreadable ?? row?.lastError ?? null,
    lastErrorAt: row?.lastErrorAt ?? null,
  };
}

/** Accepts what people actually copy: the whole Google key file and the spreadsheet's full address. */
function tidy(key: IntegrationKey, input: Record<string, string>): Record<string, string> {
  if (key !== "googleSheets") return input;
  const next = { ...input };
  const id = /\/spreadsheets\/d\/([\w-]+)/.exec(next.spreadsheetId ?? "")?.[1];
  if (id) next.spreadsheetId = id;
  if (next.privateKey?.trim().startsWith("{")) {
    let file: { client_email?: unknown; private_key?: unknown } = {};
    try {
      file = JSON.parse(next.privateKey) as typeof file;
    } catch {
      // Reported below, together with files of another kind.
    }
    if (typeof file.private_key !== "string" || typeof file.client_email !== "string") throw new AppError("This is not a complete service account key file. Copy all of it, from { to }.", "INVALID", { privateKey: "Paste the whole file" });
    next.privateKey = file.private_key;
    next.clientEmail = file.client_email;
  }
  return next;
}

/** Empty secret fields keep the saved value; `clear` lists secrets to remove. */
export async function saveIntegration(key: IntegrationKey, entered: Record<string, string>, clear: string[] = []): Promise<string[]> {
  if (key === "storage") throw new AppError("Storage is set through environment variables.", "INVALID");
  const input = tidy(key, entered);
  const definition = INTEGRATIONS[key];
  const row = await db.integrationSetting.findUnique({ where: { key } });
  const config: Values = { ...((row?.config ?? {}) as Values) };
  let secrets: Values = {};
  try {
    secrets = parseSecrets(row?.secrets);
  } catch {
    // The encryption key changed. Start again with what was just entered.
  }
  const changed: string[] = [];
  for (const field of definition.fields) {
    if (env.text(field.env)) continue;
    const value = input[field.key]?.trim();
    if (value === undefined && !clear.includes(field.key)) continue;
    const target = field.secret ? secrets : config;
    if (field.options && value && !field.options.some((option) => option.value === value)) throw new AppError(`Choose a valid ${field.label.toLowerCase()}.`, "INVALID", { [field.key]: "Choose one of the options" });
    const next = clear.includes(field.key) ? undefined : value || (field.secret ? target[field.key] : undefined);
    if (next !== target[field.key]) changed.push(field.label);
    if (next) target[field.key] = next;
    else delete target[field.key];
  }
  const data = {
    config: config as object,
    secrets: Object.keys(secrets).length ? encrypt(JSON.stringify(secrets)) : null,
    // New details have not been proven yet, so the old result no longer counts.
    ...(changed.length ? { lastSuccessAt: null, lastError: null, lastErrorAt: null } : {}),
  };
  await db.integrationSetting.upsert({ where: { key }, create: { key, ...data }, update: data });
  return changed;
}

export async function recordSuccess(key: IntegrationKey): Promise<void> {
  const data = { lastSuccessAt: new Date(), lastError: null, lastErrorAt: null };
  await db.integrationSetting.upsert({ where: { key }, create: { key, ...data }, update: data });
}

export async function recordFailure(key: IntegrationKey, message: string): Promise<void> {
  const data = { lastError: message.slice(0, 500), lastErrorAt: new Date() };
  await db.integrationSetting.upsert({ where: { key }, create: { key, ...data }, update: data });
}
