/** Reads an abstract's structure from plain text. It only ever copies what is written; anything unclear is flagged for a person. */
import { emptyContent, isList, type IdeaContent, type ListField, type ReviewFlags, type SectionKey } from "./sections";
import { isCoverLine, scrubFrontMatter, scrubText, uniqueExcluded, type Excluded } from "./scrub";

/** Headings the reader knows. `null` means the section is recognised and left out on purpose. */
const HEADINGS: [RegExp, SectionKey | null][] = [
  [/^(?:project\s+)?(?:abstract|synopsis|executive summary)$/, "abstract"],
  [/^(?:introduction|background|overview|project overview|about the project)$/, "introduction"],
  [/^(?:problem(?:\s+(?:statement|definition|description|identification))?|statement of (?:the )?problem|existing systems?(?:\s+and (?:its )?(?:drawbacks|limitations|disadvantages))?|need (?:of|for) the (?:project|system))$/, "problemStatement"],
  [/^(?:(?:project\s+|main\s+|key\s+)?(?:objectives?|aims?|goals?)(?:\s+(?:of the project|and scope))?|aims? and objectives?|objectives? of the (?:study|system))$/, "objectives"],
  [/^(?:proposed (?:systems?|solution|method|work|approach|model)|(?:the )?solution|system (?:overview|description))$/, "proposedSystem"],
  [/^(?:(?:research |proposed )?methodology|methods?|materials and methods|working(?: principle)?|implementation|system (?:design|architecture)|architecture|approach)$/, "methodology"],
  [/^(?:(?:project |system |functional )?modules?(?:\s+(?:description|details|list))?|module wise description)$/, "modules"],
  [/^(?:(?:key |main |salient |system )?features?(?:\s+of the (?:system|project))?|functionalit(?:y|ies)|functional requirements)$/, "features"],
  [/^(?:technolog(?:y|ies)(?:\s+(?:stack|used))?|tech(?:nical)? stack|tools?(?:\s+(?:and|&) technolog(?:y|ies))?(?: used)?|technologies (?:and|&) tools(?: used)?|(?:hardware|software|system)(?:\s+(?:and|&|\/) (?:hardware|software))? (?:requirements?|specifications?)|(?:hardware |software )?components?(?: (?:used|required))?|requirements?|platform)$/, "technologies"],
  [/^(?:expected (?:outcomes?|results?|output)|outcomes?|results?(?:\s+and discussions?)?|applications?|advantages(?: of the system)?|benefits|deliverables)$/, "expectedOutcomes"],
  [/^(?:conclusions?|summary|conclusion and future (?:scope|work|enhancements?))$/, "conclusion"],
  [/^(?:references?|bibliography|literature cited)$/, "references"],
  [/^(?:literature (?:survey|review)|related works?|acknowledge?ments?|certificate|declaration|(?:table of )?contents|index|list of (?:figures|tables|abbreviations)|appendix(?: [a-z])?|keywords?|index terms|future (?:scope|work|enhancements?)|feasibility study|(?:use case|data flow|er|class) diagrams?|project (?:schedule|plan|timeline)|budget|signatures?|team members?|group members?|guide)$/, null],
];

