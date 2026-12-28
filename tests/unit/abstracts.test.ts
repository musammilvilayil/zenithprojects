import { describe, expect, it } from "vitest";
import { abstractDetails, detailNotes } from "@/lib/abstracts/details";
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

describe("details for the project form", () => {
  const read = (text: string) => {
    const parsed = parseAbstract(text);
    return { parsed, details: abstractDetails(parsed.content, parsed.excluded) };
  };
  const BODY = "Abstract\nDrivers lose time looking for a free space. This project finds free spaces with sensors and shows them on a phone.\nTechnologies: ESP32, Flutter";

  it("reads the cover page", () => {
    const { details } = read(`EXAMPLE COLLEGE OF ENGINEERING, KOLLAM\nDepartment of Computer Science and Engineering\nAcademic Year 2025-2026\nPROJECT ABSTRACT\nSMART PARKING SYSTEM\nSubmitted by\nPerson One (ECE21CS045)\nPerson Two (ECE21CS078)\nGuide: Dr. Sample Guide\nin partial fulfilment of the requirements for the award of Bachelor of Technology\n${BODY}`);
    expect(details).toMatchObject({ name: "Smart Parking System", projectType: "BTECH", course: "BTech", college: "Example College of Engineering, Kollam", department: "Computer Science and Engineering", academicYear: "2025-26", students: ["Person One", "Person Two"], registerNumbers: ["ECE21CS045", "ECE21CS078"], guide: "Dr. Sample Guide" });
    expect(details.description).toMatch(/^Drivers lose time[\s\S]*Technologies: ESP32, Flutter$/);
    expect(detailNotes(details)).toContain("Students: Person One, Person Two");
  });

  it("reads labelled lines, and keeps a batch apart from an academic year", () => {
    const { details } = read(`Project Title: Smart Parking System\nName: Person One\nCollege: Example Arts and Science College, Malappuram\nAffiliated to University of Example\nCourse: BCA\nBatch: 2023-26\nPhone: 9000000001\n\n${BODY}`);
    expect(details).toMatchObject({ name: "Smart Parking System", projectType: "BCA", college: "Example Arts and Science College, Malappuram", academicYear: null, batch: "2023-26", phone: "9000000001", students: ["Person One"] });
  });

  it("reads names written at the end, and keeps them out of the idea", () => {
    const { details, parsed } = read(`SMART PARKING SYSTEM\n${BODY}\nSubmitted by\n1. Person One\n2. Person Two\nGuided by\nDr. Sample Guide\nKMCT COLLEGE OF ENGINEERING, KOZHIKODE`);
    expect(details).toMatchObject({ students: ["Person One", "Person Two"], guide: "Dr. Sample Guide", college: "KMCT College of Engineering, Kozhikode" });
    expect(JSON.stringify(parsed.content)).not.toMatch(/Person|Sample Guide|KMCT/);
    expect(parsed.content.technologies).toEqual(["ESP32", "Flutter"]);
  });

  it("leaves out what the document does not say", () => {
    const { details } = read(`SMART PARKING SYSTEM\n${BODY}`);
    expect(details).toMatchObject({ projectType: null, college: null, department: null, course: null, academicYear: null, students: [], guide: null, phone: null });
    expect(detailNotes(details)).toBeNull();
  });
});
