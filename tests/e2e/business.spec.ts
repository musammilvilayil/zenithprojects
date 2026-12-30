import { expect, test } from "@playwright/test";
import { field, figure, pick, saved } from "./helpers";

/** One job from enquiry to partner payout, done only through the screens. */
test("enquiry, project, payments, commission, settlement and withdrawal", async ({ page }) => {
  test.setTimeout(240_000);

  await test.step("add a referral person on 10%", async () => {
    await page.goto("/referrals/new");
    await field(page, "Name").fill("Flow Referrer");
    await field(page, "Commission type").selectOption("PERCENTAGE");
    await field(page, "Commission rate").fill("10");
    await field(page, "Calculated on").selectOption("COLLECTED_PAYMENTS");
    await page.getByRole("button", { name: "Save referral person" }).click();
    await saved(page, "Referral person saved");
  });

  await test.step("a form with mistakes is refused and says why", async () => {
    await page.goto("/enquiries/new");
    await page.getByRole("button", { name: "Save enquiry" }).click();
    await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
    await expect(field(page, "Client name")).toHaveAttribute("aria-invalid", "true");
  });

  await test.step("add the enquiry", async () => {
    await field(page, "Client name").fill("Flow Client");
    await field(page, "Phone number").fill("9000000001");
    await field(page, "Requirements").fill("Attendance system with face recognition");
    await field(page, "Amount quoted").fill("30,000");
    await pick(page, page, "College", "Flow College", true);
    await pick(page, page, "Department", "Computer Science", true);
    await field(page, "Came through").selectOption("REFERRAL_PERSON");
    await pick(page, page, "Referral person", "Flow Referrer");
    await page.getByRole("button", { name: "Save enquiry" }).click();
    await saved(page, "Enquiry saved");
  });

  await test.step("convert it, keeping every detail", async () => {
    await page.getByRole("link", { name: "Convert to project" }).click();
    await expect(field(page, "Agreed amount")).toHaveValue("30000");
    await page.getByLabel("Upload the abstract").setInputFiles({
      name: "student-abstract.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("OTHER COLLEGE OF ENGINEERING, KOLLAM\nDepartment of Electronics\nAcademic Year 2025-2026\nFLOW ATTENDANCE SYSTEM\nSubmitted by\nSample Student (ECE21CS045)\nBachelor of Technology\nAbstract\nTeachers lose class time to the roll call. This web application marks each student from one photo of the room.\nTechnologies: Python, React"),
    });
    // The first reading also loads the file reader on the server.
    await expect(page.getByText("Filled in from student-abstract.txt")).toBeVisible({ timeout: 30_000 });
    await expect(field(page, "Project name")).toHaveValue("Flow Attendance System");
    await expect(field(page, "Course")).toHaveValue("BTech");
    await expect(field(page, "Academic year")).toHaveValue("2025-26");
    await expect(field(page, "Description")).toHaveValue(/^Attendance system with face recognition[\s\S]*roll call[\s\S]*Technologies: Python, React$/);
    await expect(field(page, "Notes")).toHaveValue(/Students: Sample Student/);
    // What came with the enquiry is kept, and the difference is pointed out.
    await expect(page.getByText("The abstract says something else for: College")).toBeVisible();
    await expect(field(page, "College")).toHaveText(/Flow College/);
    await expect(field(page, "Department")).toHaveText(/Computer Science/);
    await page.getByRole("button", { name: "Convert to project" }).click();
    await saved(page, "Project created");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flow Attendance System");
    await expect(page.getByText("Attendance system with face recognition")).toBeVisible();
    for (const name of ["Flow Client", "Flow College", "Flow Referrer"]) await expect(page.getByRole("link", { name })).toBeVisible();
  });

  const project = new URL(page.url()).pathname;
  const dialog = page.getByRole("dialog");

  await test.step("record three payments of 10,000", async () => {
    await page.goto(`${project}?tab=finance`);
    for (const type of ["ADVANCE", "SECOND_INSTALLMENT", "FINAL_PAYMENT"]) {
      await page.getByRole("button", { name: "Record payment" }).click();
      await field(dialog, "Payment type").selectOption(type);
      await field(dialog, "Amount").fill("10000");
      await dialog.getByRole("button", { name: "Record payment" }).click();
      const same = dialog.getByRole("button", { name: "Save anyway" });
      await expect(same.or(page.getByText("Payment recorded", { exact: true })).first()).toBeVisible();
      if (await same.isVisible()) await same.click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText("Payment recorded", { exact: true })).toHaveCount(0, { timeout: 15_000 });
    }
    await expect(page.getByRole("table", { name: "Payments" }).getByRole("row")).toHaveCount(4);
  });

  await test.step("record a project expense of 2,000", async () => {
    await page.getByRole("button", { name: "Record expense" }).click();
    await field(dialog, "What was bought").fill("Cloud hosting");
    await field(dialog, "Amount").fill("2000");
    await dialog.getByRole("button", { name: "Record expense" }).click();
    await saved(page, "Expense recorded");
  });

  await test.step("approve the commission, which is only then deducted", async () => {
    await expect(figure(page, "Profit to share")).toHaveText("₹28,000");
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Approve" }).click();
    await saved(page, "Commission approved");
    await expect(figure(page, "Profit to share")).toHaveText("₹25,000");
    await expect(page.getByText("₹12,500")).toHaveCount(2);
  });

  await test.step("pay the commission", async () => {
    await page.getByRole("button", { name: "Record payout" }).click();
    await expect(field(dialog, "Amount paid")).toHaveValue("3000");
    await dialog.getByRole("button", { name: "Record payout" }).click();
    await saved(page, "Commission payment recorded");
    await expect(page.getByRole("table", { name: "Commissions" }).getByText("Paid", { exact: true }).last()).toBeVisible();
  });

  await test.step("settle the split", async () => {
    await page.getByRole("button", { name: "Settle split" }).click();
    await dialog.getByRole("button", { name: "Settle split" }).click();
    await saved(page, "Profit split settled");
    await expect(page.getByText("₹12,500 settled")).toHaveCount(2);
  });

  await test.step("a withdrawal lowers only that partner's balance", async () => {
    await page.goto("/partners");
    // Other tests add projects too, so this compares with the balances from before.
    const balance = (partner: number) => page.getByText("Profit not withdrawn yet").nth(partner).locator("xpath=following-sibling::*[1]");
    await expect(balance(1)).toHaveText(/^₹/);
    const [first, second] = [await balance(0).innerText(), await balance(1).innerText()];
    const rupees = Number(first.replace(/[₹,]/g, ""));
    expect(rupees).toBeGreaterThanOrEqual(12500);
    await page.getByRole("button", { name: "Record withdrawal" }).first().click();
    await field(dialog, "Amount").fill("5000");
    await dialog.getByRole("button", { name: "Record withdrawal" }).click();
    await saved(page, "Withdrawal recorded");
    await expect(balance(0)).toHaveText(`₹${(rupees - 5000).toLocaleString("en-IN")}`);
    await expect(balance(1)).toHaveText(second);
  });

  await test.step("payments cannot be deleted, only reversed with a reason", async () => {
    await page.goto(`${project}?tab=finance`);
    const payments = page.getByRole("table", { name: "Payments" });
    await expect(page.getByRole("button", { name: /delete/i })).toHaveCount(0);
    await payments.getByRole("button", { name: "Reverse" }).first().click();
    await dialog.getByRole("button", { name: "Reverse entry" }).click();
    await expect(field(dialog, "Reason")).toHaveAttribute("aria-invalid", "true");
    await field(dialog, "Reason").fill("Entered twice");
    await dialog.getByRole("button", { name: "Reverse entry" }).click();
    await saved(page, "Entry reversed");
    await expect(payments.getByText("Reversed")).toBeVisible();
    await expect(payments.getByRole("row")).toHaveCount(5);
  });

  await test.step("the dashboard and the exports show the same job", async () => {
    await page.goto("/");
    await page.getByText("More figures and recent activity").click();
    await expect(page.getByText("Flow Attendance System").first()).toBeVisible();
    await page.goto("/reports/net-project-profit");
    await expect(page.getByRole("link", { name: /Flow Attendance System/ }).first()).toBeVisible();
    for (const [label, extension] of [["CSV", "csv"], ["Excel", "xlsx"], ["PDF", "pdf"]] as const) {
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: label }).or(page.getByRole("button", { name: label })).first().click()]);
      expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
      await file.saveAs(`.data/e2e/exports/report.${extension}`);
    }
  });
});

test("a task without a due date is still found by search", async ({ page }) => {
  await page.goto("/tasks/new");
  await field(page, "Task").fill("Browser test task");
  await field(page, "Priority").selectOption("HIGH");
  await page.getByRole("button", { name: "Add task" }).click();
  await saved(page, "Task added");
  await page.goto("/tasks?view=board");
  await expect(page.getByText("Browser test task")).toBeVisible();
  await page.goto("/tasks?q=Browser+test");
  await page.getByRole("link", { name: "Look in all tasks" }).click();
  await page.getByRole("link", { name: "Browser test task" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Browser test task");
});
