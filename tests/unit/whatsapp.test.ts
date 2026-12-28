import { describe, expect, it } from "vitest";
import { decrypt, encrypt, hmacSha256 } from "@/server/crypto";
import { classifyWithRules } from "@/server/whatsapp/classify";
import { windowEndsAt } from "@/server/whatsapp/inbox";
import { mergeSuggestion, verifySignature } from "@/server/whatsapp/webhook";

describe("signatures", () => {
  const body = new TextEncoder().encode('{"a":"é"}');
  it("accepts only the exact body signed with the app secret", () => {
    const header = `sha256=${hmacSha256("secret", body)}`;
    expect(verifySignature(body, header, "secret")).toBe(true);
    expect(verifySignature(new TextEncoder().encode('{"a":"e"}'), header, "secret")).toBe(false);
    expect(verifySignature(body, header, "other")).toBe(false);
    expect(verifySignature(body, header.slice(7), "secret")).toBe(false);
    expect(verifySignature(body, null, "secret")).toBe(false);
  });
});

describe("keyword suggestions", () => {
  it("copies details only when they are written down", () => {
    const found = classifyWithRules("Hi, I am Anu Joseph from Example Arts College. Need a BCA final year project, budget 15000. Referred by Ravi Menon", false);
    expect(found).toMatchObject({ category: "PROJECT_ENQUIRY", clientName: "Anu Joseph", college: "Example Arts College", course: "BCA", budget: "15000", referral: "Ravi Menon", confidence: "low" });
    expect(classifyWithRules("Need a project", false)).toMatchObject({ clientName: null, college: null, budget: null, referral: null });
  });

  it("does not let a short reply wipe an earlier enquiry", () => {
    const first = classifyWithRules("Need a BCA final year project, budget 15000", false);
    expect(mergeSuggestion(first, classifyWithRules("ok", false))).toMatchObject({ category: "PROJECT_ENQUIRY", course: "BCA", budget: "15000" });
  });
});

it("the reply window closes 24 hours after their last message", () => {
  expect(windowEndsAt(new Date("2026-12-01T10:00:00Z"))?.toISOString()).toBe("2026-12-02T10:00:00.000Z");
  expect(windowEndsAt(null)).toBeNull();
});

it("saved keys are encrypted and tampering is noticed", () => {
  process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  const sealed = encrypt("token-123");
  expect(sealed).not.toContain("token-123");
  expect(decrypt(sealed)).toBe("token-123");
  expect(() => decrypt(sealed.slice(0, -4) + "AAAA")).toThrow();
});
