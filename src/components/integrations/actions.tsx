"use client";

import { LoaderCircle, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { finishOnboarding, saveIntegration, syncGoogleSheets, testIntegration } from "@/actions/integrations";
import { Fold, Notice } from "@/components/common";
import { NativeSelect } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { FieldStatus, IntegrationKey } from "@/server/integrations/store";

export function TestButton({ integration, name }: { integration: IntegrationKey; name: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      aria-label={`Test ${name}`}
      onClick={async () => {
        setPending(true);
        const result = await testIntegration({ key: integration }).catch(() => null);
        setPending(false);
        if (result?.ok) toast.success(result.data.message);
        else toast.error(result?.error ?? "The server could not be reached. Try again.", { duration: 10_000 });
        router.refresh();
      }}
    >
      {pending && <LoaderCircle className="animate-spin" aria-hidden />} Test
    </Button>
  );
}

export function SyncButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const result = await syncGoogleSheets({}).catch(() => null);
        setPending(false);
        if (result?.ok) toast.success(`${result.data.added} rows added, ${result.data.updated} updated`);
        else toast.error(result?.error ?? "The server could not be reached. Try again.", { duration: 10_000 });
        router.refresh();
      }}
    >
      {pending && <LoaderCircle className="animate-spin" aria-hidden />} Sync now
    </Button>
  );
}

