import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Notice, PageHeader, Tag } from "@/components/common";
import { CoexistenceButton, ConfigureDialog, CopyValue, SyncButton, TestButton } from "@/components/integrations/actions";
import { formatTimestamp } from "@/lib/dates";
import type { Tone } from "@/lib/labels";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { describeIntegration, INTEGRATIONS, type IntegrationKey, type IntegrationStatus } from "@/server/integrations/store";
import { DEFAULT_GRAPH_VERSION } from "@/server/whatsapp/client";

export const metadata: Metadata = { title: "Integrations" };

const CONNECTION: Record<IntegrationStatus["state"], { label: string; tone: Tone }> = {
  not_configured: { label: "Awaiting external configuration", tone: "neutral" },
  awaiting_test: { label: "Not tested yet", tone: "warning" },
  connected: { label: "Connected", tone: "success" },
  error: { label: "Last call failed", tone: "danger" },
};

const STEPS: Record<IntegrationKey, ReactNode[]> = {
  whatsapp: [
    "Create a Business app at developers.facebook.com and add the WhatsApp product.",
    "In Business settings, create a system user with access to the app and the WhatsApp account, and generate a permanent token with whatsapp_business_messaging and whatsapp_business_management.",
    "Copy the phone number ID, the WhatsApp Business Account ID and the app secret into Configure.",
    "Choose a verify token, save it here, then set up the webhook with the details in the Meta Webhooks card.",
    "To keep using the WhatsApp Business App on the same number, Meta requires coexistence onboarding. That needs an app with Tech Provider or Solution Partner access, the Embedded Signup configuration ID, and Business App 2.24.17 or later. Meta decides whether a number is eligible.",
  ],
  ai: ["Create an API key with Anthropic or Google.", "Choose the provider and paste the key into Configure.", "Without a key the app sorts messages and reads abstracts with built-in rules."],
  googleSheets: [
    "In Google Cloud, enable the Google Sheets API and create a service account with a JSON key.",
    "Create a spreadsheet and share it with the service account's email as an editor.",
    "Paste the email, private key and spreadsheet ID into Configure.",
    "Each record keeps its own ID in the first column, so syncing again updates rows instead of adding copies.",
  ],
  email: ["Create an account at resend.com and verify your domain.", "Create an API key with sending access.", "Enter the key and a From address on that domain."],
  storage: [
    "On your own computer, files are kept in a private folder and nothing needs to be set up.",
    "For a hosted site, create a Supabase project and a private bucket.",
    "Set STORAGE_DRIVER=supabase, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_BUCKET on the server, then restart.",
  ],
};

