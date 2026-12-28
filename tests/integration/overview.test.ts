import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addFollowUp, createLead, saveCollege, saveReferral } from "@/actions/crm";
import { approveCommission, recordExpense, recordPayment, recordWithdrawal } from "@/actions/finance";
import { addChecklistItem, addInstallment, addMilestone, addTaskComment, createProject, deleteTask, saveTask, setProjectStatus, setTaskStatus } from "@/actions/projects";
import { saveNotificationPreferences } from "@/actions/settings";
import { GET as exportRoute } from "@/app/api/reports/[key]/route";
import { resolveRange } from "@/lib/dates";
import { REPORTS, type ReportKey } from "@/lib/reports";
import { getAttention, getDashboard } from "@/server/dashboard";
import { db } from "@/server/db";
import { getReceivables } from "@/server/finance/receivables";
import { buildSheets } from "@/server/integrations/export-data";
import { planUpsert } from "@/server/integrations/sheets";
import { checkDue } from "@/server/notifications/daily";
import { runReport } from "@/server/reports/run";
import { createWorld, expenseInput, freeze, leadInput, ok, paymentInput, projectInput, referralInput, signIn, withdrawalInput, type World } from "../support/world";

// 11:30 pm in India on 14 July, which is still 14 July there.
const NOW = "2026-07-14T18:00:00.000Z";
let world: World;
const ids: Record<string, string> = {};
const task = (changes: object = {}) => ({ title: "Task", description: "", projectId: "", parentId: "", assigneeId: "", startDate: "", dueDate: "", priority: "MEDIUM" as const, status: "TODO" as const, estimate: "", actual: "", ...changes });
const month = () => resolveRange({ range: "month" });
const RUPEE = 100n;

beforeAll(async () => {
  freeze(NOW);
  world = await createWorld();
  await signIn();
  const college = ok(await saveCollege({ name: "Example College", location: "", address: "", contactName: "", contactPhone: "", contactEmail: "", departments: "", notes: "" }));
  const referral = ok(await saveReferral(referralInput({ name: "=Ravi", college: college.id })));
  Object.assign(ids, { college: college.id, referral: referral.id });
  const make = async (key: string, changes: object) => {
    ids[key] = ok(await createProject(projectInput({ name: key, client: `new:Client ${key}`, confirmedOn: "2026-07-02", ...changes }))).id;
  };
  await make("late", { deadline: "2026-07-13", referralSource: "REFERRAL_PERSON", referralId: referral.id, college: college.id });
  await make("today", { deadline: "2026-07-14", agreed: "20000" });
  await make("soon", { deadline: "2026-07-18", agreed: "10000", priority: "URGENT" });
  await make("far", { deadline: "2026-12-01", agreed: "50000", confirmedOn: "2026-05-10" });
  await make("done", { deadline: "2026-07-01", status: "DELIVERED" });
});
afterAll(() => {
  vi.useRealTimers();
});

