import { expect, test } from "@playwright/test";
import { field, pick, saved, signIn, watch } from "./helpers";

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
  await pick(page, page, "College", `Form Test College ${info.project.name}`, true);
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

test("a partner adds an enquiry from the abstract and types only the rest", async ({ page }, info) => {
  const student = info.project.name === "phone" ? "Nimisha Rajan" : "Gokul Suresh";
  const phone = info.project.name === "phone" ? "9000000211" : "9000000212";
  const text = `WALK IN COLLEGE OF ENGINEERING, KOLLAM\nDepartment of Computer Science and Engineering\nAcademic Year 2026-2027\nPROJECT ABSTRACT\nBUS PASS RENEWAL SYSTEM\nSubmitted by\n${student} (WCE23CS045)\nGuide: Dr. Meera Nair\nAbstract\nStudents stand in long queues to renew a bus pass. This project lets them renew it on the web and shows the pass on a phone.\nTechnologies Used\nPython, PostgreSQL`;
  await signIn(page, "PARTNER");
  await page.goto("/enquiries/new");
  await field(page, "Phone number").fill(phone);
  await page.getByLabel("Upload the abstract").setInputFiles({ name: "bus-pass.txt", mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.getByText("Filled in from bus-pass.txt")).toBeVisible();
  await expect(field(page, "Client name")).toHaveValue(student);
  await expect(field(page, "Phone number")).toHaveValue(phone);
  await expect(field(page, "Project title")).toHaveValue(/bus pass renewal system/i);
  await expect(field(page, "Requirements")).toHaveValue(/^Students stand in long queues/);
  await expect(field(page, "Academic year")).toHaveValue("2026-27");
  await expect(page.getByRole("combobox", { name: "College", exact: true })).toContainText("Walk in College of Engineering", { ignoreCase: true });
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(content).toBeLessThanOrEqual(screen!);
  await page.screenshot({ path: `.data/e2e/enquiry-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Save enquiry" }).click();
  await saved(page, "Enquiry saved");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(student);
  await expect(page.getByText("bus-pass", { exact: false }).first()).toBeVisible();
});

test("a client without an idea says what they like, and partners can share the link", async ({ page, browser }, info) => {
  const name = `Idea Client ${info.project.name}`;
  // A college a partner added is in the list, and the name an earlier client typed is not.
  const college = `Listed College ${info.project.name}`;
  const partner = await browser.newPage();
  await signIn(partner, "PARTNER");
  await partner.goto("/colleges");
  await partner.getByRole("button", { name: /^Add/ }).click();
  await partner.getByRole("menuitem", { name: "New college" }).click();
  await field(partner, "College name").fill(`Lsted Colege ${info.project.name}`);
  await partner.getByRole("button", { name: "Save college" }).click();
  await saved(partner, "College saved");
  // Its name can be put right from the list.
  await partner.goto("/colleges?q=Lsted");
  await partner.getByRole("link", { name: `Edit Lsted Colege ${info.project.name}` }).click();
  await field(partner, "College name").fill(college);
  await partner.getByRole("button", { name: "Save changes" }).click();
  await expect(partner.getByRole("heading", { level: 1 })).toHaveText(college);
  await partner.close();

  await page.goto("/start");
  await field(page, "Your name").fill(name);
  await field(page, "Phone number").fill(info.project.name === "phone" ? "9000000203" : "9000000204");
  await field(page, "Type of work").selectOption("BCA");
  await page.getByRole("combobox", { name: "College", exact: true }).click();
  await expect(page.getByRole("option", { name: college })).toBeVisible();
  await expect(page.getByRole("option", { name: /Form Test College/ })).toHaveCount(0);
  await page.screenshot({ path: `.data/e2e/start-college-${info.project.name}.png` });
  await page.keyboard.press("Escape");
  await pick(page, page, "College", college);
  await expect(page.getByRole("combobox", { name: "College", exact: true })).toHaveText(college);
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
