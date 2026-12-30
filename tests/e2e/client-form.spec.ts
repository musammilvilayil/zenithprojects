import { expect, test } from "@playwright/test";
import { field, signIn, watch } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

const ABSTRACT = "TITLE\nLibrary Seat Finder\n\nABSTRACT\nThis project shows free seats in a college library with small sensors and a web page. Students save time and staff see how busy each room is.\n";

test("a client sends an abstract without signing in, and it becomes an enquiry", async ({ page }, info) => {
  const problems = watch(page);
  const name = `Form Client ${info.project.name}`;
  await page.goto("/start");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tell us about your project");

  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(page.getByText("Choose one of these")).toBeVisible();

  await field(page, "Your name").fill(name);
  await field(page, "Phone number").fill(info.project.name === "phone" ? "9000000201" : "9000000202");
  await field(page, "Type of work").selectOption("BTECH");
  await field(page, "College").fill("Form Test College");
  await field(page, "Department").fill("Computer Science");
  await page.getByRole("radio", { name: /I have an abstract/ }).check();
  await page.locator('input[type="file"]').setInputFiles({ name: "seat-finder.txt", mimeType: "text/plain", buffer: Buffer.from(ABSTRACT) });
  await expect(page.getByText(/seat-finder\.txt \(/)).toBeVisible();
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(content).toBeLessThanOrEqual(screen!);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Thank you, ${name}`);
  expect(problems).toEqual([]);

  // The partner sees it with its file, and the project form can read it.
  await signIn(page, "OWNER");
  await page.goto(`/enquiries?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).first().click();
  await expect(page.getByText("seat-finder", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Client form").first()).toBeVisible();
  // Its details were read while the client was still looking at the thank-you page.
  await expect(page.getByText("Library Seat Finder").first()).toBeVisible();
  await expect(page.getByText(/^This project shows free seats/)).toBeVisible();
  await page.getByRole("link", { name: "Convert to project" }).click();
  await expect(field(page, "Project name")).toHaveValue("Library Seat Finder");
});

test("a client without an idea says what they like, and partners can share the link", async ({ page }, info) => {
  const name = `Idea Client ${info.project.name}`;
  await page.goto("/start");
  await field(page, "Your name").fill(name);
  await field(page, "Phone number").fill(info.project.name === "phone" ? "9000000203" : "9000000204");
  await field(page, "Type of work").selectOption("BCA");
  await field(page, "College").fill("Form Test College");
  await page.getByRole("radio", { name: /I don't have an idea yet/ }).check();
  await page.getByRole("checkbox", { name: "Mobile app" }).check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/with some project ideas/)).toBeVisible();

  await signIn(page, "PARTNER");
  await page.goto(`/enquiries?q=${encodeURIComponent(name)}`);
  await page.getByRole("button", { name: "Client form" }).click();
  await expect(page.getByLabel("Form link")).toHaveValue(/\/start$/);
  await expect(page.getByRole("link", { name: "Share on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name }).first().click();
  await expect(page.getByText("Needs an idea").first()).toBeVisible();
  await expect(page.getByText(/Interested in: Mobile app/).first()).toBeVisible();
});
