/**
 * Finds and removes college, student and guide details. Works on plain text,
 * so it runs before anything is sent to an AI provider and again on every
 * result, whoever wrote it.
 */
export type ExcludedKind = "college" | "department" | "person" | "guide" | "register number" | "academic year" | "contact" | "header or footer" | "other";

export interface Excluded {
  kind: ExcludedKind;
  value: string;
}

export interface ScrubResult {
  text: string;
  excluded: Excluded[];
}

const WORD = String.raw`[A-Z][\p{L}.'&-]*`;
/** "St. Thomas College of Engineering", "University of Kerala", "Govt. Polytechnic College, Kollam" */
const INSTITUTION = new RegExp(
  String.raw`(?:(?:${WORD}|of|and|for|the|&)[ ,]+){0,8}${WORD}?[ ]*\b(?:College|COLLEGE|University|UNIVERSITY|Institute|INSTITUTE|Polytechnic|POLYTECHNIC|Vidyapeetham|Vidyapith)\b(?:[ ]+(?:of|for|and|&|OF|FOR|AND|in|${WORD}))*(?:[ ]*,[ ]*${WORD}){0,2}`,
  "gu",
);
const NAMED_INSTITUTION = /\b(?:College|University|Institute|Polytechnic|Vidyapeetham|Vidyapith)\b/i;

/** Common words that only look like an institution's name at the start of a sentence. */
const GENERIC_INSTITUTION = /^(?:(?:the|a|an|each|every|any|our|this|that|many|most|all|for|in|at|of|and)\s+)*(?:(?:smart|online|modern|large|small|local|private|public|virtual|digital|student|students)\s+)*(?:college|university|institute|polytechnic)s?(?:\s+(?:management|students?|campus(?:es)?|library|bus|admissions?|attendance|timetable|portal|administration|system|app|events?|website|erp|canteen|hostel|departments?|staff|faculty)\b.*)?$/i;

const YEAR = /\b(?:(?:academic\s+year|session|batch(?:\s+of)?)\s*[:\-–]?\s*)?(?:19|20)\d{2}\s*[-–/]\s*(?:(?:19|20)\d{2}|\d{2})\b/gi;
const REGISTER = /\b(?:(?:reg(?:ister|istration|d)?|roll|admission|enrol?ment|univ(?:ersity)?|hall\s*ticket)\s*\.?\s*(?:no|number|id)\s*\.?|USN|PRN)\s*[:\-–]?\s*[A-Z0-9][A-Z0-9/-]{3,}/gi;
/** University register numbers such as TKM21CS045 or 2021BCA0012. */
const BARE_REGISTER = /\b(?:[A-Z]{2,5}\d{2}[A-Z]{2,4}\d{2,4}|\d{4}[A-Z]{2,5}\d{2,5})\b/g;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;
const PHONE = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g;
const TITLED_NAME = /\b(?:Dr|Prof|Mr|Mrs|Ms|Er|Asst\.?\s*Prof|Assistant\s+Professor)\.?\s+[A-Z][\p{L}.]*(?:\s+[A-Z][\p{L}.]*){0,3}/gu;