const NUMBERING = /^\s*(?:(?:chapter|section)\s+)?(?:\d{1,2}(?:\.\d{1,2})*[.):]?|[ivx]{1,4}[.)]|[a-h][.)])\s+/i;
const MARKER = /^\s*(?:[-•●▪◦*–➢✓❖]|\[\d{1,3}\]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/i;

interface HeadingMatch {
  key: SectionKey | null;
  /** Text after "Objectives:" on the same line. */
  rest: string;
}

export function matchHeading(raw: string): HeadingMatch | null {
  const line = raw.replace(/^#+\s*/, "").replace(/\*\*/g, "").trim();
  if (!line || line.length > 4000) return null;
  const bare = line.replace(NUMBERING, "");
  const whole = normalise(bare);
  if (whole.length <= 70) {
    for (const [pattern, key] of HEADINGS) if (pattern.test(whole)) return { key, rest: "" };
  }
  // "Abstract — This project…" or "Technologies used: Python, React"
  const inline = /^(.{3,60}?)\s*(?::|[–—]|\s-\s)\s*(\S.*)$/.exec(bare);
  if (inline) {
    const label = normalise(inline[1]!);
    for (const [pattern, key] of HEADINGS) if (pattern.test(label)) return { key, rest: inline[2]!.trim() };
  }
  return null;
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/[:.\-–—\s]+$/, "").replace(/\s+/g, " ").trim();
}

/** Joins lines that a PDF broke in the middle of a sentence; keeps real paragraphs and list items apart. */
function paragraphs(lines: readonly string[]): string[] {
  const result: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) result.push(current.trim());
    current = "";
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) flush();
    else if (MARKER.test(raw)) {
      flush();
      current = line;
    } else current = current ? (/\p{L}-$/u.test(current) && /^\p{Ll}/u.test(line) ? current.slice(0, -1) + line : `${current} ${line}`) : line;
  }
  flush();
  return result;
}

const unmark = (value: string) => value.replace(MARKER, "").trim();

function listItems(key: ListField, lines: readonly string[]): string[] {
  const marked = lines.some((line) => MARKER.test(line));
  let items: string[];
  if (marked) items = paragraphs(lines).map(unmark);
  else {
    const filled = lines.map((line) => line.trim()).filter(Boolean);
    const text = filled.join(" ");
    const prose = /[.!?]\s+[A-Z]/.test(text) && filled.length <= 2;
    if (key === "technologies" && filled.length <= 3 && /,/.test(text)) items = splitTechnologies(text);
    else if (filled.length > 1 && filled.every((line) => line.length <= 110)) items = filled;
    else if (prose) items = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
    else items = paragraphs(lines);
  }
  if (key === "technologies") items = items.flatMap((item) => (item.length < 160 && /,/.test(item) ? splitTechnologies(item) : [item]));
  return [...new Set(items.map((item) => item.replace(/\s+/g, " ").trim()).filter((item) => item.length > 1))].slice(0, 60);
}

/** "Frontend: React, Tailwind" keeps its label on each part only when the label matters. */
function splitTechnologies(text: string): string[] {
  const withoutLabel = text.replace(/^(?:the\s+)?(?:technologies|tools|front[\s-]?end|back[\s-]?end|database|languages?|frameworks?|software|hardware|components?)\s*(?:used)?\s*[:\-–]\s*/i, "");
  return withoutLabel.split(/,|;|\band\b(?![^(]*\))/i).map((item) => item.replace(/\.$/, "").trim()).filter((item) => item.length > 0 && item.length <= 80);
}

export interface ParsedAbstract {
  content: IdeaContent;
  flags: ReviewFlags;
  excluded: Excluded[];
  people: string[];
  institutions: string[];
  /** The text with the cover page and institutional details already taken out. Safe to send to an AI provider. */
  cleanText: string;
}

