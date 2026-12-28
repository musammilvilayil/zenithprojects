import { expect, type Locator, type Page } from "@playwright/test";

type Scope = Page | Locator;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A form field by its visible label, with or without the "required" star. */
export const field = (scope: Scope, label: string) => scope.getByLabel(new RegExp(`^\\s*${escape(label)}\\s*\\*?\\s*$`));

/** Searches a picker and chooses the match, or adds the typed name when `add` is set. */
export async function pick(page: Page, scope: Scope, label: string, text: string, add = false): Promise<void> {
  await scope.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByPlaceholder(/^Search/).last().fill(text);
  await page.getByRole("option", { name: add ? `Add “${text}”` : text }).first().click();
}

export async function saved(page: Page, message: string): Promise<void> {
  await expect(page.getByText(message, { exact: true }).last()).toBeVisible();
}

/** The figure beside a label in a list of label and value pairs. */
export const figure = (scope: Scope, label: string) => scope.locator("dt", { hasText: new RegExp(`^${escape(label)}$`) }).locator("xpath=following-sibling::dd[1]");

/** Fails the test on any script error or failed request made by the app itself. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`error: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && problems.push(`console: ${message.text()}`));
  page.on("response", (response) => response.status() >= 400 && problems.push(`${response.status()} ${response.url()}`));
  return problems;
}

export async function signIn(page: Page, who: "OWNER" | "PARTNER"): Promise<void> {
  await page.goto("/login");
  await field(page, "Email").fill(process.env[`E2E_${who}_EMAIL`]!);
  await field(page, "Password").fill(process.env[`E2E_${who}_PASSWORD`]!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).not.toHaveURL(/login/);
}
