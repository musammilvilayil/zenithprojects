/** The parts of a project idea, shared by the extractor, the forms, the template and the exports. */
export const TEXT_FIELDS = ["abstract", "introduction", "problemStatement", "proposedSystem", "methodology", "expectedOutcomes", "conclusion"] as const;
export const LIST_FIELDS = ["objectives", "modules", "features", "technologies", "references"] as const;

export type TextField = (typeof TEXT_FIELDS)[number];
export type ListField = (typeof LIST_FIELDS)[number];
export type SectionKey = TextField | ListField;

export const SECTION_LABEL: Record<SectionKey, string> = {
  abstract: "Abstract",
  introduction: "Introduction",
  problemStatement: "Problem Statement",
  objectives: "Objectives",
  proposedSystem: "Proposed System",
  methodology: "Methodology",
  modules: "Modules",
  features: "Key Features",
  technologies: "Technology Stack",
  expectedOutcomes: "Expected Outcomes",
  conclusion: "Conclusion",
  references: "References",
};

export const isList = (key: string): key is ListField => (LIST_FIELDS as readonly string[]).includes(key);

export type IdeaContent = { title: string | null } & Record<TextField, string | null> & Record<ListField, string[]>;

/** Why a field needs a person's attention. */
export type ReviewFlags = Partial<Record<SectionKey | "title", string>>;

export interface TemplateSection {
  key: SectionKey;
  heading: string;
  enabled: boolean;
}

/** The Zenith Master Template. The order and headings can be changed on the Templates page. */
export const DEFAULT_SECTIONS: TemplateSection[] = [
  { key: "abstract", heading: "Abstract", enabled: true },
  { key: "problemStatement", heading: "Problem Statement", enabled: true },
  { key: "objectives", heading: "Objectives", enabled: true },
  { key: "proposedSystem", heading: "Proposed System", enabled: true },
  { key: "modules", heading: "Modules", enabled: true },
  { key: "technologies", heading: "Technology Stack", enabled: true },
  { key: "conclusion", heading: "Conclusion", enabled: true },
  { key: "introduction", heading: "Introduction", enabled: false },
  { key: "methodology", heading: "Methodology", enabled: false },
  { key: "features", heading: "Key Features", enabled: false },
  { key: "expectedOutcomes", heading: "Expected Outcomes", enabled: false },
  { key: "references", heading: "References", enabled: false },
];

export interface GeneratedSection {
  key: SectionKey;
  heading: string;
  body: string;
  items: string[];
}

export interface GeneratedContent {
  sections: GeneratedSection[];
}

export function emptyContent(): IdeaContent {
  return {
    title: null,
    abstract: null,
    introduction: null,
    problemStatement: null,
    proposedSystem: null,
    methodology: null,
    expectedOutcomes: null,
    conclusion: null,
    objectives: [],
    modules: [],
    features: [],
    technologies: [],
    references: [],
  };
}
