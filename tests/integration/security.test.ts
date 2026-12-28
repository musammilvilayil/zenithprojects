import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as abstracts from "@/actions/abstracts";
import * as auth from "@/actions/auth";
import * as crm from "@/actions/crm";
import * as documents from "@/actions/documents";
import * as finance from "@/actions/finance";
import * as integrations from "@/actions/integrations";
import * as projects from "@/actions/projects";
import * as settings from "@/actions/settings";
import * as whatsapp from "@/actions/whatsapp";
import type { ActionResult } from "@/lib/action-result";
import * as abstractExport from "@/app/api/abstracts/[id]/export/route";
import * as cron from "@/app/api/cron/daily/route";
import * as document from "@/app/api/documents/[id]/route";
import * as options from "@/app/api/options/route";
import * as reports from "@/app/api/reports/[key]/route";
import * as search from "@/app/api/search/route";
import * as logo from "@/app/api/settings/logo/route";
import * as uploads from "@/app/api/uploads/route";
import * as uploadFile from "@/app/api/uploads/[id]/route";
import * as uploadDone from "@/app/api/uploads/[id]/complete/route";
import * as media from "@/app/api/whatsapp/media/[id]/route";
import * as templates from "@/app/api/whatsapp/templates/route";
import { SESSION_COOKIE } from "@/server/auth/session";
import { db } from "@/server/db";
import { describeIntegration, getIntegration } from "@/server/integrations/store";
import { jar, useSession } from "../support/request";
import { createWorld, fails, ok, PASSWORD, signIn, signOut, type World } from "../support/world";

