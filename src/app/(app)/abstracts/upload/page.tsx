import type { Metadata } from "next";
import { AbstractUpload } from "@/components/abstracts/upload-abstract";
import { PageHeader, Panel, TextLink } from "@/components/common";
import { requireUser } from "@/server/auth/session";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "Upload abstract" };

export default async function UploadAbstractPage() {
  await requireUser("abstracts.manage");
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Upload an abstract" back={{ href: "/abstracts", label: "Abstract Manager" }} description="The app reads the project idea and leaves out college, student, guide and register details. You check the result before it is saved." />
      <Panel>
        <AbstractUpload limitMb={env.uploadMaxBytes / 1024 / 1024} />
      </Panel>
      <p className="mt-4 text-sm text-muted-foreground">
        Scanned pages without real text cannot be read. <TextLink href="/abstracts/new">Add the idea by hand</TextLink> instead.
      </p>
    </div>
  );
}