describe("Workflow E: deadlines", () => {
  it("counts and sorts by urgency, and leaves finished work out", async () => {
    const data = await getDashboard(month());
    expect(data.projects).toMatchObject({ overdue: 1, upcoming: 2, active: 4, completed: 1, confirmed: 4 });
    expect(data.deadlines.map((item) => item.name)).toEqual(["late", "today", "soon", "far"]);
    const items = await getAttention();
    expect(items[0]).toMatchObject({ key: "overdue", tone: "danger", detail: "late" });
    expect(items.find((item) => item.key === "deadlines")?.title).toContain("2 projects");
  });

  it("filters the money by date without changing what is owed now", async () => {
    ok(await recordPayment(paymentInput(ids.late!, "12000", { paidOn: "2026-07-05" })));
    ok(await recordPayment(paymentInput(ids.far!, "20000", { paidOn: "2026-05-12" })));
    ok(await recordExpense(expenseInput(ids.late!, "1000", { spentOn: "2026-07-06" })));
    ok(await recordExpense(expenseInput("", "750", { spentOn: "2026-07-07", category: "HOSTING" })));
    const thisMonth = (await getDashboard(month())).totals;
    const all = (await getDashboard(resolveRange({ range: "all" }))).totals;
    expect(thisMonth.collected).toBe(12_000n * RUPEE);
    expect(all.collected).toBe(32_000n * RUPEE);
    // Agreed value, cash collected and profit are three different numbers.
    expect(thisMonth.agreed).toBe(90_000n * RUPEE);
    expect(all.agreed).toBe(140_000n * RUPEE);
    expect(all.outstanding).toBe(108_000n * RUPEE);
    const empty = (await getDashboard(resolveRange({ range: "custom", from: "2026-01-01", to: "2026-01-31" }))).totals;
    expect(empty.collected).toBe(0n);
  });

  it("warns once per deadline, task, follow-up and late payment", async () => {
    const lead = ok(await createLead(leadInput({ clientName: "Follow me", enquiryDate: "2026-07-10" })));
    ok(await addFollowUp({ leadId: lead.id, dueOn: "2026-07-14", note: "", partnerId: "" }));
    ok(await saveTask(task({ title: "Write report", projectId: ids.soon, dueDate: "2026-07-12", assigneeId: world.partner2 })));
    ok(await addInstallment({ projectId: ids.today!, type: "ADVANCE", label: "", amount: "5000", dueOn: "2026-07-10" }));
    expect(await checkDue()).toBeGreaterThan(0);
    expect(await checkDue()).toBe(0);
    const mine = async (userId: string) => (await db.notification.findMany({ where: { userId } })).map((item) => item.type);
    expect(await mine(world.partner)).toEqual(expect.arrayContaining(["PROJECT_DEADLINE", "TASK_OVERDUE", "FOLLOW_UP_DUE", "PAYMENT_OVERDUE"]));
    // The task belongs to the other partner.
    expect(await mine(world.owner)).not.toContain("TASK_OVERDUE");
    expect((await getAttention()).map((item) => item.key)).toEqual(expect.arrayContaining(["overdue", "payments", "tasks", "deadlines", "followups", "approve"]));
    expect((await getReceivables()).find((item) => item.overdue > 0n)?.overdue).toBe(5000n * RUPEE);
  });

  it("respects a switched-off notification", async () => {
    ok(await saveNotificationPreferences({ preferences: [{ type: "TASK_OVERDUE", inApp: false, email: false }] }));
    ok(await saveTask(task({ title: "Quiet", dueDate: "2026-07-11", assigneeId: world.partner1 })));
    await checkDue();
    expect(await db.notification.count({ where: { userId: world.owner, type: "TASK_OVERDUE", readAt: null } })).toBe(0);
  });
});

describe("Tasks and progress", () => {
  it("works out project progress from its tasks", async () => {
    const first = ok(await saveTask(task({ title: "Build", projectId: ids.far })));
    ok(await saveTask(task({ title: "Test", projectId: ids.far })));
    const part = ok(await saveTask(task({ title: "Build the login", projectId: ids.far, parentId: first.id })));
    const progress = async () => (await db.project.findUniqueOrThrow({ where: { id: ids.far } })).progress;
    // A task with subtasks counts through them, so the two pieces of work here are the login and the test.
    ok(await setTaskStatus({ id: first.id, status: "COMPLETED" }));
    expect(await progress()).toBe(0);
    ok(await setTaskStatus({ id: part.id, status: "COMPLETED" }));
    expect(await progress()).toBe(50);
    ok(await addChecklistItem({ taskId: first.id, text: "Check on a phone" }));
    ok(await addTaskComment({ taskId: first.id, body: "Looks good" }));
    ok(await addMilestone({ projectId: ids.far!, title: "First demo", dueDate: "2026-08-01" }));
    ok(await deleteTask({ id: first.id }));
    expect(await db.projectTask.count({ where: { projectId: ids.far } })).toBe(1);
  });

  it("closes a project with its completion date", async () => {
    ok(await setProjectStatus({ id: ids.soon!, status: "COMPLETED" }));
    const project = await db.project.findUniqueOrThrow({ where: { id: ids.soon } });
    expect(project.completedOn?.toISOString().slice(0, 10)).toBe("2026-07-14");
    expect((await getDashboard(month())).projects.upcoming).toBe(1);
  });
});

