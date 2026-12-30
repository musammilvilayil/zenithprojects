/** Display names, order and badge tones for every enum. Safe to import in the browser. */
export type Tone = "neutral" | "info" | "accent" | "success" | "warning" | "danger";

export const CODE_PREFIX = {
  lead: "L",
  client: "C",
  project: "P",
  referral: "R",
  task: "T",
  payment: "PAY",
  expense: "EXP",
  commissionPayment: "COM",
  withdrawal: "WD",
  settlement: "SET",
  transaction: "TXN",
  idea: "IDEA",
  generated: "ABS",
} as const;

/** P-0042 */
export function code(kind: keyof typeof CODE_PREFIX, number: number): string {
  return `${CODE_PREFIX[kind]}-${String(number).padStart(4, "0")}`;
}

/** "P-0042", "p42" or "42" → 42 */
export function parseCode(kind: keyof typeof CODE_PREFIX, value: string): number | null {
  const match = new RegExp(`^(?:${CODE_PREFIX[kind]}-?)?0*(\\d{1,9})$`, "i").exec(value.trim());
  return match ? Number(match[1]) : null;
}

export const LEAD_STATUS = {
  NEW: "New",
  CONTACTED: "Contacted",
  DISCUSSION: "Discussion",
  QUOTATION_SENT: "Quotation sent",
  NEGOTIATION: "Negotiation",
  CONFIRMED: "Confirmed",
  REJECTED: "Rejected",
  LOST: "Lost",
} as const;
export const LEAD_STATUS_TONE: Record<keyof typeof LEAD_STATUS, Tone> = {
  NEW: "info",
  CONTACTED: "neutral",
  DISCUSSION: "neutral",
  QUOTATION_SENT: "accent",
  NEGOTIATION: "warning",
  CONFIRMED: "success",
  REJECTED: "danger",
  LOST: "danger",
};
export const OPEN_LEAD_STATUSES = ["NEW", "CONTACTED", "DISCUSSION", "QUOTATION_SENT", "NEGOTIATION"] as const;

export const REFERRAL_SOURCE = {
  UNKNOWN: "Unknown",
  DIRECT: "Direct contact",
  WHATSAPP: "WhatsApp Business",
  CLIENT_FORM: "Client form",
  COLLEGE: "College referral",
  REFERRAL_PERSON: "Referral person",
  EXISTING_CLIENT: "Existing client",
  CAMPAIGN: "Ad or campaign",
  OTHER: "Other",
} as const;

export const IDEA_STAGE = { HAS_ABSTRACT: "Has an abstract", HAS_IDEA: "Has an idea", NEEDS_IDEA: "Needs an idea" } as const;

export const LEAD_ACTIVITY = {
  NOTE: "Note",
  CALL: "Phone call",
  WHATSAPP: "WhatsApp chat",
  MEETING: "Meeting",
  EMAIL: "Email",
  STATUS: "Status change",
  SYSTEM: "Update",
} as const;

export const PROJECT_CATEGORY = {
  SOFTWARE: "Software",
  HARDWARE: "Hardware",
  AI_ML: "AI/ML",
  IOT: "IoT",
  RESEARCH: "Research",
  OTHER: "Other",
} as const;
/** Categories that use the hardware profit rules. */
export const HARDWARE_CATEGORIES: readonly string[] = ["HARDWARE", "IOT"];

export const PROJECT_TYPE = {
  BCA: "BCA project",
  BTECH: "BTech project",
  MCA: "MCA project",
  SOFTWARE_DEVELOPMENT: "Software development",
  RESEARCH: "Research development",
  DOCUMENTATION: "Documentation",
  PRESENTATION: "Presentation",
  OTHER: "Other",
} as const;

