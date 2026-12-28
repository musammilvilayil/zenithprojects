import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { saved } from "./helpers";

const SOURCE = `EXAMPLE COLLEGE OF ENGINEERING, KOLLAM
Department of Computer Science and Engineering
Academic Year 2025-2026
PROJECT ABSTRACT
CROP DISEASE DETECTION USING DEEP LEARNING
Submitted by
Anjali Krishnan (ECE21CS045)
Guide: Dr. Meera Nair
Abstract
Farmers lose a large part of each harvest to leaf diseases that are noticed too late. This project detects common diseases from a phone photo of a leaf.
Problem Statement
Manual inspection is slow, and experts are not available in every village.
Objectives
1. Identify leaf diseases from a photo
2. Suggest a treatment for each disease
Proposed System
A mobile app sends the photo to a server, where a trained network returns the disease and its confidence.
Technologies Used
Python, TensorFlow, Flutter, PostgreSQL`;
const PRIVATE = /Anjali|Krishnan|Meera|EXAMPLE COLLEGE|ECE21CS|2025-2026/i;

test("an old abstract becomes a clean Zenith abstract in PDF and Word", async ({ page }) => {
  await page.goto("/abstracts/upload");
  await page.getByLabel("Choose an abstract").setInputFiles({ name: "old-abstract.txt", mimeType: "text/plain", buffer: Buffer.from(SOURCE) });
  await page.waitForURL(/\/abstracts\/review\//);
  await expect(page.getByLabel(/^Project title/)).toHaveValue(/crop disease detection/i);
  const values = await page.locator("form input, form textarea").evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value).join("\n"));
  expect(values).not.toMatch(PRIVATE);

  await page.getByRole("button", { name: "Save to library" }).click();
  await saved(page, "Saved to the idea library");
  await page.waitForURL(/\/abstracts\/(?!review)[^/]+$/);

  await page.getByRole("button", { name: "Create Zenith abstract" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create abstract" }).click();
  await page.waitForURL(/\/abstracts\/generated\//);
  await expect(page.getByText("College or personal details are still in the text")).toHaveCount(0);
  for (const [label, extension, magic] of [["PDF", "pdf", "%PDF"], ["Word", "docx", "PK"]] as const) {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label, exact: true }).click()]);
    const path = `.data/e2e/exports/abstract.${extension}`;
    await file.saveAs(path);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
    expect(readFileSync(path).subarray(0, magic.length).toString("latin1")).toBe(magic);
  }
});
