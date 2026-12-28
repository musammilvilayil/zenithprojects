import { expect, test } from "@playwright/test";
import { field } from "./helpers";

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("pages lead to the sign-in screen and data routes refuse", async ({ page, request }) => {
    for (const path of ["/", "/finance", "/partners", "/settings/accounts"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
    for (const path of ["/api/search?q=flow", "/api/options?source=clients&q=", "/api/reports/net-project-profit?format=csv", "/api/whatsapp/templates"]) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect([307, 401, 403], path).toContain(response.status());
    }
  });

  test("a wrong password gives no hint about which part was wrong", async ({ page }) => {
    await page.goto("/login");
    await field(page, "Email").fill("nobody@e2e.test");
    await field(page, "Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/email or password/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("second partner", () => {
  test.use({ storageState: ".data/e2e/partner.json" });

  test("cannot open owner settings", async ({ page }) => {
    for (const path of ["/settings/accounts", "/settings/business", "/settings/profit"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), path).toHaveText("Only the owner can open this page");
    }
  });

  test("sees integration status but no way to enter credentials", async ({ page }) => {
    await page.goto("/integrations");
    await expect(page.getByText("Not set up").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Set up|Change|Test) / })).toHaveCount(0);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });
});
