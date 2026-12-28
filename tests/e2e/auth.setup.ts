import { test as setup } from "@playwright/test";
import { signIn } from "./helpers";

setup("sign in as the owner", async ({ page }) => {
  await signIn(page, "OWNER");
  await page.context().storageState({ path: ".data/e2e/owner.json" });
});

setup("sign in as the second partner", async ({ page }) => {
  await signIn(page, "PARTNER");
  await page.context().storageState({ path: ".data/e2e/partner.json" });
});
