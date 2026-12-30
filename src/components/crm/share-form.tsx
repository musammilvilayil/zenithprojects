"use client";

import { Copy, ExternalLink, MessageCircle, Share2 } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { LinkButton, Notice } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** The link clients fill in themselves. */
export function ShareForm({ url }: { url: string }) {
  const box = useRef<HTMLInputElement>(null);
  const local = /^https?:\/\/(localhost|127\.)/.test(url);
  function copy() {
    navigator.clipboard.writeText(url).then(
      () => toast.success("Link copied"),
      () => box.current?.select(),
    );
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Share2 aria-hidden /> Client form
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle>Client form</DialogTitle>
          <DialogDescription>Send this link to a client. They fill in their details and send an abstract, or say they need an idea. It arrives here as a new enquiry.</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 gap-2">
          <Input ref={box} readOnly value={url} aria-label="Form link" onFocus={(event) => event.target.select()} className="bg-elevated" />
          <Button type="button" variant="outline" onClick={copy}>
            <Copy aria-hidden /> Copy
          </Button>
        </div>
        {local && <Notice tone="warning">This copy of the app runs only on this computer, so clients cannot open this link. Share it from the online app.</Notice>}
        <div className="flex flex-wrap gap-2">
          <LinkButton external href={`https://wa.me/?text=${encodeURIComponent(`Please fill in your project details here: ${url}`)}`}>
            <MessageCircle aria-hidden /> Share on WhatsApp
          </LinkButton>
          <LinkButton external href={url} variant="outline">
            <ExternalLink aria-hidden /> Open the form
          </LinkButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