describe("Reports", () => {
  beforeAll(async () => {
    const commission = await db.projectCommission.findFirstOrThrow({ where: { projectId: ids.late } });
    ok(await approveCommission({ commissionId: commission.id, note: "" }));
    ok(await recordWithdrawal(withdrawalInput(world.partner1, "1000", { withdrawnOn: "2026-07-09" })));
  });

  it("show the same totals as the dashboard", async () => {
    const range = resolveRange({ range: "all" });
    const { totals } = await getDashboard(range);
    const total = async (key: ReportKey, column: string) => (await runReport(key, { range: "all" })).totals?.[column];
    expect(await total("payment-collection", "amount")).toBe(totals.collected);
    expect(await total("outstanding-payments", "outstanding")).toBe(totals.outstanding);
    expect(await total("monthly-revenue", "collected")).toBe(totals.collected);
    expect(await total("monthly-revenue", "agreed")).toBe(totals.agreed);
    expect(await total("net-project-profit", "profit")).toBe(totals.projectProfit);
  });

  it("apply the college, referral and category filters", async () => {
    const rows = async (params: object) => (await runReport("project-revenue", { range: "all", ...params })).rows.length;
    expect(await rows({ college: ids.college })).toBe(1);
    expect(await rows({ referral: ids.referral })).toBe(1);
    expect(await rows({ category: "HARDWARE" })).toBe(0);
    expect(await rows({})).toBe(5);
  });

  it.each(Object.keys(REPORTS) as ReportKey[])("%s downloads as CSV, Excel and PDF", async (key) => {
    const signatures = { csv: "\ufeff", xlsx: "PK", pdf: "%PDF" };
    for (const [format, start] of Object.entries(signatures)) {
      const response = await exportRoute(new Request(`http://localhost:3101/api/reports/${key}?format=${format}&range=all`), { params: Promise.resolve({ key }) });
      expect([format, response.status]).toEqual([format, 200]);
      const bytes = Buffer.from(await response.arrayBuffer());
      expect(bytes.toString("utf8").startsWith(start)).toBe(true);
      expect(response.headers.get("content-disposition")).toContain(`${key}-2026-07-14.${format}`);
    }
  });

  it("cannot smuggle a formula into a spreadsheet", async () => {
    const response = await exportRoute(new Request("http://localhost:3101/api/reports/referral-performance?format=csv&range=all"), { params: Promise.resolve({ key: "referral-performance" }) });
    const text = await response.text();
    expect(text).toContain("'=Ravi");
    expect(text).not.toMatch(/(^|,)=Ravi/m);
  });
});

describe("Google Sheets export", () => {
  it("gives every record a permanent ID, so a second sync only updates", async () => {
    const sheets = await buildSheets();
    expect(sheets.map((sheet) => sheet.title)).toEqual(["Leads", "Referrals", "Projects", "Payments", "Expenses", "Commissions"]);
    for (const sheet of sheets) {
      const recordIds = sheet.rows.map((row) => String(row[0]));
      expect(recordIds.length).toBeGreaterThan(0);
      expect(new Set(recordIds).size).toBe(recordIds.length);
      for (const row of sheet.rows) expect(row).toHaveLength(sheet.header.length);
      expect(planUpsert(recordIds, sheet.rows)).toMatchObject({ appends: [], updates: { length: recordIds.length } });
      expect(planUpsert([], sheet.rows).appends).toHaveLength(recordIds.length);
    }
  });
});
