/**
 * What a student's abstract says about the job itself: who, which college, which course, which year.
 * The Idea Library leaves these out. A project needs them, so they are picked from the lines the reader set aside.
 */
import { tidyTitle } from "./parse";
import type { Excluded } from "./scrub";
import type { IdeaContent } from "./sections";

export interface AbstractDetails {
  name: string | null;
  description: string | null;
  projectType: "BCA" | "BTECH" | "MCA" | null;
  college: string | null;
  department: string | null;
  course: string | null;
  academicYear: string | null;
  batch: string | null;
  students: string[];
  registerNumbers: string[];
  guide: string | null;
  phone: string | null;
  email: string | null;
}

const COURSES: [string, RegExp][] = [
  ["MTech", /\bm\.?\s?tech\b|master of technology/i],
  ["BTech", /\bb\.?\s?tech\b|bachelor of technology/i],
  ["MCA", /\bm\.?\s?c\.?\s?a\b|master of computer applications?/i],
  ["BCA", /\bb\.?\s?c\.?\s?a\b|bachelor of computer applications?/i],
  ["MSc", /\bm\.?\s?sc\b|master of science/i],
  ["BSc", /\bb\.?\s?sc\b|bachelor of science/i],
  ["BVoc", /\bb\.?\s?voc\b|bachelor of vocation/i],
  ["BE", /\bb\.e\b|bachelor of engineering/i],
  ["Diploma", /\bdiploma\b/i],
];
const TYPES: Record<string, AbstractDetails["projectType"]> = { BCA: "BCA", BTech: "BTECH", MCA: "MCA" };

const PLACE = /^[\p{L} .'-]{3,40}$/u;
const LABEL_ONLY = /^(?:team|group|student|candidate|submitted|presented|prepared|done|developed|created|carried|name|member|author|guide|guided|under|project|internal|external|faculty|head|hod|principal|supervisor|mentor)s?\b(?!\.)/i;
const short = (value: string | null | undefined, max: number) => value?.replace(/\s+/g, " ").replace(/^[\s,.:;–-]+|[\s,:;–-]+$/g, "").slice(0, max).trim() || null;

/** A name in capitals becomes a normal one, except initials such as KMCT. */
const placeName = (value: string) => {
  const words = value.split(" ");
  return tidyTitle(value)
    .split(" ")
    .map((word, index) => (/^(?:[^AEIOU\W\d]{3,6}|MES|MEA|EMEA|AWH|IHRD)$/.test(words[index] ?? "") ? words[index] : word))
    .join(" ");
};

/** "Submitted to EXAMPLE COLLEGE OF ENGINEERING, KOLLAM" gives the college and its place, without the rest of the line. */
function collegeFrom(lines: string[]): string | null {
  const find = (pattern: RegExp) => {
    for (const line of lines) {
      const parts = line.split(",").map((part) => part.trim());
      const index = parts.findIndex((part) => pattern.test(part));
      if (index === -1) continue;
      const name = parts[index]!.replace(/^.*?\b(?:submitted\s+(?:to|at)|affiliated\s+to|college\s*:|at)\s+/i, "");
      const place = parts[index + 1];
      return placeName(place && PLACE.test(place) && !/\b(?:college|university|department|india)\b/i.test(place) ? `${name}, ${place}` : name);
    }
    return null;
  };
  // The university a college is affiliated to is only used when nothing better is there.
  return short(find(/\b(?:college|institute|polytechnic|school)\b(?! of computer)/i) ?? find(/\b(?:university|vidyapeetham|vidyapith)\b/i), 190);
}

function departmentFrom(lines: string[]): string | null {
  for (const line of lines) {
    const match = /\b(?:department|dept\.?|school)\s+of\s+([^,;|]+)/i.exec(line) ?? /^(?:department|dept\.?|branch)\s*[:\-–]\s*([^,;|]+)/i.exec(line);
    if (match) return short(tidyTitle(match[1]!.trim()), 100);
  }
  for (const line of lines) {
    const match = /\b(?:tech(?:nology)?|engineering|sc(?:ience)?)\.?\s*(?:degree\s+)?in\s+([^,;|()]+)/i.exec(line);
    if (match) return short(tidyTitle(match[1]!.trim()), 100);
  }
  return null;
}

/** "2025-2026" is an academic year. A longer span such as 2023-26 is the batch. */
function yearsFrom(lines: string[]): { academicYear: string | null; batch: string | null } {
  const found = lines.flatMap((line) => [...line.matchAll(/\b((?:19|20)\d{2})\s*[-–/]\s*(?:(?:19|20))?(\d{2})\b/g)].map((match) => ({ text: `${match[1]}-${match[2]}`, single: (Number(match[1]) + 1) % 100 === Number(match[2]) })));
  return { academicYear: found.find((item) => item.single)?.text ?? null, batch: found.find((item) => !item.single)?.text ?? null };
}

/** The part a partner needs to recognise the job, followed by its modules and technologies. */
function describe(content: IdeaContent): string | null {
  const main = content.abstract ?? content.introduction ?? content.proposedSystem ?? content.problemStatement;
  const parts = [main?.slice(0, 5000), content.modules.length ? `Modules:\n${content.modules.map((item) => `• ${item}`).join("\n")}` : null, content.technologies.length ? `Technologies: ${content.technologies.join(", ")}` : null];
  return parts.filter(Boolean).join("\n\n").slice(0, 9000) || null;
}

export function abstractDetails(content: IdeaContent, excluded: readonly Excluded[]): AbstractDetails {
  const of = (...kinds: Excluded["kind"][]) => excluded.filter((item) => kinds.includes(item.kind)).map((item) => item.value);
  const formal = of("department", "college", "other");
  const course = COURSES.find(([, pattern]) => formal.some((line) => pattern.test(line)))?.[0] ?? null;
  const names = (values: string[]) => [...new Set(values.flatMap((value) => value.split(",")).map((name) => short(name, 80)).filter((name): name is string => !!name && !LABEL_ONLY.test(name)).map(tidyTitle))];
  const contacts = of("contact").join(" ");
  const phone = /(?:\+?91[\s-]?)?\b([6-9]\d{4})[\s-]?(\d{5})\b/.exec(contacts);
  return {
    name: short(content.title, 200),
    description: describe(content),
    projectType: course ? (TYPES[course] ?? null) : null,
    college: collegeFrom(of("college")),
    department: departmentFrom(formal),
    course,
    ...yearsFrom(of("academic year", "department", "other")),
    students: names(of("person")).slice(0, 12),
    registerNumbers: [...new Set(of("register number").flatMap((value) => value.split(",")).map((value) => /([A-Z0-9][A-Z0-9/-]{3,})\s*$/i.exec(value.trim())?.[1] ?? "").filter((value) => /\d/.test(value)))].slice(0, 12),
    guide: names(of("guide"))[0] ?? null,
    phone: phone ? `${phone[1]}${phone[2]}` : null,
    email: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(contacts)?.[0] ?? null,
  };
}

/** Details that have no box of their own in the project form. */
export function detailNotes(details: AbstractDetails): string | null {
  const lines = [
    details.students.length ? `Students: ${details.students.join(", ")}` : null,
    details.registerNumbers.length ? `Register numbers: ${details.registerNumbers.join(", ")}` : null,
    details.batch ? `Batch: ${details.batch}` : null,
    details.guide ? `Guide: ${details.guide}` : null,
    details.email ? `Email: ${details.email}` : null,
  ].filter(Boolean);
  return lines.length ? `From the abstract\n${lines.join("\n")}` : null;
}