/** Saved secrets are never sent back here, so their boxes start empty and an empty box keeps the saved value. */
export function SetupDialog({ integration, name, fields, ready, children }: { integration: IntegrationKey; name: string; fields: FieldStatus[]; ready: boolean; children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [clear, setClear] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setError(null);
    const result = await saveIntegration({ key: integration, values, clear }).catch(() => null);
    if (!result?.ok) {
      setPending(false);
      return setError(result?.error ?? "The server could not be reached. Try again.");
    }
    const { missing } = result.data;
    const tested = missing.length ? null : await testIntegration({ key: integration }).catch(() => ({ ok: false as const, error: "The server could not be reached." }));
    setPending(false);
    router.refresh();
    if (tested && !tested.ok) return setError(`Saved, but the test did not work. ${tested.error}`);
    toast.success(tested ? tested.data.message : `Saved. Still needed: ${missing.join(", ")}`);
    setOpen(false);
  }

  function box(field: FieldStatus) {
    const id = `${integration}-${field.key}`;
    const locked = field.source === "environment";
    const cleared = clear.includes(field.key);
    const value = values[field.key] ?? field.value;
    const change = (next: string) => setValues({ ...values, [field.key]: next });
    const placeholder = field.secret && field.source && !cleared ? "Saved. Leave empty to keep it" : undefined;
    return (
      <div key={field.key}>
        <Label htmlFor={id} className="mb-1.5">
          {field.label}
        </Label>
        {field.options && !locked ? (
          <NativeSelect aria-label={field.label} value={value} onChange={change} options={field.options} placeholder="Choose" className="w-full" />
        ) : field.multiline ? (
          <Textarea id={id} rows={4} value={value} disabled={locked || cleared} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={(event) => change(event.target.value)} className="max-h-40 font-mono text-xs" />
        ) : (
          <Input id={id} type={field.secret ? "password" : "text"} value={value} disabled={locked || cleared} placeholder={placeholder} autoComplete={field.secret ? "new-password" : "off"} spellCheck={false} onChange={(event) => change(event.target.value)} />
        )}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
          <span>{locked ? `Set by ${field.env} on the server.` : field.hint}</span>
          {field.invent && !locked && (
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground"
              onClick={() => {
                const made = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, "0")).join("");
                setClear(clear.filter((item) => item !== field.key));
                change(made);
                navigator.clipboard.writeText(made).then(
                  () => toast.success("Made and copied. Paste the same text in Meta."),
                  () => toast.error("The browser blocked the clipboard. Type your own text instead."),
                );
              }}
            >
              Make one and copy it
            </button>
          )}
          {field.secret && field.source === "saved" && (
            <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setClear(cleared ? clear.filter((item) => item !== field.key) : [...clear, field.key])}>
              {cleared ? "Keep the saved value" : "Remove the saved value"}
            </button>
          )}
        </div>
      </div>
    );
  }
  const advanced = fields.filter((field) => field.advanced);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setValues({});
        setClear([]);
        setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={`${ready ? "Change" : "Set up"} ${name}`}>
          {ready ? "Change" : "Set up"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>Keys are encrypted before they are saved and are never shown again.</DialogDescription>
        </DialogHeader>
        {ready ? <Fold label="How to set it up"><div className="mt-3">{children}</div></Fold> : children}
        <form
          className="grid gap-4 border-t pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {fields.filter((field) => !field.advanced).map(box)}
          {advanced.length > 0 && (
            <Fold label="More settings, usually left as they are">
              <div className="mt-3 grid gap-4">{advanced.map(box)}</div>
            </Fold>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" aria-hidden />} Save and test
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CopyValue({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 rounded bg-elevated px-2 py-1 text-xs break-all">{value}</code>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label={`Copy ${label}`}
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => toast.success("Copied"),
            () => toast.error("Copy it by hand; the browser blocked the clipboard."),
          )
        }
      >
        Copy
      </Button>
    </span>
  );
}

interface FacebookSdk {
  init(options: object): void;
  login(callback: (response: { authResponse?: { code?: string } | null }) => void, options: object): void;
}
declare global {
  interface Window {
    FB?: FacebookSdk;
  }
}

/** Meta's own Embedded Signup window. It decides whether the number can stay on the Business App. */
export function CoexistenceButton({ appId, configId, version }: { appId: string; configId: string; version: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "loading" | "ready" | "waiting" | "saving">("idle");
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const account = useRef<{ phoneNumberId: string; businessAccountId: string } | null>(null);
  const code = useRef<string | null>(null);

  async function finish() {
    if (!account.current || !code.current) return;
    setState("saving");
    const result = await finishOnboarding({ code: code.current, ...account.current }).catch(() => null);
    code.current = null;
    account.current = null;
    setState("ready");
    if (!result?.ok) return setError(result?.error ?? "The server could not be reached. Start the sign-up again.");
    setNotes(result.data.notes);
    toast.success("WhatsApp connected");
    router.refresh();
  }
  const done = useRef(finish);
  useEffect(() => {
    done.current = finish;
  });

  useEffect(() => {
    function receive(event: MessageEvent) {
      let host = "";
      try {
        host = new URL(event.origin).hostname;
      } catch {
        return;
      }
      if (host !== "facebook.com" && !host.endsWith(".facebook.com")) return;
      let data: { type?: string; event?: string; data?: { phone_number_id?: string; waba_id?: string; error_message?: string } };
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (data.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event?.startsWith("FINISH") && data.data?.waba_id && data.data.phone_number_id) {
        account.current = { phoneNumberId: data.data.phone_number_id, businessAccountId: data.data.waba_id };
        void done.current();
      } else if (data.event === "ERROR") {
        setError(data.data?.error_message ?? "Meta reported a problem with this number.");
        setState("ready");
      } else if (data.event === "CANCEL") setState("ready");
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);

  function load() {
    setState("loading");
    setError(null);
    const start = () => {
      window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      setState("ready");
    };
    if (window.FB) return start();
    const script = Object.assign(document.createElement("script"), { src: "https://connect.facebook.net/en_US/sdk.js", async: true, crossOrigin: "anonymous", onload: start, onerror: () => (setState("idle"), setError("Meta's sign-up script was blocked. Turn off the ad blocker for this page and try again.")) });
    document.body.append(script);
  }

  function open() {
    setError(null);
    setNotes([]);
    setState("waiting");
    window.FB?.login(
      (response) => {
        if (!response.authResponse?.code) return setState("ready");
        code.current = response.authResponse.code;
        void done.current();
      },
      { config_id: configId, response_type: "code", override_default_response_type: true, extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" } },
    );
  }

  return (
    <div className="space-y-2">
      <Button size="sm" variant="outline" onClick={state === "idle" ? load : open} disabled={state === "loading" || state === "waiting" || state === "saving"}>
        {state === "loading" || state === "waiting" || state === "saving" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Smartphone aria-hidden />}
        {state === "idle" ? "Prepare Business App sign-up" : state === "saving" ? "Connecting…" : state === "waiting" ? "Finish in Meta's window…" : state === "loading" ? "Loading…" : "Connect Business App number"}
      </Button>
      {error && <Notice tone="danger">{error}</Notice>}
      {notes.length > 0 && <Notice>{notes.join(" ")}</Notice>}
    </div>
  );
}