export function parseAbstract(text: string): ParsedAbstract {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .filter((line) => !/^\s*(?:page\s+)?\d{1,3}(?:\s+of\s+\d{1,3})?\s*$/i.test(line));
  // "Project Abstract" on a cover page is followed by more cover page, so it does not count as the start.
  const first = lines.findIndex((line, index) => {
    const heading = matchHeading(line);
    // "Guide: Dr. A. Kumar" reads like a heading, but it is still the cover page.
    if (!heading || isCoverLine(line)) return false;
    const section = sectionAfter(lines, index + 1);
    if (section.slice(0, 15).some(isCoverLine)) return false;
    return heading.rest.length > 40 || section.join(" ").trim().length > 60 || (heading.key !== null && isList(heading.key));
  });
  const cover = first === -1 ? lines.slice(0, Math.min(lines.length, 25)) : lines.slice(0, first);
  const whole = first === -1 ? lines.slice(cover.length) : lines.slice(first);
  const end = signatureStart(whole);
  const body = whole.slice(0, end);
  const front = scrubFrontMatter(cover);
  const back = scrubFrontMatter(whole.slice(end));
  for (const key of ["excluded", "people", "institutions"] as const) (front[key] as unknown[]).push(...back[key]);
  const flags: ReviewFlags = {};
  const content = emptyContent();
  const excluded: Excluded[] = [...front.excluded];

  const { title, certain, rest } = findTitle(front.kept);
  content.title = title;
  if (!title) flags.title = "No title was found";
  else if (!certain) flags.title = "Taken from the first line of the document. Check it";

  const buckets = new Map<SectionKey, string[]>();
  let current: SectionKey | null | undefined;
  for (const line of body) {
    const heading = matchHeading(line);
    if (heading) {
      current = heading.key;
      if (current && !buckets.has(current)) buckets.set(current, []);
      if (current && heading.rest) buckets.get(current)!.push(heading.rest);
      else if (current) buckets.get(current)!.push("");
      continue;
    }
    if (current) buckets.get(current)!.push(line);
  }

  // No headings at all: the remaining text is offered as the abstract, clearly marked.
  if (!buckets.size) {
    const remaining = paragraphs([...rest, ...body]).filter((item) => item.length > 40);
    if (remaining.length) {
      buckets.set("abstract", remaining.flatMap((item) => [item, ""]));
      flags.abstract = "The document has no section headings, so this is all of its text";
    }
  }

  const known = { people: front.people, institutions: front.institutions };
  const cleanParts: string[] = [];
  for (const [key, bucket] of buckets) {
    if (key === "references") {
      content.references = listItems(key, bucket);
      continue;
    }
    const removed: Excluded[] = [];
    const scrub = (value: string) => {
      const result = scrubText(value, known);
      removed.push(...result.excluded);
      return result.text;
    };
    const kept = bucket.filter((line) => {
      const label = isCoverLine(line);
      if (label) removed.push(...scrubFrontMatter([line]).excluded);
      return !label;
    });
    // Lines are joined into sentences before scrubbing, so a sentence that a PDF broke over two lines goes out whole.
    if (isList(key)) content[key] = listItems(key, kept).map(scrub).filter((item) => item.length > 1);
    else content[key] = paragraphs(kept).map(unmarkSingle).map(scrub).filter(Boolean).join("\n\n") || null;
    excluded.push(...removed);
    if (removed.some((item) => item.kind === "person" || item.kind === "college")) flags[key] = "College or personal details were removed here. Check that it still reads well";
    const value = isList(key) ? content[key].join("\n") : (content[key] ?? "");
    if (value) cleanParts.push(`${key}\n${value}`);
  }

  for (const key of ["abstract", "problemStatement", "objectives", "proposedSystem", "modules", "technologies"] as const) {
    const empty = isList(key) ? !content[key].length : !content[key];
    if (empty) flags[key] = "Not found in the document";
  }
  return { content, flags, excluded: uniqueExcluded(excluded), people: front.people, institutions: front.institutions, cleanText: [title ? `title\n${title}` : "", ...cleanParts].filter(Boolean).join("\n\n") };
}

const unmarkSingle = (value: string) => (/^[-•●▪◦*➢✓❖]\s+/.test(value) ? `• ${value.replace(/^[-•●▪◦*➢✓❖]\s+/, "")}` : value);

/** Some abstracts name the students and the guide at the very end. Returns where that part starts. */
function signatureStart(lines: readonly string[]): number {
  for (let index = Math.max(0, lines.length - 25); index < lines.length; index++) {
    if (!isCoverLine(lines[index]!)) continue;
    const tail = lines.slice(index);
    if (!tail.some((line) => !isCoverLine(line) && matchHeading(line)?.key) && !scrubFrontMatter(tail).kept.length) return index;
  }
  return lines.length;
}

function sectionAfter(lines: readonly string[], from: number): string[] {
  const end = lines.findIndex((line, index) => index >= from && matchHeading(line) !== null);
  return lines.slice(from, end === -1 ? undefined : end);
}

