import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Fold, Notice, PageHeader, Tag } from "@/components/common";
import { CoexistenceButton, CopyValue, SetupDialog, SyncButton, TestButton } from "@/components/integrations/actions";
import { SettingsTabs } from "@/components/settings/tabs";
import { formatTimestamp } from "@/lib/dates";
import type { Tone } from "@/lib/labels";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { describeIntegration, type IntegrationKey, type IntegrationStatus } from "@/server/integrations/store";
import { DEFAULT_GRAPH_VERSION } from "@/server/whatsapp/client";

export const metadata: Metadata = { title: "Integrations" };

const CONNECTION: Record<IntegrationStatus["state"], { label: string; tone: Tone }> = {
  not_configured: { label: "Not set up", tone: "neutral" },
  awaiting_test: { label: "Not tested yet", tone: "warning" },
  connected: { label: "Connected", tone: "success" },
  error: { label: "Last call failed", tone: "danger" },
};

/** Easiest to set up first. */
const ORDER: IntegrationKey[] = ["ai", "email", "googleSheets", "whatsapp", "storage"];

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-foreground underline decoration-input underline-offset-4 hover:decoration-gold">
    {children}
  </a>
);

const steps = (callback: string): Record<Exclude<IntegrationKey, "storage">, ReactNode[]> => ({
  ai: [
    <>
      Create an API key with <Out href="https://aistudio.google.com/apikey">Google Gemini</Out> or <Out href="https://platform.claude.com/settings/keys">Anthropic Claude</Out>.
    </>,
    "Choose the same provider below and paste the key.",
  ],
  email: [
    <>
      In Resend, add your domain under <Out href="https://resend.com/domains">Domains</Out> and copy the records it shows to where your domain is managed. Wait until it says verified.
    </>,
    <>
      Create a key with sending access under <Out href="https://resend.com/api-keys">API keys</Out>.
    </>,
    "Paste the key below, with a From address on that domain. The test sends one email to you.",
  ],
  googleSheets: [
    <>
      In Google Cloud, turn on the <Out href="https://console.cloud.google.com/apis/library/sheets.googleapis.com">Google Sheets API</Out>.
    </>,
    <>
      Create a <Out href="https://console.cloud.google.com/iam-admin/serviceaccounts">service account</Out>. Under Keys, add a new JSON key. A file is downloaded.
    </>,
    "Create a spreadsheet. Share it as Editor with the service account's email, which ends in gserviceaccount.com.",
    "Open the file in Notepad, copy all of it and paste it below, with the link of the spreadsheet.",
  ],
  whatsapp: [
    <>
      Create a Business app in <Out href="https://developers.facebook.com/apps">Meta for Developers</Out> and add the WhatsApp product. Use a test number first: a number moved here stops working in the phone app.
    </>,
    <>
      In Meta&apos;s <Out href="https://business.facebook.com/latest/settings/system_users">System users</Out>, create one with access to the app and the WhatsApp account. Generate a permanent token with whatsapp_business_messaging and whatsapp_business_management.
    </>,
    "Fill in the details below and save.",
    <>
      In the Meta app, open WhatsApp, Configuration, Webhook. Enter this address and the same verify token, then subscribe to messages.
      <span className="mt-1.5 block">
        <CopyValue label="callback address" value={callback} />
      </span>
    </>,
    "Send a message to the number. It appears in the WhatsApp inbox.",
  ],
});

