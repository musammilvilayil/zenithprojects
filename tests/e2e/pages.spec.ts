import { expect, test } from "@playwright/test";
import { watch } from "./helpers";

const MENU: [string, string][] = [
  ["Dashboard", "/"],
  ["Enquiries", "/enquiries"],
  ["Projects", "/projects"],
  ["Tasks", "/tasks"],
  ["People", "/clients"],
  ["Finance", "/finance"],
  ["Abstracts", "/abstracts"],
  ["Documents", "/documents"],
  ["Reports", "/reports"],
  ["Settings", "/settings"],
];

/** Sections that share a menu item and are opened with its tabs. */
const TABS: [string, string, string][] = [
  ["People", "Colleges", "/colleges"],
  ["People", "Referrals", "/referrals"],
  ["Finance", "Expenses", "/expenses"],
  ["Finance", "Partner accounts", "/partners"],
  ["Settings", "Integrations", "/integrations"],
];

const OTHERS = [
  "/board", "/board?view=all", "/enquiries?view=board", "/enquiries/new", "/enquiries/duplicates", "/enquiries/whatsapp", "/projects?view=board", "/projects/new", "/tasks?view=board", "/tasks?view=calendar", "/tasks/new",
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
  for (const path of [...MENU.map(([, href]) => href), ...TABS.map(([, , href]) => href), ...OTHERS, ...reports]) {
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

test("the menu and its tabs reach every section", async ({ page, isMobile }) => {
  await page.goto("/");
  const menu = async (label: string) => {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    return page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label });
  };
  for (const [label, href] of MENU) {
    await (await menu(label)).click();
    await page.waitForURL((url) => url.pathname === href);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  for (const [item, tab, href] of TABS) {
    await (await menu(item)).click();
    await page.getByRole("navigation", { name: `${item} sections` }).getByRole("link", { name: tab }).click();
    await page.waitForURL((url) => url.pathname === href);
    await expect(page.getByRole("navigation", { name: `${item} sections` }).getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("navigation", { name: `${item} sections` }).getByRole("link", { name: tab })).toBeInViewport({ ratio: 0.9 });
    // The menu still shows where you are.
    await expect(await menu(item)).toHaveAttribute("aria-current", "page");
    if (isMobile) await page.keyboard.press("Escape");
  }
});