let world: World;
beforeAll(async () => {
  world = await createWorld();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

type AnyAction = (input: unknown) => Promise<ActionResult<unknown>>;
const actions = Object.entries({ ...abstracts, ...crm, ...documents, ...finance, ...integrations, ...projects, ...settings, ...whatsapp }) as [string, AnyAction][];
const origin = { origin: "http://localhost:3101", host: "localhost:3101" };

describe("Workflow H: without a session", () => {
  it("every action refuses", async () => {
    signOut();
    expect(actions.length).toBeGreaterThan(55);
    for (const [name, run] of actions) expect([name, fails(await run({})).code]).toEqual([name, "UNAUTHENTICATED"]);
    jar.set(SESSION_COOKIE, "made-up-token");
    expect(fails(await crm.createLead({} as never)).code).toBe("UNAUTHENTICATED");
  });

  it("every private route refuses", async () => {
    signOut();
    const context = { params: Promise.resolve({ id: "x", key: "monthly-revenue" }) } as never;
    const request = (method = "GET") => new Request("http://localhost:3101/api/x?q=abc&source=clients", { method, headers: origin, ...(method === "GET" ? {} : { body: "{}" }) }) as never;
    const calls: Record<string, () => Promise<Response>> = {
      export: () => abstractExport.GET(request(), context),
      document: () => document.GET(request(), context),
      options: () => options.GET(request()),
      reports: () => reports.GET(request(), context),
      search: () => search.GET(request()),
      upload: () => uploads.POST(request("POST")),
      uploadFile: () => uploadFile.PUT(request("PUT"), context),
      uploadDone: () => uploadDone.POST(request("POST"), context),
      logo: () => logo.POST(request("POST")),
      media: () => media.GET(request(), context),
      templates: () => templates.GET(),
      cron: () => cron.GET(request()),
    };
    for (const [name, call] of Object.entries(calls)) expect([name, (await call()).status]).toEqual([name, 401]);
  });

  it("the daily job runs only with its secret", async () => {
    const response = await cron.GET(new Request("http://localhost:3101/api/cron/daily", { headers: { authorization: "Bearer test-cron-secret" } }));
    expect(response.status).toBe(200);
  });
});

describe("Roles", () => {
  it("a partner cannot change accounts, business settings or integrations", async () => {
    await signIn("two@test.local");
    const blocked: AnyAction[] = [settings.saveBusiness, settings.saveProfitRules, settings.saveUser, settings.issueTemporaryPassword, integrations.saveIntegration, integrations.testIntegration, integrations.finishOnboarding] as never;
    for (const run of blocked) expect(fails(await run({})).code).toBe("FORBIDDEN");
    expect((await logo.POST(new Request("http://localhost:3101/api/settings/logo", { method: "POST", headers: origin, body: "x" }) as never)).status).toBe(403);
    ok(await settings.saveProfile({ name: "Partner Two", email: "two@test.local", phone: "" }));
  });

  it("always leaves one owner, and removing access ends the session", async () => {
    const partner = await signIn("two@test.local");
    await signIn();
    const account = (id: string, changes: object) => settings.saveUser({ id, name: "Partner", email: `${id}@test.local`, phone: "", role: "OWNER", isActive: true, ...changes });
    expect(fails(await account(world.owner, { role: "PARTNER" })).code).toBe("FORBIDDEN");
    ok(await account(world.partner, { name: "Partner Two", email: "two@test.local", role: "PARTNER", isActive: false }));
    useSession(partner);
    expect(fails(await settings.signOutOthers({})).code).toBe("UNAUTHENTICATED");
    await expect(signIn("two@test.local")).rejects.toThrow("not correct");
    await signIn();
    ok(await account(world.partner, { name: "Partner Two", email: "two@test.local", role: "PARTNER" }));
  });
});

describe("Accounts", () => {
  it("answers the same for a wrong password and an unknown email, then slows guessing down", async () => {
    const attempt = async (email: string) => fails(await auth.login({ email, password: "wrong password" }));
    expect((await attempt("one@test.local")).error).toBe((await attempt("nobody@test.local")).error);
    for (let count = 0; count < 7; count += 1) await attempt("nobody@test.local");
    expect((await attempt("nobody@test.local")).code).toBe("RATE_LIMITED");
  });

  it("keeps only hashes of passwords and session tokens", async () => {
    const token = (await signIn()).get(SESSION_COOKIE)!;
    const user = await db.user.findUniqueOrThrow({ where: { id: world.owner }, include: { sessions: true } });
    expect(user.passwordHash).not.toContain(PASSWORD);
    expect(JSON.stringify(user.sessions)).not.toContain(token);
  });

  it("an expired session stops working", async () => {
    await signIn();
    await db.session.updateMany({ where: { userId: world.owner }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(fails(await settings.signOutOthers({})).code).toBe("UNAUTHENTICATED");
  });

  it("resets a password with the emailed link, once", async () => {
    const old = await signIn("two@test.local");
    signOut();
    const sent: { text: string; to: string[] }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => (sent.push(JSON.parse(String(init.body))), Response.json({ id: "1" }))));
    // Email is not set up yet, and the page has to say so.
    expect(fails(await auth.forgotPassword({ email: "two@test.local" })).code).toBe("NOT_CONFIGURED");
    Object.assign(process.env, { RESEND_API_KEY: "re_test", EMAIL_FROM: "Zenith <no-reply@test.local>" });
    ok(await auth.forgotPassword({ email: "two@test.local" }));
    ok(await auth.forgotPassword({ email: "nobody-here@test.local" }));
    expect(sent.map((email) => email.to)).toEqual([["two@test.local"]]);
    const link = new URL(/https?:\/\/\S+/.exec(sent[0]!.text)![0]);
    expect(link.pathname).toBe("/reset-password");
    const token = link.searchParams.get("token")!;
    const next = { token, password: "another long password", repeat: "another long password" };
    expect(fails(await auth.resetPassword({ ...next, repeat: "different" })).fields).toHaveProperty("repeat");
    ok(await auth.resetPassword(next));
    expect(fails(await auth.resetPassword(next)).code).toBe("INVALID");
    useSession(old);
    expect(fails(await settings.signOutOthers({})).code).toBe("UNAUTHENTICATED");
    await signIn("two@test.local", "another long password");
  });

  it("a temporary password must be replaced before anything else works", async () => {
    await signIn();
    const { password } = ok(await settings.issueTemporaryPassword({ id: world.partner }));
    await signIn("two@test.local", password);
    expect(fails(await settings.signOutOthers({})).code).toBe("FORBIDDEN");
    ok(await auth.changePassword({ current: password, password: PASSWORD, repeat: PASSWORD }));
    ok(await settings.signOutOthers({}));
  });
});

describe("Secrets and requests", () => {
  it("stores integration keys encrypted and never sends them back", async () => {
    await signIn();
    ok(await integrations.saveIntegration({ key: "ai", values: { provider: "anthropic", apiKey: "sk-secret-value" }, clear: [] }));
    const row = await db.integrationSetting.findUniqueOrThrow({ where: { key: "ai" } });
    expect(JSON.stringify(row)).not.toContain("sk-secret-value");
    expect((await getIntegration("ai")).apiKey).toBe("sk-secret-value");
    expect(JSON.stringify(await describeIntegration("ai"))).not.toContain("sk-secret-value");
    const log = await db.activityLog.findMany();
    expect(JSON.stringify(log, (_, value) => (typeof value === "bigint" ? String(value) : value))).not.toMatch(/sk-secret-value|another long password/);
    // An empty box keeps the saved key. Removing it is a separate choice.
    ok(await integrations.saveIntegration({ key: "ai", values: { provider: "anthropic", apiKey: "" }, clear: [] }));
    expect((await getIntegration("ai")).apiKey).toBe("sk-secret-value");
    ok(await integrations.saveIntegration({ key: "ai", values: {}, clear: ["apiKey"] }));
    expect((await getIntegration("ai")).apiKey).toBeUndefined();
  });

  it("takes a whole Google key file and a spreadsheet link, and says what is still missing", async () => {
    await signIn();
    const save = (values: Record<string, string>) => integrations.saveIntegration({ key: "googleSheets", values, clear: [] });
    expect(await save({ privateKey: '{ "type": "service_account", "private_key": "cut off' })).toMatchObject({ ok: false, fields: { privateKey: "Paste the whole file" } });
    expect(ok(await save({ spreadsheetId: "https://docs.google.com/spreadsheets/d/1AbC_d-9/edit?gid=0#gid=0" })).missing).toEqual(["Service account key file", "Service account email"]);
    expect(ok(await save({ privateKey: JSON.stringify({ type: "service_account", client_email: "sync@example.iam.gserviceaccount.com", private_key: "key-from-file" }) })).missing).toEqual([]);
    expect(await getIntegration("googleSheets")).toEqual({ clientEmail: "sync@example.iam.gserviceaccount.com", privateKey: "key-from-file", spreadsheetId: "1AbC_d-9" });
    expect(JSON.stringify(await describeIntegration("googleSheets"))).not.toContain("key-from-file");
  });

  it("blocks uploads started from another site", async () => {
    await signIn();
    const send = (headers: Record<string, string>) => uploads.POST(new Request("http://localhost:3101/api/uploads", { method: "POST", headers, body: JSON.stringify({ name: "a.txt", size: 1 }) }) as never);
    expect((await send({ origin: "https://evil.example", host: "localhost:3101" })).status).toBe(403);
    expect((await send({ ...origin, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await send(origin)).status).toBe(201);
  });

  it("does not return somebody else's unfinished upload", async () => {
    const pending = await db.document.findFirstOrThrow({ where: { status: "PENDING" } });
    const context = { params: Promise.resolve({ id: pending.id }) } as never;
    expect((await document.GET(new Request("http://localhost:3101/x") as never, context)).status).toBe(404);
    await signIn("two@test.local");
    expect((await uploadDone.POST(new Request("http://localhost:3101/x", { method: "POST", headers: origin }) as never, context)).status).toBe(404);
  });
});
