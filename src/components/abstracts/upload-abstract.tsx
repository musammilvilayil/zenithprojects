"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { extract } from "@/actions/abstracts";
import { ActionButton } from "@/components/form/dialogs";
import { UploadArea } from "@/components/upload";

export function AbstractUpload({ limitMb }: { limitMb: number }) {
  const router = useRouter();
  const [reading, setReading] = useState(false);
  return (
    <>
      <UploadArea
        purpose="abstract"
        label="Choose an abstract"
        hint={`PDF, DOCX or TXT, up to ${limitMb} MB. One at a time.`}
        onUploaded={async (file) => {
          setReading(true);
          const result = await extract({ documentId: file.id });
          setReading(false);
          if (!result.ok) throw new Error(result.error);
          router.push(`/abstracts/review/${result.data.sourceId}`);
        }}
      />
      <p className="mt-3 min-h-5 text-center text-sm text-muted-foreground" aria-live="polite">
        {reading && "Reading the document and removing college and student details…"}
      </p>
    </>
  );
}

export function ReadAgain({ documentId }: { documentId: string }) {
  return (
    <ActionButton variant="outline" size="sm" action={extract} input={{ documentId }} successMessage="Read again">
      Read again
    </ActionButton>
  );
}
