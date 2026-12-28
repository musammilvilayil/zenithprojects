"use client";

import { LoaderCircle, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { addManualMessage, sendReply, sendTemplateReply } from "@/actions/whatsapp";
import { Notice } from "@/components/common";
import { FormDialog } from "@/components/form/dialogs";
import { NativeSelect } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { manualMessageSchema } from "@/lib/schemas/whatsapp";
import type { TemplateInfo } from "@/server/whatsapp/client";

/** Free text inside Meta's 24-hour window, an approved template outside it, or a hand-typed record of a chat. */
export function ReplyBox({ conversationId, connected, windowOpen, windowText, canMessage }: { conversationId: string; connected: boolean; windowOpen: boolean; windowText: string; canMessage: boolean }) {
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  async function send() {
    if (!body.trim() || pending) return;
    setPending(true);
    const result = await sendReply({ conversationId, body }).catch(() => null);
    setPending(false);
    if (result?.ok) setBody("");
    else toast.error(result?.error ?? "The server could not be reached. The message was not sent.", { duration: 9000 });
  }

  return (
    <div className="border-t p-3 sm:p-4">
      {connected && canMessage && windowOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
          className="flex items-end gap-2"
        >
          <Textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }}
            rows={2}
            maxLength={4096}
            aria-label="Reply"
            placeholder="Write a reply"
            className="max-h-40 min-h-10 bg-elevated"
          />
          <Button type="submit" disabled={pending || !body.trim()}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />} Send
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          {!connected ? "Replies cannot be sent from here until WhatsApp is connected in Integrations. Reply on your phone and add the message below." : canMessage ? "The 24-hour reply window has closed. WhatsApp only allows an approved template now." : "This chat has no WhatsApp number, so it cannot be answered from here."}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {connected && canMessage && <TemplateDialog conversationId={conversationId} />}
        <FormDialog
          title="Add a message by hand"
          description="For chats that did not arrive here. Nothing is sent to the client."
          trigger={
            <Button variant="ghost" size="sm">
              Add message by hand
            </Button>
          }
          schema={manualMessageSchema}
          action={addManualMessage}
          defaults={{ conversationId, direction: "INBOUND", body: "" }}
          submitLabel="Add message"
          successMessage="Message added"
          groups={[
            {
              fields: [
                { name: "direction", label: "Who wrote it", type: "select", options: [{ value: "INBOUND", label: "The client" }, { value: "OUTBOUND", label: "We did" }] },
                { name: "body", label: "Message", type: "textarea", rows: 5 },
              ],
            },
          ]}
        />
        {connected && canMessage && <span className="ml-auto text-xs text-faint">{windowText}</span>}
      </div>
    </div>
  );
}

function TemplateDialog({ conversationId }: { conversationId: string }) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<TemplateInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState("");
  const [values, setValues] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const key = (item: TemplateInfo) => `${item.name}:${item.language}`;
  const template = templates?.find((item) => key(item) === chosen);
  const preview = template ? template.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (match, index: string) => values[Number(index) - 1] || match) : "";

  async function load(next: boolean) {
    setOpen(next);
    if (!next || templates) return;
    setProblem(null);
    try {
      const response = await fetch("/api/whatsapp/templates");
      const data = (await response.json()) as TemplateInfo[] | { error: string };
      if (Array.isArray(data)) setTemplates(data);
      else setProblem(data.error);
    } catch {
      setProblem("The templates could not be loaded. Check the connection.");
    }
  }

  async function send() {
    if (!template) return;
    setPending(true);
    const result = await sendTemplateReply({ conversationId, name: template.name, language: template.language, preview, values }).catch(() => null);
    setPending(false);
    if (result?.ok) {
      toast.success("Template sent");
      setOpen(false);
    } else setProblem(result?.error ?? "The server could not be reached. The template was not sent.");
  }

  return (
    <Dialog open={open} onOpenChange={(next) => void load(next)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Send a template
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-surface">
        <DialogHeader className="text-left">
          <DialogTitle>Send an approved template</DialogTitle>
          <DialogDescription>Templates are written and approved in Meta&apos;s WhatsApp Manager. Meta may charge for them.</DialogDescription>
        </DialogHeader>
        {problem && <Notice tone="danger">{problem}</Notice>}
        {!templates && !problem && <p className="text-sm text-muted-foreground">Loading templates…</p>}
        {templates && !templates.length && <Notice>No approved templates were found in your WhatsApp account.</Notice>}
        {!!templates?.length && (
          <div className="flex flex-col gap-3">
            <NativeSelect
              aria-label="Template"
              value={chosen}
              placeholder="Choose a template"
              className="w-full sm:max-w-none"
              onChange={(value) => {
                setChosen(value);
                setValues(Array.from({ length: templates.find((item) => key(item) === value)?.parameters ?? 0 }, () => ""));
              }}
              options={templates.map((item) => ({ value: key(item), label: `${item.name} (${item.language})` }))}
            />
            {values.map((value, index) => (
              <Input key={index} aria-label={`Blank ${index + 1}`} placeholder={`Blank ${index + 1}`} value={value} onChange={(event) => setValues(values.map((item, at) => (at === index ? event.target.value : item)))} className="bg-elevated" />
            ))}
            {template && <p className="rounded-lg bg-elevated p-3 text-sm whitespace-pre-line">{preview}</p>}
            <Button className="self-end" disabled={!template || pending || values.some((value) => !value.trim())} onClick={() => void send()}>
              {pending && <LoaderCircle className="animate-spin" aria-hidden />} Send template
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
