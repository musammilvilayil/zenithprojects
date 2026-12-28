import "server-only";
import { AppError } from "../errors";
import { getIntegration, recordFailure, recordSuccess, requireIntegration } from "../integrations/store";

export const DEFAULT_GRAPH_VERSION = "v27.0";
/** Outside the customer service window Meta only delivers approved templates. */
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

interface GraphError {
  error?: { message?: string; code?: number; error_data?: { details?: string } };
}

export function explainGraphError(code: number | undefined, fallback: string): string {
  switch (code) {
    case 190:
      return "Meta rejected the access token. It may have expired. Save a new one on the Integrations page.";
    case 131047:
      return "More than 24 hours have passed since the customer's last message. Send an approved template instead.";
    case 131026:
      return "WhatsApp could not deliver this. The number may not be on WhatsApp.";
    case 131030:
      return "This number is not in the allowed list of your Meta test number.";
    case 130429:
    case 131056:
      return "WhatsApp's sending limit was reached. Wait a little and try again.";
    case 132001:
      return "That template does not exist in the chosen language, or it is not approved yet.";
    default:
      return fallback;
  }
}

export async function graph<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown; token?: string; version?: string } = {}): Promise<T> {
  const settings = init.token ? await getIntegration("whatsapp") : await requireIntegration("whatsapp");
  const version = init.version ?? settings.graphVersion ?? DEFAULT_GRAPH_VERSION;
  let message: string;
  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${init.token ?? settings.accessToken}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await response.json().catch(() => ({}))) as T & GraphError;
    if (response.ok && !body.error) {
      await recordSuccess("whatsapp");
      return body;
    }
    message = explainGraphError(body.error?.code, `Meta answered ${response.status}: ${body.error?.error_data?.details ?? body.error?.message ?? "unknown error"}`);
  } catch (error) {
    message = `Meta could not be reached: ${error instanceof Error ? error.message : "unknown error"}`;
  }
  await recordFailure("whatsapp", message);
  throw new AppError(message, "EXTERNAL");
}

export interface Recipient {
  waId: string | null;
  userId: string | null;
}

/** People who hide their number are addressed by their business-scoped user ID. */
function address(recipient: Recipient): Record<string, string> {
  if (recipient.waId) return { to: recipient.waId };
  if (recipient.userId) return { recipient: recipient.userId };
  throw new AppError("This contact has no WhatsApp number or user ID.", "INVALID");
}

async function send(recipient: Recipient, content: Record<string, unknown>): Promise<string> {
  const { phoneNumberId } = await requireIntegration("whatsapp");
  const result = await graph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, {
    method: "POST",
    body: { messaging_product: "whatsapp", recipient_type: "individual", ...address(recipient), ...content },
  });
  const id = result.messages?.[0]?.id;
  if (!id) throw new AppError("Meta accepted the message but did not return its ID.", "EXTERNAL");
  return id;
}

export const sendText = (recipient: Recipient, body: string) => send(recipient, { type: "text", text: { preview_url: false, body } });

export interface TemplateInfo {
  name: string;
  language: string;
  category: string;
  body: string;
  parameters: number;
}

/** Approved templates whose body only needs plain text values. Others are left to the Meta tools. */
export async function listTemplates(): Promise<TemplateInfo[]> {
  const { businessAccountId } = await requireIntegration("whatsapp");
  const result = await graph<{
    data?: { name: string; language: string; category: string; status: string; components?: { type: string; text?: string; format?: string; buttons?: { type: string; url?: string }[] }[] }[];
  }>(`${businessAccountId}/message_templates?status=APPROVED&limit=200&fields=name,language,category,status,components`);
  return (result.data ?? [])
    .filter((item) => item.status === "APPROVED" && item.category !== "AUTHENTICATION")
    .filter((item) => !(item.components ?? []).some((part) => (part.type === "HEADER" && (part.format !== "TEXT" || /{{/.test(part.text ?? ""))) || part.buttons?.some((button) => /{{/.test(button.url ?? ""))))
    .map((item) => {
      const body = item.components?.find((part) => part.type === "BODY")?.text ?? "";
      return { name: item.name, language: item.language, category: item.category, body, parameters: new Set(body.match(/{{\s*\d+\s*}}/g) ?? []).size };
    })
    .filter((item) => !/{{\s*[a-z_]/i.test(item.body));
}

export async function sendTemplate(recipient: Recipient, template: { name: string; language: string; values: string[] }): Promise<string> {
  return send(recipient, {
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language },
      ...(template.values.length ? { components: [{ type: "body", parameters: template.values.map((text) => ({ type: "text", text })) }] } : {}),
    },
  });
}

/** Meta's media links expire in minutes, so files are fetched on demand with the server's token. */
export async function downloadMedia(mediaId: string): Promise<{ body: ReadableStream<Uint8Array>; mimeType: string; size: string | null }> {
  const media = await graph<{ url: string; mime_type: string }>(encodeURIComponent(mediaId));
  const host = new URL(media.url).hostname;
  if (!/(^|\.)(facebook\.com|fbcdn\.net|whatsapp\.net|fbsbx\.com)$/.test(host)) throw new AppError("Meta returned an unexpected media address.", "EXTERNAL");
  const { accessToken } = await requireIntegration("whatsapp");
  const response = await fetch(media.url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok || !response.body) throw new AppError("The file is no longer available from WhatsApp.", "EXTERNAL");
  return { body: response.body, mimeType: media.mime_type, size: response.headers.get("content-length") };
}

export async function testWhatsApp(): Promise<string> {
  const { phoneNumberId } = await requireIntegration("whatsapp");
  const number = await graph<{ display_phone_number?: string; verified_name?: string; is_on_biz_app?: boolean; platform_type?: string }>(
    `${phoneNumberId}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`,
  );
  const coexistence = number.is_on_biz_app ? (number.platform_type === "CLOUD_API" ? " Coexistence with the Business App is active." : " The number is on the Business App only.") : "";
  return `Connected to ${number.verified_name ?? "your number"} (${number.display_phone_number ?? "number hidden"}).${coexistence}`;
}