export default async function IntegrationsPage() {
  const user = await requireUser("integrations.view");
  const manage = can(user.role, "integrations.manage");
  const [statuses, lastEvent, lastFailed, failed] = await Promise.all([
    Promise.all(ORDER.map(describeIntegration)),
    db.webhookEvent.findFirst({ where: { provider: "whatsapp" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }),
    db.webhookEvent.findFirst({ where: { provider: "whatsapp", status: "FAILED" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true, error: true } }),
    db.webhookEvent.count({ where: { provider: "whatsapp", status: "FAILED" } }),
  ]);
  const publicUrl = env.appUrl.startsWith("https://") && !/localhost|127\.0\.0\.1/.test(env.appUrl);
  const guide = steps(`${env.appUrl}/api/webhooks/whatsapp`);

  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="integrations" role={user.role} />
      <p className="mb-5 max-w-2xl text-sm text-muted-foreground">The app works without these. Each one adds something, and shows as connected only after a real request has worked.</p>
      {!manage && <Notice className="mb-5">Only an owner can change these settings.</Notice>}
      <ul className="divide-y rounded-xl border bg-surface">
        {statuses.map((item) => {
          const { key } = item;
          const field = (name: string) => item.fields.find((entry) => entry.key === name)!;
          const ready = !item.missing.length;
          const error = item.lastError && (!item.lastErrorAt || !item.lastSuccessAt || item.lastErrorAt > item.lastSuccessAt) ? item.lastError : null;
          const facts: [string, ReactNode][] = [
            ["Last worked", item.lastSuccessAt ? formatTimestamp(item.lastSuccessAt) : "Never"],
            ...(item.lastErrorAt ? [["Last problem", `${item.lastError} (${formatTimestamp(item.lastErrorAt)})`] as [string, ReactNode]] : []),
          ];
          if (key === "storage") facts.unshift(["Files are kept in", field("driver").value === "supabase" ? "A private Supabase bucket" : "A private folder on this server"], ["To change it", "Set STORAGE_DRIVER, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_BUCKET on the server"]);
          if (key === "googleSheets" && field("clientEmail").value) facts.unshift(["Share the spreadsheet with", <CopyValue key="email" label="service account email" value={field("clientEmail").value} />]);
          if (key === "whatsapp")
            facts.push(
              ["Address for Meta's webhook", <CopyValue key="address" label="callback address" value={`${env.appUrl}/api/webhooks/whatsapp`} />],
              ["Last message or update from Meta", lastEvent ? formatTimestamp(lastEvent.receivedAt) : publicUrl ? "Nothing received yet" : "Nothing yet. Meta needs a public https address and this one is local"],
              ...(lastFailed ? [["Updates that failed", `${failed}, tried again daily. Latest: ${lastFailed.error ?? "it could not be processed"} (${formatTimestamp(lastFailed.receivedAt)})`] as [string, ReactNode]] : []),
            );
          const onboarding = key === "whatsapp" && manage && field("appId").value && field("appSecret").source && field("configId").value;
          return (
            <li key={key} id={key} className="scroll-mt-20 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-sm font-semibold">{item.name}</h2>
                    <Tag tone={CONNECTION[item.state].tone}>{CONNECTION[item.state].label}</Tag>
                  </div>
                  <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                    {item.purpose}
                    {key === "whatsapp" && !ready && " Until then, add chats by hand in the WhatsApp inbox."}
                  </p>
                  {error && ready && <p className="mt-1.5 text-sm break-words text-danger">{error}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {key === "googleSheets" && ready && <SyncButton />}
                  {manage && ready && <TestButton integration={key} name={item.name} />}
                  {manage && key !== "storage" && (
                    <SetupDialog integration={key} name={item.name} fields={item.fields} ready={ready}>
                      <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground marker:text-faint">
                        {guide[key].map((step, index) => (
                          <li key={index}>{step}</li>
                        ))}
                      </ol>
                    </SetupDialog>
                  )}
                </div>
              </div>
              {onboarding && (
                <div className="mt-3">
                  <CoexistenceButton appId={field("appId").value} configId={field("configId").value} version={field("graphVersion").value || DEFAULT_GRAPH_VERSION} />
                </div>
              )}
              {(ready || lastEvent) && (
                <Fold label="Details" className="mt-3">
                  <dl className="mt-3 grid gap-x-6 gap-y-3 pl-5.5 text-sm sm:grid-cols-2">
                    {facts.map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="mt-0.5 break-words">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Fold>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
