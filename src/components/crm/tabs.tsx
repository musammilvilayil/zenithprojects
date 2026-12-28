import { LinkTabs } from "@/components/common";
import { db } from "@/server/db";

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
