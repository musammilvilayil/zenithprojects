"use server";

import { z } from "zod";
import { onboardingSchema } from "@/lib/schemas/whatsapp";
import { action } from "@/server/action";
import { testAi } from "@/server/ai/provider";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { testStorage } from "@/server/documents/storage";
import { AppError } from "@/server/errors";
import { sendEmail } from "@/server/integrations/email";
import { buildSheets } from "@/server/integrations/export-data";
import { syncSheets, testSheets } from "@/server/integrations/sheets";
import { getIntegration, INTEGRATIONS, missingFields, recordFailure, recordSuccess, requireIntegration, saveIntegration as save, type IntegrationKey } from "@/server/integrations/store";
import { enforce } from "@/server/rate-limit";
import { testWhatsApp } from "@/server/whatsapp/client";
import { finishCoexistence } from "@/server/whatsapp/onboarding";

const key = z.enum(Object.keys(INTEGRATIONS) as [IntegrationKey, ...IntegrationKey[]]);

export const saveIntegration = action("integrations.manage", z.object({ key, values: z.record(z.string().max(40), z.string().max(8000)), clear: z.array(z.string().max(40)).max(20) }), async (input, user) => {
  const changed = await save(input.key, input.values, input.clear);
  // Field names only. Values, secret or not, stay out of the log.
  if (changed.length) await audit(db, { userId: user.id, action: "integration.updated", entity: "Integration", entityId: input.key, summary: `Changed ${INTEGRATIONS[input.key].name} settings: ${changed.join(", ")}` });
  return { changed: changed.length, missing: missingFields(input.key, await getIntegration(input.key)) };
});

const TESTS: Record<IntegrationKey, (email: string) => Promise<string>> = {
  whatsapp: () => testWhatsApp(),
  ai: () => testAi(),
  googleSheets: () => testSheets(),
  storage: () => testStorage(),
  email: async (email) => {
    await requireIntegration("email");
    await sendEmail({ to: email, subject: "Test from Zenith Business Manager", text: "Email is working. You can close this message." });
    return `Test email sent to ${email}`;
  },
};

/** "Connected" is only ever shown after a real request to the provider has worked. */
export const testIntegration = action("integrations.manage", z.object({ key }), async (input, user) => {
  await enforce(`integration:test:${user.id}`, 20, 600);
  try {
    const message = await TESTS[input.key](user.email);
    await recordSuccess(input.key);
    return { message };
  } catch (error) {
    if (error instanceof AppError && error.code !== "NOT_CONFIGURED") await recordFailure(input.key, error.message);
    throw error;
  }
});

export const syncGoogleSheets = action("integrations.sync", z.object({}), async (_, user) => {
  await requireIntegration("googleSheets");
  await enforce(`sheets:${user.id}`, 10, 600);
  try {
    const result = await syncSheets(await buildSheets());
    await recordSuccess("googleSheets");
    const added = result.reduce((all, item) => all + item.added, 0);
    const updated = result.reduce((all, item) => all + item.updated, 0);
    await audit(db, { userId: user.id, action: "integration.synced", entity: "Integration", entityId: "googleSheets", summary: `Google Sheets sync: ${added} rows added, ${updated} updated` });
    return { added, updated };
  } catch (error) {
    if (error instanceof AppError) await recordFailure("googleSheets", error.message);
    throw error;
  }
});

export const finishOnboarding = action("integrations.manage", onboardingSchema, async (input, user) => {
  const notes = await finishCoexistence(input);
  await audit(db, { userId: user.id, action: "integration.onboarded", entity: "Integration", entityId: "whatsapp", summary: "Connected WhatsApp through coexistence onboarding" });
  return { notes };
});
