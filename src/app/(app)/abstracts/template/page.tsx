import type { Metadata } from "next";
import { AbstractTabs } from "@/components/abstracts/tabs";
import { TemplateEditor } from "@/components/abstracts/template-editor";
import { PageHeader } from "@/components/common";
import { requireUser } from "@/server/auth/session";
import { ensureDefaultTemplate, readSections } from "@/server/abstracts/template";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Master template" };

export default async function TemplatePage() {
  await requireUser("abstracts.manage");
  await ensureDefaultTemplate(db);
  const template = await db.abstractTemplate.findFirstOrThrow({ where: { isDefault: true } });
  return (
    <>
      <PageHeader title="Abstract Manager" description="The look and order of every Zenith abstract. The logo comes from Settings." />
      <AbstractTabs active="template" />
      <TemplateEditor
        initial={{
          id: template.id,
          name: template.name,
          companyName: template.companyName,
          tagline: template.tagline ?? "",
          footerText: template.footerText ?? "",
          accentColor: template.accentColor,
          showLogo: template.showLogo,
          defaultConclusion: template.defaultConclusion ?? "",
          sections: readSections(template),
        }}
      />
    </>
  );
}
