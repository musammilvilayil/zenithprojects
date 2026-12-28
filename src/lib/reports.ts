export const REPORTS = {
  "monthly-revenue": { title: "Monthly revenue", description: "Agreed value, cash collected, expenses and profit for each month.", group: "Money in", range: "year" },
  "project-revenue": { title: "Project revenue", description: "What each project is worth and how much of it has been collected.", group: "Money in", range: "all" },
  "payment-collection": { title: "Payment collection", description: "Every payment received, with method and reference.", group: "Money in", range: "year" },
  "outstanding-payments": { title: "Outstanding payments", description: "Clients who still owe money, and what is overdue.", group: "Money in", range: "all" },
  "project-expenses": { title: "Project expenses", description: "Expenses by project and category, including general business costs.", group: "Money out", range: "year" },
  "referral-commission": { title: "Referral commission", description: "Commission earned, approved, paid and still owed for each project.", group: "Money out", range: "all" },
  "net-project-profit": { title: "Net project profit", description: "Collected money less expenses and approved commission.", group: "Profit", range: "all" },
  "partner-earnings": { title: "Partner earnings", description: "Each partner's share of project profit.", group: "Profit", range: "all" },
  "partner-withdrawals": { title: "Partner withdrawals", description: "Money taken out by each partner.", group: "Profit", range: "all" },
  "referral-performance": { title: "Referral performance", description: "Enquiries, projects and value brought by each referral person.", group: "Business", range: "all" },
  "college-projects": { title: "College-wise projects", description: "Enquiries and projects from each college.", group: "Business", range: "all" },
  "lead-conversion": { title: "Lead conversion", description: "How many enquiries become projects, by source.", group: "Business", range: "year" },
  "project-completion": { title: "Project completion", description: "Finished projects and how long they took.", group: "Delivery", range: "year" },
  "deadline-performance": { title: "Deadline performance", description: "Projects finished on time, late or still overdue.", group: "Delivery", range: "all" },
} as const satisfies Record<string, { title: string; description: string; group: string; range: "year" | "all" }>;

export type ReportKey = keyof typeof REPORTS;
export const isReportKey = (value: string): value is ReportKey => Object.hasOwn(REPORTS, value);