export default async function IntegrationsPage() {
  const user = await requireUser("integrations.view");
  const manage = can(user.role, "integrations.manage");
  const keys = Object.keys(INTEGRATIONS) as IntegrationKey[];
  const [statuses, lastEvent, lastFailed, failed] = await Promise.all([
    Promise.all(keys.map(describeIntegration)),
    db.webhookEvent.findFirst({ where: { provider: "whatsapp" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }),
    db.webhookEvent.findFirst({ where: { provider: "whatsapp", status: "FAILED" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true, error: true } }),
    db.webhookEvent.count({ where: { provider: "whatsapp", status: "FAILED" } }),
  ]);
  const status = Object.fromEntries(statuses.map((item) => [item.key, item])) as Record<IntegrationKey, IntegrationStatus>;
  const whatsapp = status.whatsapp;
  const field = (key: string) => whatsapp.fields.find((item) => item.key === key)!;
  const webhookMissing = ["appSecret", "verifyToken"].map(field).filter((item) => !item.source).map((item) => item.label);
  const publicUrl = env.appUrl.startsWith("https://") && !/localhost|127\.0\.0\.1/.test(env.appUrl);
  const onboarding = field("appId").value && field("appSecret").source && field("configId").value;

  const card = (key: IntegrationKey, extra?: ReactNode, actions?: ReactNode) => {
    const item = status[key];
    return (
      <Card
        key={key}
        id={key}
        name={item.name}
        purpose={item.purpose}
        connection={CONNECTION[item.state]}
        configuration={item.missing.length ? `Missing: ${item.missing.join(", ")}` : key === "storage" ? (item.fields[0]!.value === "supabase" ? "Supabase private bucket" : "Private folder on this server") : `Complete${item.fields.some((entry) => entry.source === "environment") ? ", set on the server" : ""}`}
        success={item.lastSuccessAt}
        error={item.lastError && item.lastErrorAt && (!item.lastSuccessAt || item.lastErrorAt > item.lastSuccessAt) ? { message: item.lastError, at: item.lastErrorAt } : item.lastError && !item.lastErrorAt ? { message: item.lastError, at: null } : null}
        steps={STEPS[key]}
        actions={
          <>
            {manage && key !== "storage" && <ConfigureDialog integration={key} name={item.name} fields={item.fields} />}
            {manage && <TestButton integration={key} disabled={!!item.missing.length} />}
            {actions}
          </>
        }
      >
        {extra}
      </Card>
    );
  };

  return (
    <>
      <PageHeader title="Integrations" description="Each one shows as connected only after a real request has worked." />
      {!manage && <Notice className="mb-5">Only an owner can change these settings.</Notice>}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {card(
          "whatsapp",
          manage && onboarding ? (
            <CoexistenceButton appId={field("appId").value} configId={field("configId").value} version={field("graphVersion").value || DEFAULT_GRAPH_VERSION} />
          ) : (
            <p className="text-xs text-muted-foreground">Until this is connected, add WhatsApp enquiries by hand from Enquiries. Business App sign-up appears here once the app ID, app secret and configuration ID are saved.</p>
          ),
        )}
        <Card
          id="webhooks"
          name="Meta Webhooks"
          purpose="How Meta delivers new messages and delivery updates to this app."
          connection={webhookMissing.length ? CONNECTION.not_configured : !lastEvent ? { label: "Nothing received yet", tone: "warning" } : lastFailed && lastFailed.receivedAt >= lastEvent.receivedAt ? CONNECTION.error : { label: "Receiving", tone: "success" }}
          configuration={webhookMissing.length ? `Missing: ${webhookMissing.join(", ")}` : publicUrl ? "Complete" : "Meta needs a public https address. This one is local."}
          success={lastEvent?.receivedAt ?? null}
          error={lastFailed ? { message: `${lastFailed.error ?? "An event could not be processed."}${failed > 1 ? ` (${failed} failed events, retried daily)` : ""}`, at: lastFailed.receivedAt } : null}
          steps={[
            "In the Meta dashboard open WhatsApp, Configuration, and choose Edit next to Webhook.",
            "Enter the callback address below and the verify token saved in the WhatsApp card.",
            "Subscribe to messages. For coexistence also subscribe to account_update, history, smb_app_state_sync and smb_message_echoes.",
            "Send a message to the business number. It appears in the WhatsApp inbox for review.",
          ]}
          actions={<TestWebhookHint ready={!webhookMissing.length} />}
        >
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Callback address</p>
            <CopyValue label="callback address" value={`${env.appUrl}/api/webhooks/whatsapp`} />
          </div>
        </Card>
        {card("ai")}
        {card("googleSheets", null, <SyncButton disabled={!!status.googleSheets.missing.length} />)}
        {card("email")}
        {card("storage")}
      </div>
    </>
  );
}

function TestWebhookHint({ ready }: { ready: boolean }) {
  return <p className="text-xs text-muted-foreground">{ready ? "To test it, choose Verify and save in the Meta dashboard, then send a message to the number." : "Save the app secret and verify token first."}</p>;
}

function Card({ id, name, purpose, connection, configuration, success, error, steps, actions, children }: { id: string; name: string; purpose: string; connection: { label: string; tone: Tone }; configuration: string; success: Date | null; error: { message: string; at: Date | null } | null; steps: ReactNode[]; actions: ReactNode; children?: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border bg-surface p-4 sm:p-5" aria-labelledby={`${id}-name`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id={`${id}-name`} className="text-sm font-semibold">
          {name}
        </h2>
        <Tag tone={connection.tone}>{connection.label}</Tag>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{purpose}</p>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-xs text-faint">Configuration</dt>
          <dd className="break-words">{configuration}</dd>
        </div>
        <div>
          <dt className="text-xs text-faint">Last success</dt>
          <dd>{success ? formatTimestamp(success) : "Never"}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs text-faint">Last error</dt>
          <dd className={error ? "break-words text-danger" : ""}>{error ? `${error.message}${error.at ? ` (${formatTimestamp(error.at)})` : ""}` : "None"}</dd>
        </div>
      </dl>
      {children && <div className="mt-4">{children}</div>}
      <details className="mt-4 border-t pt-3 text-sm">
        <summary className="w-fit text-muted-foreground hover:text-foreground">Setup instructions</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground marker:text-faint">
          {steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </details>
      <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>
    </section>
  );
}
