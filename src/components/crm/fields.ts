import type { Field, Values } from "@/components/form/auto-form";
import { COMMISSION_BASIS, COMMISSION_TYPE, options } from "@/lib/labels";

/** College and department pickers shared by enquiries, clients and projects. */
export const collegeFields: Field[] = [
  { name: "college", label: "College", type: "combo", source: "colleges", allowNew: true, placeholder: "Choose or type a new one", onSet: () => ({ department: "" }) },
  {
    name: "department",
    label: "Department",
    type: "combo",
    source: "departments",
    allowNew: true,
    placeholder: "Choose or type a new one",
    sourceParams: (values): Record<string, string> => (typeof values.college === "string" && values.college && !values.college.startsWith("new:") ? { college: values.college } : {}),
    disabled: (values) => !values.college,
  },
  { name: "course", label: "Course", placeholder: "BCA, BTech CSE" },
  { name: "academicYear", label: "Academic year", placeholder: "2026-27" },
];

/** Commission rule inputs. `when` limits them to part of a larger form. */
export const commissionFields = (when: (values: Values) => boolean = () => true): Field[] => [
  { name: "commissionType", label: "Commission type", type: "select", options: options(COMMISSION_TYPE), show: when },
  { name: "rate", label: "Commission rate", type: "percent", show: (values) => when(values) && values.commissionType === "PERCENTAGE" },
  { name: "basis", label: "Calculated on", type: "select", options: options(COMMISSION_BASIS), show: (values) => when(values) && values.commissionType === "PERCENTAGE" },
  { name: "fixed", label: "Commission amount", type: "money", show: (values) => when(values) && values.commissionType !== "PERCENTAGE" },
];

export const referralFields: Field[] = [
  { name: "referralSource", label: "Came through", type: "select", hint: "Leave as Unknown if you are not sure." },
  { name: "referralId", label: "Referral person", type: "combo", source: "referrals", show: (values) => values.referralSource === "REFERRAL_PERSON", required: true },
];
