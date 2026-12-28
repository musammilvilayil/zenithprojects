import { expect, test } from "@playwright/test";
import { watch } from "./helpers";

const MENU: [string, string][] = [
  ["Dashboard", "/"],
  ["Enquiries", "/enquiries"],
  ["Projects", "/projects"],
  ["Tasks & Deadlines", "/tasks"],
  ["Clients", "/clients"],
  ["Colleges", "/colleges"],
  ["Referrals", "/referrals"],
  ["Finance", "/finance"],
  ["Expenses", "/expenses"],
  ["Partner Accounts", "/partners"],
  ["Abstract Manager", "/abstracts"],
  ["Documents", "/documents"],
  ["Reports", "/reports"],
  ["Integrations", "/integrations"],
  ["Settings", "/settings"],
];

const OTHERS = [
  "/enquiries?view=board", "/enquiries/new", "/enquiries/duplicates", "/enquiries/whatsapp", "/projects?view=board", "/projects/new", "/tasks?view=board", "/tasks?view=calendar", "/tasks/new",
  "/clients/new", "/colleges/new", "/referrals/new", "/finance/payments", "/finance/payments/new", "/finance/due", "/finance/commissions", "/finance/ledger", "/expenses/new", "/partners?tab=withdrawals", "/partners?tab=settlements",
  "/abstracts/new", "/abstracts/upload", "/abstracts/uploads", "/abstracts/generated", "/abstracts/template", "/notifications", "/settings/business", "/settings/profit", "/settings/accounts", "/settings/notifications", "/settings/audit",
];

test("every page opens without errors and fits the screen", async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watch(page);
  const wide: string[] = [];
  await page.goto("/reports");
  const links = page.locator('main a[href^="/reports/"]');
  await expect(links).toHaveCount(14);
  const reports = await links.evaluateAll((items) => items.map((item) => new URL((item as HTMLAnchorElement).href).pathname));
  for (const path of [...MENU.map(([, href]) => href), ...OTHERS, ...reports]) {
    const before = problems.length;
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
    await expect(page.getByText(/something went wrong/i), path).toHaveCount(0);
    const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    if (content! > screen!) wide.push(`${path}: ${content} > ${screen}`);
    problems.splice(before, problems.length - before, ...problems.slice(before).map((problem) => `${path} ${problem}`));
  }
  expect(problems).toEqual([]);
  expect(wide).toEqual([]);
});

test("the menu reaches every section", async ({ page, isMobile }) => {
  await page.goto("/");
  for (const [label, href] of MENU) {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label }).click();
    await page.waitForURL((url) => url.pathname === href || (href === "/settings" && url.pathname.startsWith(href)));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});
