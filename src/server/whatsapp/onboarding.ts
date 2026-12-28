import "server-only";
import { AppError } from "../errors";
import { getIntegration, saveIntegration } from "../integrations/store";
import { DEFAULT_GRAPH_VERSION, graph } from "./client";

/**
 * Coexistence: finishes Meta's Embedded Signup for a number that stays on the
 * WhatsApp Business App. Needs a Meta app with Tech Provider or Solution
 * Partner access; Meta decides whether the number is eligible.
 */
export async function finishCoexistence(input: { code: string; businessAccountId: string; phoneNumberId: string }): Promise<string[]> {
  const settings = await getIntegration("whatsapp");
  if (!settings.appId || !settings.appSecret) throw new AppError("Save the Meta app ID and app secret first.", "NOT_CONFIGURED");
  const version = settings.graphVersion ?? DEFAULT_GRAPH_VERSION;
  const query = new URLSearchParams({ client_id: settings.appId, client_secret: settings.appSecret, code: input.code });
  const response = await fetch(`https://graph.facebook.com/${version}/oauth/access_token?${query}`, { signal: AbortSignal.timeout(20_000) });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
  if (!response.ok || !body.access_token) throw new AppError(`Meta did not accept the sign-up code: ${body.error?.message ?? response.status}`, "EXTERNAL");
  const token = body.access_token;

  await graph(`${input.businessAccountId}/subscribed_apps`, { method: "POST", token });
  const number = await graph<{ is_on_biz_app?: boolean; platform_type?: string }>(`${input.phoneNumberId}?fields=is_on_biz_app,platform_type`, { token });
  await saveIntegration("whatsapp", { accessToken: token, businessAccountId: input.businessAccountId, phoneNumberId: input.phoneNumberId });

  const notes = [
    number.is_on_biz_app && number.platform_type === "CLOUD_API"
      ? "The number works on both the Business App and the Cloud API."
      : "The number is connected to the Cloud API. Meta does not report coexistence for it yet.",
  ];
  // Each sync can be asked for once, within 24 hours of onboarding.
  for (const [syncType, label] of [["smb_app_state_sync", "Contacts"], ["history", "Message history"]] as const) {
    try {
      await graph(`${input.phoneNumberId}/smb_app_data`, { method: "POST", token, body: { messaging_product: "whatsapp", sync_type: syncType } });
      notes.push(`${label} requested. Meta sends it through the webhook.`);
    } catch (error) {
      notes.push(`${label} could not be requested: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  return notes;
}
