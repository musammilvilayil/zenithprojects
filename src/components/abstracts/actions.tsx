"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteGenerated, generateAbstract, setIdeaStatus } from "@/actions/abstracts";
import { ActionButton, FormDialog } from "@/components/form/dialogs";
import { Button } from "@/components/ui/button";
import { GENERATION_MODE, options, type Option } from "@/lib/labels";
import { generateSchema } from "@/lib/schemas/abstracts";

export function GenerateDialog({ ideaId, templates, aiReady }: { ideaId: string; templates: Option[]; aiReady: boolean }) {
  const router = useRouter();
  return (
    <FormDialog
      title="Create a Zenith abstract"
      description="Makes a new document from this idea. The idea and its source file are not changed."
      trigger={
        <Button>
          <Sparkles aria-hidden /> Create Zenith abstract
        </Button>
      }
      schema={generateSchema}
      action={generateAbstract}
      defaults={{ ideaId, templateId: templates[0]?.value ?? "", mode: "ORIGINAL", projectId: "" }}
      submitLabel="Create abstract"
      successMessage="Abstract created. Read it through before you send it"
      onSuccess={(data: { id: string }) => router.push(`/abstracts/generated/${data.id}`)}
      groups={[
        {
          fields: [
            { name: "mode", label: "Wording", type: "select", full: true, options: options(GENERATION_MODE), hint: (values) => (values.mode === "IMPROVED" ? (aiReady ? "The AI provider rewrites the text using only what the idea contains." : "This needs an AI provider. Connect one in Integrations, or use the original content.") : "Uses the idea's own text, without college or student details.") },
            { name: "templateId", label: "Template", type: "select", options: templates },
            { name: "projectId", label: "For a project", type: "combo", source: "projects", placeholder: "Not linked" },
          ],
        },
      ]}
    />
  );
}

export function ApproveIdea({ id }: { id: string }) {
  return (
    <ActionButton variant="outline" action={setIdeaStatus} input={{ id, status: "APPROVED" }} successMessage="Idea approved">
      Mark as reviewed
    </ActionButton>
  );
}

export function DeleteGenerated({ id, title }: { id: string; title: string }) {
  return (
    <ActionButton variant="outline" action={deleteGenerated} input={{ id }} successMessage="Abstract deleted" redirectTo="/abstracts/generated" confirm={{ title: "Delete this abstract?", description: `${title}. The idea it came from is kept.`, label: "Delete", destructive: true }}>
      Delete
    </ActionButton>
  );
}