export const PROJECT_STATUS = {
  CONFIRMED: "Confirmed",
  AWAITING_ADVANCE: "Awaiting advance",
  PLANNING: "Planning",
  DEVELOPMENT: "Development",
  TESTING: "Testing",
  DOCUMENTATION: "Documentation",
  READY_FOR_PRESENTATION: "Ready for presentation",
  PRESENTED: "Presented",
  REVISION_REQUIRED: "Revision required",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
} as const;
export const PROJECT_STATUS_TONE: Record<keyof typeof PROJECT_STATUS, Tone> = {
  CONFIRMED: "info",
  AWAITING_ADVANCE: "warning",
  PLANNING: "neutral",
  DEVELOPMENT: "info",
  TESTING: "info",
  DOCUMENTATION: "info",
  READY_FOR_PRESENTATION: "accent",
  PRESENTED: "accent",
  REVISION_REQUIRED: "warning",
  DELIVERED: "success",
  COMPLETED: "success",
  CANCELLED: "danger",
};
/** Work is finished or stopped: no deadline warnings. */
export const CLOSED_PROJECT_STATUSES = ["DELIVERED", "COMPLETED", "CANCELLED"] as const;
export const DONE_PROJECT_STATUSES = ["DELIVERED", "COMPLETED"] as const;

export const PRIORITY = { URGENT: "Urgent", HIGH: "High", MEDIUM: "Medium", LOW: "Low" } as const;
export const PRIORITY_TONE: Record<keyof typeof PRIORITY, Tone> = { URGENT: "danger", HIGH: "warning", MEDIUM: "neutral", LOW: "neutral" };

export const TASK_STATUS = { TODO: "To do", IN_PROGRESS: "In progress", REVIEW: "Review", BLOCKED: "Blocked", COMPLETED: "Completed" } as const;
export const TASK_STATUS_TONE: Record<keyof typeof TASK_STATUS, Tone> = {
  TODO: "neutral",
  IN_PROGRESS: "info",
  REVIEW: "accent",
  BLOCKED: "danger",
  COMPLETED: "success",
};

export const REFERRAL_TYPE = {
  INDIVIDUAL: "Individual agent",
  STUDENT: "Student",
  COLLEGE_STAFF: "College staff",
  EXISTING_CLIENT: "Existing client",
  AGENCY: "Agency",
  OTHER: "Other",
} as const;
export const REFERRAL_STATUS = { ACTIVE: "Active", INACTIVE: "Inactive" } as const;

export const COMMISSION_TYPE = { PERCENTAGE: "Percentage", FIXED: "Fixed amount", CUSTOM: "Custom (set per project)" } as const;
export const COMMISSION_BASIS = { AGREED_AMOUNT: "Agreed project amount", COLLECTED_PAYMENTS: "Collected payments", CUSTOM_AMOUNT: "Custom basis amount" } as const;
export const COMMISSION_STATUS = { PENDING: "Pending", APPROVED: "Approved", PARTIALLY_PAID: "Partially paid", PAID: "Paid", CANCELLED: "Cancelled" } as const;
export const COMMISSION_STATUS_TONE: Record<keyof typeof COMMISSION_STATUS, Tone> = {
  PENDING: "warning",
  APPROVED: "info",
  PARTIALLY_PAID: "accent",
  PAID: "success",
  CANCELLED: "neutral",
};

export const PAYMENT_METHOD = { UPI: "UPI", CASH: "Cash", BANK_TRANSFER: "Bank transfer", OTHER: "Other" } as const;
export const PAYMENT_TYPE = {
  ADVANCE: "Advance",
  SECOND_INSTALLMENT: "Second instalment",
  THIRD_INSTALLMENT: "Third instalment",
  FINAL_PAYMENT: "Final payment",
  CUSTOM_INSTALLMENT: "Custom instalment",
  REFUND: "Refund to client",
} as const;

export const EXPENSE_CATEGORY = {
  HARDWARE: "Hardware",
  COMPONENTS: "Components",
  SOFTWARE: "Software",
  API: "API",
  HOSTING: "Hosting",
  TRAVEL: "Travel",
  DOCUMENTATION: "Documentation",
  PRINTING: "Printing",
  MISCELLANEOUS: "Miscellaneous",
  OTHER_APPROVED_COST: "Other approved project cost",
} as const;
export const HARDWARE_EXPENSES: readonly string[] = ["HARDWARE", "COMPONENTS"];

export const HARDWARE_RULE = {
  SHARED_LIKE_PROFIT: "Deduct before the split",
  SEPARATE_RATIO: "Charge partners by a separate ratio",
} as const;

