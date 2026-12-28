import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extensionOf, matchesType } from "@/lib/files";
import { can, PERMISSIONS } from "@/lib/permissions";
import { nameKey, phoneKey, similarity } from "@/lib/text";
import { csvCell } from "@/server/reports/export";

describe("matching people", () => {
  it("treats the ways of writing a phone number as one", () => {
    const forms = ["9400012345", "+91 94000 12345", "91-9400012345", "094000 12345"];
    expect(new Set(forms.map(phoneKey)).size).toBe(1);
    expect(phoneKey("")).toBeNull();
    expect(nameKey("  Ravi   MENON ")).toBe(nameKey("ravi menon"));
    expect(similarity("Krishnan Anjali", "anjali krishnan")).toBe(1);
    expect(similarity("Anjali Krishnan", "Bipin Das")).toBe(0);
    expect(similarity("Crop Disease Detection System", "Detection of crop disease using an app")).toBe(1);
  });
});

describe("files", () => {
  it("goes by the content, not only the name", () => {
    expect(extensionOf("report.PDF")).toBe("pdf");
    expect(extensionOf("run.exe")).toBeNull();
    expect(matchesType("pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(matchesType("pdf", new TextEncoder().encode("<html>"))).toBe(false);
    expect(matchesType("txt", new Uint8Array([72, 0, 105]))).toBe(false);
  });
});

describe("exports", () => {
  it("quotes text and defuses formulas, and leaves numbers alone", () => {
    expect(csvCell('a "b", c', "text")).toBe('"a ""b"", c"');
    expect(csvCell("=HYPERLINK()", "text")).toBe("'=HYPERLINK()");
    expect(csvCell(-50_000n, "money")).toBe("-500");
  });
});

describe("permissions", () => {
  it("keeps settings, accounts and integration keys for owners", () => {
    const ownerOnly = (Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((permission) => !can("PARTNER", permission));
    expect(ownerOnly.sort()).toEqual(["integrations.manage", "settings.manage", "users.manage"]);
  });
});

describe("browser code", () => {
  it("never imports server code, except for types, and never reads a private setting", () => {
    const files = (folder: string): string[] => readdirSync(folder).flatMap((name) => {
      const full = path.join(folder, name);
      return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
    });
    const client = files("src").filter((file) => !file.includes("generated") && /^["']use client["']/.test(readFileSync(file, "utf8")));
    expect(client.length).toBeGreaterThan(20);
    for (const file of client) {
      const source = readFileSync(file, "utf8");
      expect([file, source.match(/^import (?!type\b).*from "@\/(?:server|generated)[^"]*"/gm)]).toEqual([file, null]);
      expect([file, source.match(/process\.env\.(?!NODE_ENV|NEXT_PUBLIC_)\w+/g)]).toEqual([file, null]);
    }
  });
});
