"use client";

import { LoaderCircle, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ABSTRACT_EXTENSIONS, acceptList } from "@/lib/files";
import { DOCUMENT_CATEGORY, options } from "@/lib/labels";

export interface UploadLinks {
  projectId?: string;
  clientId?: string;
  leadId?: string;
  expenseId?: string;
}

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? "The file could not be uploaded. Try again.";
}

/** Reserve a place, send the file, then have the server check it. */
export async function uploadFile(file: File, details: UploadLinks & { category?: string; purpose?: "document" | "abstract" }): Promise<{ id: string; name: string }> {
  const started = await fetch("/api/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size, ...details }) });
  if (!started.ok) throw new Error(await readError(started));
  const { id, upload } = (await started.json()) as { id: string; upload: { url: string; headers: Record<string, string> } };
  const sent = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: file });
  if (!sent.ok) throw new Error(await readError(sent));
  const finished = await fetch(`/api/uploads/${id}/complete`, { method: "POST" });
  if (!finished.ok) throw new Error(await readError(finished));
  return (await finished.json()) as { id: string; name: string };
}

export function UploadArea({ links = {}, category: fixed, purpose = "document", onUploaded, label = "Choose files", hint }: { links?: UploadLinks; category?: string; purpose?: "document" | "abstract"; onUploaded?: (file: { id: string; name: string }) => Promise<void> | void; label?: string; hint?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState(fixed ?? "OTHER");
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const single = purpose === "abstract" || category === "RECEIPT";

  async function send(files: FileList | null) {
    if (!files?.length || busy) return;
    let saved = 0;
    for (const file of single ? [files[0]!] : [...files]) {
      setBusy(file.name);
      try {
        const result = await uploadFile(file, { ...links, purpose, category });
        saved += 1;
        await onUploaded?.({ id: result.id, name: file.name });
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : "could not be uploaded"}`, { duration: 9000 });
      }
    }
    setBusy(null);
    if (input.current) input.current.value = "";
    if (saved) {
      if (!onUploaded) toast.success(saved === 1 ? "File uploaded" : `${saved} files uploaded`);
      router.refresh();
    }
  }

  return (
    <div
      onDragOver={(event) => (event.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        void send(event.dataTransfer.files);
      }}
      className={cn("flex flex-col items-center gap-3 rounded-lg border border-dashed border-input px-4 py-5 text-center", over && "border-gold bg-gold-soft/40")}
    >
      <input ref={input} type="file" multiple={!single} accept={purpose === "abstract" ? acceptList(ABSTRACT_EXTENSIONS) : acceptList()} onChange={(event) => void send(event.target.files)} className="sr-only" tabIndex={-1} aria-label={label} />
      <div className="flex flex-wrap items-center justify-center gap-2">
        {!fixed && purpose === "document" && <NativeSelect aria-label="File category" value={category} onChange={setCategory} options={options(DOCUMENT_CATEGORY)} />}
        <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={!!busy}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
          {busy ? "Uploading…" : label}
        </Button>
      </div>
      <p className="max-w-full truncate text-xs text-faint" aria-live="polite">
        {busy ?? hint ?? "Or drop files here. PDF, Office, text, image or ZIP."}
      </p>
    </div>
  );
}
