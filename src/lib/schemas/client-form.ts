import { z } from "zod";
import { today } from "../dates";
import { CLIENT_FILE_EXTENSIONS, CLIENT_FILE_MAX_BYTES, extensionOf } from "../files";
import { IDEA_STAGE, keys, PROJECT_CATEGORY, PROJECT_TYPE } from "../labels";
import { formatBytes, phoneDigits } from "../text";
import { idempotencyKey, longText, NEW_PREFIX, optionalDay, optionalEmail, optionalId, optionalPhone, optionalText, text } from "./fields";

/** What a client can say they like when they have no idea yet, and the project category each one belongs to. */
export const INTERESTS = {
  AI: { label: "AI and machine learning", category: "AI_ML" },
  WEB: { label: "Website or web app", category: "SOFTWARE" },
  MOBILE: { label: "Mobile app", category: "SOFTWARE" },
  IOT: { label: "Electronics and IoT", category: "IOT" },
  SECURITY: { label: "Cyber security", category: "SOFTWARE" },
  DATA: { label: "Data analysis", category: "AI_ML" },
  BLOCKCHAIN: { label: "Blockchain", category: "SOFTWARE" },
  GAMES: { label: "Games, AR or VR", category: "SOFTWARE" },
} as const satisfies Record<string, { label: string; category: keyof typeof PROJECT_CATEGORY }>;
export type Interest = keyof typeof INTERESTS;

/** These are done for a college, so the college is asked for. */
export const COLLEGE_TYPES: readonly unknown[] = ["BCA", "BTECH", "MCA", "RESEARCH", "DOCUMENTATION", "PRESENTATION", "OTHER"];

const fullPhone = (value: string | null) => phoneDigits(value).length >= 10;

/** The form clients fill in without signing in. `file` stays in the browser; the server gets the id of the uploaded file. */
export const clientFormSchema = z
  .object({
    key: idempotencyKey,
    name: text("your name", 120),
    phone: optionalPhone.refine(fullPhone, "Enter your phone number, all 10 digits"),
    whatsapp: optionalPhone.refine((value) => !value || fullPhone(value), "Enter the full number, all 10 digits"),
    email: optionalEmail,
    projectType: z.enum(keys(PROJECT_TYPE), "Choose what you need"),
    /** A name from the list, or "new:Some name" when the client typed another one. */
    college: optionalText(160).transform((value) => (value?.startsWith(NEW_PREFIX) ? value.slice(NEW_PREFIX.length).trim() : value) || null),
    department: optionalText(120),
    course: optionalText(100),
    academicYear: optionalText(40),
    team: optionalText(600),
    idea: z.enum(keys(IDEA_STAGE), "Choose one of these"),
    file: z.custom<{ name: string; size: number } | null>().optional(),
    documentId: optionalId,
    title: optionalText(200),
    interests: z.array(z.enum(Object.keys(INTERESTS) as [Interest, ...Interest[]])).max(10).default([]),
    details: longText(5000),
    neededBy: optionalDay,
    heardFrom: optionalText(120),
  })
  .superRefine((value, ctx) => {
    const problem = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (COLLEGE_TYPES.includes(value.projectType) && !value.college) problem("college", "Choose your college, or type its name");
    if (value.neededBy && value.neededBy < today()) problem("neededBy", "Choose a date that has not passed");
    if (value.idea === "HAS_IDEA" && !value.details) problem("details", "Write a few lines about your idea");
    if (value.idea === "HAS_ABSTRACT") {
      const extension = value.file ? extensionOf(value.file.name) : null;
      if (!value.file && !value.documentId && !value.details) problem("file", "Choose your abstract, or paste it below");
      else if (value.file && !(extension && CLIENT_FILE_EXTENSIONS.includes(extension))) problem("file", "Choose a PDF, Word, PowerPoint or text file, or a photo");
      else if (value.file && value.file.size > CLIENT_FILE_MAX_BYTES) problem("file", `This file is ${formatBytes(value.file.size)}. The limit is ${CLIENT_FILE_MAX_BYTES / 1024 / 1024} MB`);
      else if (value.file?.size === 0) problem("file", "This file is empty. Choose another one");
    }
  });
export type ClientFormInput = z.output<typeof clientFormSchema>;

export const clientFileSchema = z.object({
  name: z.string().trim().min(1, "The file needs a name").max(200, "The file name is too long"),
  size: z.number().int().positive("This file is empty"),
});