export const WITHDRAWAL_KIND = { PROFIT: "Profit withdrawal", REIMBURSEMENT: "Expense reimbursement" } as const;
export const TRANSACTION_TYPE = { PAYMENT: "Client payment", EXPENSE: "Expense", COMMISSION_PAYMENT: "Commission payment", PARTNER_WITHDRAWAL: "Partner withdrawal" } as const;

export const DOCUMENT_CATEGORY = {
  ABSTRACT: "Abstract",
  REPORT: "Report",
  PRESENTATION: "Presentation",
  SOURCE_FILES: "Source files",
  CLIENT_DOCUMENT: "Client document",
  RECEIPT: "Receipt",
  QUOTATION: "Quotation",
  OTHER: "Other",
} as const;

export const DIFFICULTY = { BEGINNER: "Beginner", INTERMEDIATE: "Intermediate", ADVANCED: "Advanced" } as const;
export const ABSTRACT_STATUS = { NEEDS_REVIEW: "Needs review", APPROVED: "Approved", ARCHIVED: "Archived" } as const;
export const ABSTRACT_STATUS_TONE: Record<keyof typeof ABSTRACT_STATUS, Tone> = { NEEDS_REVIEW: "warning", APPROVED: "success", ARCHIVED: "neutral" };
export const GENERATION_MODE = { ORIGINAL: "Original technical content", IMPROVED: "Professional rewrite" } as const;
export const GENERATED_STATUS = { DRAFT: "Draft", FINAL: "Final" } as const;

export const MESSAGE_CATEGORY = {
  PROJECT_ENQUIRY: "Project enquiry",
  EXISTING_CLIENT: "Existing client",
  PAYMENT_DISCUSSION: "Payment discussion",
  PROJECT_UPDATE: "Project update",
  GENERAL_CONVERSATION: "General conversation",
  SPAM: "Spam",
  UNKNOWN: "Unknown",
} as const;
export const MESSAGE_CATEGORY_TONE: Record<keyof typeof MESSAGE_CATEGORY, Tone> = {
  PROJECT_ENQUIRY: "accent",
  EXISTING_CLIENT: "info",
  PAYMENT_DISCUSSION: "success",
  PROJECT_UPDATE: "info",
  GENERAL_CONVERSATION: "neutral",
  SPAM: "danger",
  UNKNOWN: "neutral",
};
export const REVIEW_STATUS = { PENDING: "To review", LEAD_CREATED: "Lead created", LINKED: "Linked to lead", EXISTING_CLIENT: "Existing client", REJECTED: "Rejected" } as const;
export const REVIEW_STATUS_TONE: Record<keyof typeof REVIEW_STATUS, Tone> = {
  PENDING: "warning",
  LEAD_CREATED: "success",
  LINKED: "success",
  EXISTING_CLIENT: "info",
  REJECTED: "neutral",
};
export const MESSAGE_ORIGIN = { CUSTOMER: "Customer", API: "Sent from this app", BUSINESS_APP: "Sent from WhatsApp Business App", MANUAL: "Added by hand" } as const;
export const MESSAGE_STATUS = { RECEIVED: "Received", PENDING: "Sending", SENT: "Sent", DELIVERED: "Delivered", READ: "Read", FAILED: "Failed" } as const;

export const NOTIFICATION_TYPE = {
  WHATSAPP_ENQUIRY: "New WhatsApp enquiry",
  NEW_LEAD: "New lead",
  FOLLOW_UP_DUE: "Follow-up due",
  PROJECT_DEADLINE: "Project deadline",
  TASK_OVERDUE: "Overdue task",
  PAYMENT_RECEIVED: "Payment received",
  PAYMENT_OVERDUE: "Payment overdue",
  COMMISSION_PENDING: "Commission pending",
  READY_FOR_PRESENTATION: "Project ready for presentation",
} as const;

export const ROLE = { OWNER: "Owner / Admin", PARTNER: "Partner" } as const;

export const DELETE_LEAD_NOTE = "This removes the enquiry for good, with its notes and follow-ups. Its files stay in Documents, and a linked WhatsApp chat goes back to the inbox.";

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

export function options(labels: Record<string, string>): Option[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

export function keys<T extends Record<string, string>>(labels: T): [keyof T & string, ...(keyof T & string)[]] {
  return Object.keys(labels) as [keyof T & string, ...(keyof T & string)[]];
}