function findTitle(lines: readonly string[]): { title: string | null; certain: boolean; rest: string[] } {
  const filled = lines.map((line) => line.trim()).filter(Boolean);
  for (const [index, line] of filled.entries()) {
    const labelled = /^(?:project\s+)?(?:title|topic|name of (?:the )?project|project name)(?:\s+of\s+(?:the\s+)?project)?\s*[:\-–]\s*(.*)$/i.exec(line);
    if (labelled) {
      const value = labelled[1]!.trim() || filled[index + 1] || "";
      if (value) return { title: tidyTitle(value), certain: true, rest: filled.filter((_, at) => at !== index && !(at === index + 1 && !labelled[1]!.trim())) };
    }
  }
  const index = filled.findIndex((line) => line.length >= 6 && line.length <= 180 && /\p{L}{3}/u.test(line) && !/[.!?]$/.test(line));
  if (index === -1) return { title: null, certain: false, rest: filled };
  // A long title is often broken over two lines in capitals.
  const next = filled[index + 1];
  const capitals = (value: string) => value === value.toUpperCase();
  const joined = next && next.length <= 90 && !/[.!?]$/.test(next) && (capitals(filled[index]!) && capitals(next)) ? `${filled[index]} ${next}` : filled[index]!;
  return { title: tidyTitle(joined), certain: false, rest: filled.slice(index + 1) };
}

const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "using", "via", "with"]);
const SHORT_WORDS = /^(?:AI|ML|IOT|IoT|BCA|MCA|AR|VR|UI|UX|API|SQL|PHP|GPS|GSM|RFID|NFC|LED|LCD|NLP|CNN|RNN|LSTM|OCR|ERP|CRM|QR|SMS|PCB|UAV|EEG|ECG|DNA|3D|2D)$/i;

export function tidyTitle(value: string): string {
  const title = value.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").replace(/\s+/g, " ").trim();
  if (title !== title.toUpperCase() || !/\p{L}{4}/u.test(title)) return title;
  return title
    .split(" ")
    .map((word, index) => {
      const plain = word.replace(/[^\p{L}\d]/gu, "");
      if (SHORT_WORDS.test(plain)) return /^iot$/i.test(plain) ? word.replace(/iot/i, "IoT") : word;
      const lower = word.toLowerCase();
      return index > 0 && SMALL.has(plain.toLowerCase()) ? lower : lower.replace(/\p{L}/u, (letter) => letter.toUpperCase()).replace(/-(\p{L})/gu, (_, letter: string) => `-${letter.toUpperCase()}`);
    })
    .join(" ");
}

// ---------------------------------------------------------------- Suggestions for filing

const CATEGORY_WORDS: [string, RegExp][] = [
  ["IOT", /\b(?:iot|internet of things|esp32|esp8266|nodemcu|raspberry\s?pi|mqtt)\b/gi],
  ["HARDWARE", /\b(?:arduino|microcontroller|sensors?|relay|pcb|motor|robot(?:ic)?s?|embedded)\b/gi],
  ["AI_ML", /\b(?:machine learning|deep learning|neural networks?|artificial intelligence|cnn|lstm|nlp|computer vision|tensorflow|pytorch|scikit-learn|yolo|random forest|generative ai|llm)\b/gi],
  ["RESEARCH", /\b(?:survey of|comparative study|research paper|dataset analysis|hypothesis)\b/gi],
  ["SOFTWARE", /\b(?:web(?:site| application| app)?|android|mobile app|management system|portal|react|django|php|mysql|node\.?js|spring boot|flutter)\b/gi],
];

/** A starting point for the category field, chosen by counting words. The reviewer can change it. */
export function suggestCategory(text: string): string {
  const scores = CATEGORY_WORDS.map(([category, pattern]) => ({ category, score: (text.match(pattern) ?? []).length }));
  const best = scores.reduce((a, b) => (b.score > a.score ? b : a));
  return best.score ? best.category : "SOFTWARE";
}
