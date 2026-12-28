import { LinkTabs } from "@/components/common";

const ITEMS = [
  { key: "ideas", label: "Idea library", href: "/abstracts" },
  { key: "uploads", label: "Uploads", href: "/abstracts/uploads" },
  { key: "generated", label: "Zenith abstracts", href: "/abstracts/generated" },
  { key: "template", label: "Master template", href: "/abstracts/template" },
];

export const AbstractTabs = ({ active }: { active: string }) => <LinkTabs label="Abstract Manager sections" active={active} items={ITEMS} />;
