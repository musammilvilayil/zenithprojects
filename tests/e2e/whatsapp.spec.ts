import { expect, test, type Page } from "@playwright/test";
import { field, saved } from "./helpers";

async function addChat(page: Page, name: string, phone: string, body: string) {
  await page.goto("/enquiries/whatsapp");
  await page.getByRole("button", { name: "Add chat by hand" }).click();
  const dialog = page.getByRole("dialog");
  await field(dialog, "Name").fill(name);
  await field(dialog, "WhatsApp number").fill(phone);
  await field(dialog, "What they wrote").fill(body);
  await dialog.getByRole("button", { name: "Add chat" }).click();
  await page.waitForURL(/[?&]c=/);
}

test("the inbox says plainly that WhatsApp is not connected", async ({ page }) => {
  await page.goto("/enquiries/whatsapp");
  await expect(page.getByText("WhatsApp is not set up yet")).toBeVisible();
  await page.goto("/integrations");
  await expect(page.getByText("Not set up").first()).toBeVisible();
});

test("a chat becomes a lead only after a person says so", async ({ page }) => {
  await addChat(page, "Chat Student", "9000000011", "Hello, I need a final year project on machine learning. What is the cost?");
  await page.goto("/enquiries?q=Chat+Student");
  await expect(page.getByRole("link", { name: "Chat Student" })).toHaveCount(0);

  await page.goto("/enquiries/whatsapp?q=Chat+Student");
  await page.getByRole("link", { name: /Chat Student/ }).first().click();
  await page.getByRole("link", { name: "Create lead" }).click();
  await expect(field(page, "Client name")).toHaveValue("Chat Student");
  // Nobody said who referred them, so the source is not guessed.
  await expect(page.getByRole("combobox", { name: "Referral person" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save enquiry" }).click();
  await saved(page, "Enquiry saved");
  await page.goto("/enquiries?q=Chat+Student");
  await expect(page.getByRole("link", { name: "Chat Student" })).toBeVisible();

  await test.step("deleting it asks first, then frees the chat", async () => {
    await page.getByRole("button", { name: "Delete enquiry from Chat Student" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("link", { name: "Chat Student" })).toBeVisible();
    await page.getByRole("button", { name: "Delete enquiry from Chat Student" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await saved(page, "Enquiry deleted");
    await expect(page.getByRole("link", { name: "Chat Student" })).toHaveCount(0);
    await page.goto("/enquiries/whatsapp?q=Chat+Student");
    await page.getByRole("link", { name: /Chat Student/ }).first().click();
    await expect(page.getByRole("link", { name: "Create lead" })).toBeVisible();
  });
});

test("a rejected chat creates no lead", async ({ page }) => {
  await addChat(page, "Chat Seller", "9000000012", "Best SEO offer, 50% discount today only");
  await page.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reject" }).click();
  await saved(page, "Rejected. No lead was created");
  await page.goto("/enquiries?q=Chat+Seller");
  await expect(page.getByRole("link", { name: "Chat Seller" })).toHaveCount(0);
});