const PERSON_LABEL = /^\s*(?:submitted|presented|prepared|done|developed|created|carried\s+out)\s+by\b\s*[:\-–]?\s*(.*)$/i;
const STUDENT_LABEL = /^\s*(?:(?:student|candidate|author|team\s*member|group\s*member|member)s?(?:['’]s)?(?:\s+names?)?|name(?:s)?(?:\s+of\s+(?:the\s+)?(?:student|candidate)s?)?)\s*[:\-–]\s*(.*)$/i;
const GUIDE_LABEL = /^\s*(?:(?:under\s+the\s+)?(?:guidance|supervision)(?:\s+of)?|guided\s+by|(?:project|internal|external|faculty)?\s*(?:guide|supervisor|mentor|co-?ordinator|examiner)(?:['’]s)?(?:\s+name)?|head\s+of\s+(?:the\s+)?department|h\.?o\.?d\.?|principal)\b\s*[:\-–]?\s*(.*)$/i;
const DEPARTMENT_LINE = /^\s*(?:(?:the\s+)?(?:department|dept\.?|school|faculty)\s+of\b.*|(?:department|dept\.?|branch|course|class|semester|sem|year|batch|division|section)\s*[:\-–].*)$/i;
const FORMALITY = /^\s*(?:a\s+)?(?:(?:mini|main|major|final[\s-]?year|seminar)?\s*project\s+(?:abstract|synopsis|proposal|report)(?:\s+on)?|synopsis(?:\s+on)?|submitted\s+(?:to|in|for|towards).*|in\s+partial\s+ful?fil?lment.*|(?:for|of)\s+the\s+(?:award|requirements?)\b.*|bachelor\s+of\b.*|master\s+of\b.*|(?:b\.?\s?tech|m\.?\s?tech|b\.?c\.?a|m\.?c\.?a|b\.?\s?sc|m\.?\s?sc|b\.?e|diploma)\.?(?:\s+(?:degree|in|project).*)?|affiliated\s+to.*|\(?(?:an\s+)?autonomous.*|accredited\b.*|approved\s+by\b.*|page\s+\d+(?:\s+of\s+\d+)?|\d{1,3}|signature.*|place\s*:.*|date\s*:.*|certificate|bona\s?fide.*|declaration|acknowledge?ments?|(?:table\s+of\s+)?contents)\s*$/i;

/** A short line that belongs on a cover page: "Submitted by", "Guide: …", a department or a register number. */
export function isCoverLine(raw: string): boolean {
  const line = raw.trim();
  if (!line || line.length > 100 || /[.!?]\s+[A-Z].*[.!?]$/.test(line)) return false;
  const guide = GUIDE_LABEL.test(line) && /[:–-]|\bby\b|guidance|supervision/i.test(line);
  return PERSON_LABEL.test(line) || STUDENT_LABEL.test(line) || guide || DEPARTMENT_LINE.test(line) || new RegExp(REGISTER.source, "i").test(line) || new RegExp(BARE_REGISTER.source).test(line);
}

const clean = (value: string) => value.replace(/\s+/g, " ").replace(/^[\s,.:;–-]+|[\s,:;–-]+$/g, "").trim();
const looksLikeName = (value: string) => /^[A-Z][\p{L}.']*(?:\s+[A-Z][\p{L}.']*){0,4}$/u.test(value) && value.length <= 60 && !NAMED_INSTITUTION.test(value);

function namesFrom(value: string): string[] {
  return value
    .replace(REGISTER, " ")
    .replace(BARE_REGISTER, " ")
    .replace(/\([^)]*\)/g, " ")
    .split(/,|&|\band\b|;|\/|\t| {3,}/i)
    .map((name) => clean(name.replace(/^\s*(?:\d+[.)]|[-•])\s*/, "")))
    .filter((name) => name.length >= 3 && /\p{L}{2}/u.test(name));
}

/**
 * Handles the cover page: everything above the first section heading. Any line
 * that names a college, people, a guide or a course formality goes out whole.
 */
export function scrubFrontMatter(lines: readonly string[]): { kept: string[]; excluded: Excluded[]; people: string[]; institutions: string[] } {
  const kept: string[] = [];
  const excluded: Excluded[] = [];
  const people: string[] = [];
  const institutions: string[] = [];
  let expecting: "person" | "guide" | null = null;
  const push = (kind: ExcludedKind, value: string) => value && excluded.push({ kind, value: clean(value) });
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const student = PERSON_LABEL.exec(line) ?? STUDENT_LABEL.exec(line);
    const guide = student ? null : GUIDE_LABEL.exec(line);
    if (student || guide) {
      const kind = student ? "person" : "guide";
      const names = namesFrom((student ?? guide)![1] ?? "");
      people.push(...names);
      push(kind, names.length ? names.join(", ") : line);
      // "Submitted by" on its own line: the names are on the lines below it.
      expecting = names.length ? null : kind;
      continue;
    }
    if (INSTITUTION.test(line) || NAMED_INSTITUTION.test(line)) {
      INSTITUTION.lastIndex = 0;
      if (!GENERIC_INSTITUTION.test(line) || /,/.test(line)) {
        institutions.push(clean(line));
        push("college", line);
        expecting = null;
        continue;
      }
    }
    INSTITUTION.lastIndex = 0;
    if (DEPARTMENT_LINE.test(line)) {
      push("department", line);
      expecting = null;
      continue;
    }
    if (FORMALITY.test(line)) {
      push(/^\s*(?:page\s+)?\d+/i.test(line) ? "header or footer" : "other", line);
      continue;
    }
    const register = line.match(REGISTER) ?? line.match(BARE_REGISTER);
    if (register) {
      push("register number", register.join(", "));
      const names = namesFrom(line).filter(looksLikeName);
      if (names.length) {
        people.push(...names);
        push("person", names.join(", "));
      }
      continue;
    }
    if (new RegExp(YEAR.source, "i").test(line) && line.length < 40) {
      push("academic year", line);
      continue;
    }
    if (new RegExp(EMAIL.source).test(line) || new RegExp(PHONE.source).test(line)) {
      push("contact", line);
      continue;
    }
    if (new RegExp(`^${TITLED_NAME.source}`, "u").test(line) && line.length < 80) {
      const names = namesFrom(line.replace(/\b(?:Assistant|Associate)\s+Professor.*$/i, ""));
      people.push(...names);
      push("guide", line);
      continue;
    }
    if (expecting) {
      const names = namesFrom(line);
      if (names.length && names.every(looksLikeName)) {
        people.push(...names);
        push(expecting, names.join(", "));
        continue;
      }
      expecting = null;
    }
    kept.push(raw);
  }
  return { kept, excluded, people: [...new Set(people)], institutions: [...new Set(institutions)] };
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/**
 * Cleans running text. Names of institutions become "the institution", and a
 * sentence that names a person found on the cover page is taken out.
 */
export function scrubText(text: string, known: { people?: readonly string[]; institutions?: readonly string[] } = {}): ScrubResult {
  const excluded: Excluded[] = [];
  const note = (kind: ExcludedKind, value: string) => excluded.push({ kind, value: clean(value) });
  let result = text;

  // Whole lines that are labels: "Guide: Dr. A. Kumar", "Department of Computer Science"
  result = result
    .split("\n")
    .filter((line) => {
      const label = PERSON_LABEL.test(line) && line.length < 120 ? "person" : GUIDE_LABEL.test(line) && /[:\-–]|guided by|guidance/i.test(line) && line.length < 140 ? "guide" : DEPARTMENT_LINE.test(line) && line.length < 120 ? "department" : null;
      if (label) note(label, line);
      return !label;
    })
    .join("\n");

  const swap = (pattern: RegExp, kind: ExcludedKind, replacement: string) => {
    result = result.replace(pattern, (match) => {
      note(kind, match);
      return replacement;
    });
  };
  for (const institution of known.institutions ?? []) {
    const name = institution.split(",")[0]!.trim();
    if (name.length >= 6) swap(new RegExp(escape(name), "gi"), "college", "the institution");
  }
  result = result.replace(INSTITUTION, (match) => {
    const value = match.trim();
    // Needs a proper name next to the word, so "college students" and "a university portal" stay.
    const words = value.split(/\s+/).filter((word) => /^[A-Z]/.test(word) && !/^(?:The|A|An|In|At|Our|This|Each|Every|For|Of|And|College|University|Institute|Polytechnic|COLLEGE|UNIVERSITY|INSTITUTE|POLYTECHNIC)$/.test(word.replace(/[,.]/g, "")));
    if (!words.length || GENERIC_INSTITUTION.test(value)) return match;
    note("college", value);
    const lead = /^((?:The|In|At|Our|This|For|Of|And)\s+)/.exec(value)?.[1] ?? "";
    return `${/^\s/.test(match) ? " " : ""}${lead && !/^The\s/.test(lead) ? lead : ""}the institution${/\s$/.test(match) ? " " : ""}`;
  });
  for (const person of known.people ?? []) {
    if (person.length < 4) continue;
    const pattern = new RegExp(`(^|[.!?]\\s+|\\n)[^.!?\\n]*\\b${escape(person)}\\b[^.!?\\n]*[.!?]?`, "giu");
    result = result.replace(pattern, (match, start: string) => {
      note("person", person);
      return match.startsWith(start) ? start : "";
    });
  }
  swap(TITLED_NAME, "guide", "");
  swap(REGISTER, "register number", "");
  swap(BARE_REGISTER, "register number", "");
  swap(EMAIL, "contact", "");
  swap(PHONE, "contact", "");
  swap(YEAR, "academic year", "");
  result = result.replace(/\(\s*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/ +([.,;:])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
  return { text: result, excluded };
}

/** Anything institutional still present. Used as a last check before an export. */
export function findInstitutional(text: string, known: { people?: readonly string[]; institutions?: readonly string[] } = {}): Excluded[] {
  return scrubText(text, known).excluded;
}

export function uniqueExcluded(items: readonly Excluded[]): Excluded[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.kind}:${item.value.toLowerCase()}`;
    if (!item.value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
