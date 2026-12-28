import { expect, test } from "@playwright/test";
import { field, pick, saved } from "./helpers";

test("an enquiry can be added, found and deleted on a phone", async ({ page }) => {
  await page.goto("/enquiries/new");
  await field(page, "Client name").fill("Phone Screen Client");
  await field(page, "Phone number").fill("9000000071");
  await pick(page, page, "College", "Phone Screen College", true);
  await page.getByRole("button", { name: "Save enquiry" }).click();
  await saved(page, "Enquiry saved");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Phone Screen Client");

  await page.goto("/enquiries?q=Phone+Screen");
  await expect(page.getByRole("link", { name: "Phone Screen Client" })).toBeVisible();
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(content).toBeLessThanOrEqual(screen!);

  await page.getByRole("button", { name: "Delete enquiry from Phone Screen Client" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await saved(page, "Enquiry deleted");
  await expect(page.getByRole("link", { name: "Phone Screen Client" })).toHaveCount(0);
});
