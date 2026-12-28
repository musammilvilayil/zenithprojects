import { LinkTabs } from "@/components/common";
import { PEOPLE } from "@/components/shell/nav";
import { db } from "@/server/db";

export const PeopleTabs = ({ active }: { active: string }) => <LinkTabs label="People sections" active={active} items={PEOPLE} />;

export async function EnquiryTabs({ active }: { active: "all" | "whatsapp" | "duplicates" }) {
  const pending = await db.whatsAppConversation.count({ where: { reviewStatus: "PENDING" } });
  return (
    <LinkTabs
      label="Enquiry views"
      active={active}
      items={[
        { key: "all", label: "All enquiries", href: "/enquiries" },
        { key: "whatsapp", label: "WhatsApp inbox", href: "/enquiries/whatsapp", count: pending },
        { key: "duplicates", label: "Possible duplicates", href: "/enquiries/duplicates" },
      ]}
    />
  );
}
