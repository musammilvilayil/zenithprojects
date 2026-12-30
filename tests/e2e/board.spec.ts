import { expect, test, type Locator, type Page } from "@playwright/test";
import { field, pick, saved, watch } from "./helpers";

const cell = (page: Page, college: string, step: string) => page.getByRole("region", { name: `${college}: ${step}`, exact: true });

async function drag(page: Page, card: Locator, to: Locator): Promise<void> {
  await card.scrollIntoViewIfNeeded();
  const [from, target] = [(await card.boundingBox())!, (await to.boundingBox())!];
  await page.mouse.move(from.x + 20, from.y + from.height - 6);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + from.height - 6, { steps: 4 });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await page.mouse.up();
}

test("a card goes from enquiry to handover on the board", async ({ page }, info) => {
  test.setTimeout(180_000);
  const phone = info.project.name === "phone";
  const college = `Board College ${info.project.name}`;
  const client = `Board Client ${info.project.name}`;
  const project = `Board Project ${info.project.name}`;
  const dialog = page.getByRole("dialog");
  const problems = watch(page);

  /** Drags with the mouse on a computer, and uses the card's arrow on a phone. */
  async function move(name: string, step: string): Promise<void> {
    if (phone) {
      await page.getByRole("button", { name: `Move ${name}`, exact: true }).click();
      await page.getByRole("menuitem", { name: step, exact: true }).click();
    } else await drag(page, page.getByRole("region", { name: new RegExp(`^${college}: `) }).getByRole("listitem").filter({ hasText: name }), cell(page, college, step));
  }

  await page.goto("/enquiries/new");
  await field(page, "Client name").fill(client);
  await field(page, "Phone number").fill(phone ? "9000000301" : "9000000302");
  await field(page, "Amount quoted").fill("5000");
  await pick(page, page, "College", college, true);
  await page.getByRole("button", { name: "Save enquiry" }).click();
  await saved(page, "Enquiry saved");

  await page.goto("/board");
  await expect(cell(page, college, "Enquiry").getByRole("link", { name: client })).toBeVisible();
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(content).toBeLessThanOrEqual(screen!);

  await test.step("dropping an enquiry on a step makes it a project there", async () => {
    await move(client, "Confirmed");
    await expect(field(dialog, "Agreed amount")).toHaveValue("5000");
    await expect(field(dialog, "Put it in")).toHaveValue("CONFIRMED");
    await field(dialog, "Project name").fill(project);
    await dialog.getByRole("button", { name: "Create project" }).click();
    await saved(page, "Project created");
    await expect(cell(page, college, "Confirmed").getByRole("link", { name: project })).toBeVisible();
    await expect(cell(page, college, "Enquiry").getByRole("listitem")).toHaveCount(0);
  });

  await test.step("the advance step records the money", async () => {
    await move(project, "Advance paid");
    await field(dialog, "Amount").fill("2000");
    await dialog.getByRole("button", { name: "Record payment" }).click();
    await saved(page, "Payment recorded");
    await expect(cell(page, college, "Advance paid").getByText("₹2,000 paid")).toBeVisible();
    await expect(cell(page, college, "Advance paid").getByText("₹3,000 to collect")).toBeVisible();
  });

  await test.step("later steps only change the status, and can be undone", async () => {
    await move(project, "Handed over");
    await saved(page, `${project} moved to Handed over`);
    await expect(cell(page, college, "Handed over").getByRole("link", { name: project })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(cell(page, college, "Advance paid").getByRole("link", { name: project })).toBeVisible();
    await move(project, "Project work");
    await expect(cell(page, college, "Project work").getByRole("link", { name: project })).toBeVisible();
  });

  if (!phone) {
    await test.step("a project cannot become an enquiry again", async () => {
      await move(project, "Enquiry");
      await expect(page.getByText("This is already a project, so it cannot go back to an enquiry.")).toBeVisible();
      await expect(cell(page, college, "Project work").getByRole("link", { name: project })).toBeVisible();
    });
  }

  await page.getByRole("link", { name: "All together" }).click();
  await expect(page.getByRole("region", { name: "Project work", exact: true }).getByRole("link", { name: project })).toBeVisible();
  expect(problems).toEqual([]);
});

test("an enquiry can be converted from the list", async ({ page }, info) => {
  const client = `List Client ${info.project.name}`;
  await page.goto("/enquiries/new");
  await field(page, "Client name").fill(client);
  await field(page, "Phone number").fill(info.project.name === "phone" ? "9000000303" : "9000000304");
  await page.getByRole("button", { name: "Save enquiry" }).click();
  await saved(page, "Enquiry saved");
  await page.goto(`/enquiries?q=${encodeURIComponent(client)}`);
  await page.getByRole("button", { name: `Convert the enquiry from ${client}` }).click();
  const dialog = page.getByRole("dialog");
  await field(dialog, "Project name").fill(`${client} project`);
  await field(dialog, "Agreed amount").fill("4000");
  await field(dialog, "Put it in").selectOption("ADVANCE");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await expect(dialog.getByText("Enter the advance you received")).toBeVisible();
  await field(dialog, "Advance received").fill("1500");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await saved(page, "Project created");
  await expect(page.getByText("In projects").filter({ visible: true })).toBeVisible();
});
