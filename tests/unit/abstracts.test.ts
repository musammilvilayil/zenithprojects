import { describe, expect, it } from "vitest";
import { matchHeading, parseAbstract } from "@/lib/abstracts/parse";
import { findInstitutional, scrubText } from "@/lib/abstracts/scrub";

describe("removing college and student details", () => {
  it.each([
    ["Guide: Dr. A. Kumar", "guide"],
    ["Register No: TKM21CS045", "register number"],
    ["Contact 94000 12345 or test@example.com", "contact"],
    ["Prepared at St. Example College of Engineering, Kollam", "college"],
    ["Academic Year 2025-26", "academic year"],
  ])("finds it in “%s”", (line, kind) => {
    const result = scrubText(line);
    expect(result.excluded.map((item) => item.kind)).toContain(kind);
    expect(findInstitutional(result.text)).toEqual([]);
  });

  it.each(["A college management system for students", "The university portal lists every course", "Reads 2048 samples a second over I2C", "Uses ESP32 and a DHT22 sensor", "Accuracy rose from 81 to 94 percent"])("leaves ordinary text alone: %s", (line) => {
    expect(scrubText(line)).toEqual({ text: line, excluded: [] });
  });
});

describe("reading the structure", () => {
  it("knows headings in the usual styles", () => {
    expect(matchHeading("3. PROPOSED SYSTEM")?.key).toBe("proposedSystem");
    expect(matchHeading("Technologies Used: Python, React")).toEqual({ key: "technologies", rest: "Python, React" });
    expect(matchHeading("## Objectives")?.key).toBe("objectives");
    expect(matchHeading("The system was tested in two villages.")).toBeNull();
  });

  it("copies what is there, leaves the rest empty and asks for a check when unsure", () => {
    const parsed = parseAbstract("SMART WATER METER\nAbstract\nThis project measures household water use with a flow sensor and shows it on a phone.\nObjectives\n1. Measure flow\n2. Warn about leaks");
    expect(parsed.content).toMatchObject({ title: expect.stringMatching(/smart water meter/i), objectives: ["Measure flow", "Warn about leaks"], methodology: null, technologies: [], references: [] });
    expect(Object.keys(parseAbstract("just a few loose words without any structure at all").flags).length).toBeGreaterThan(0);
  });
});
