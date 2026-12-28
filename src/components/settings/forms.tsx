"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { issueTemporaryPassword, saveBusiness, saveNotificationPreferences, saveProfile, saveProfitRules, saveUser, signOutOthers } from "@/actions/settings";
import { Notice } from "@/components/common";
import { AutoForm, type Values } from "@/components/form/auto-form";
import { ActionButton, FormDialog } from "@/components/form/dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { HARDWARE_RULE, NOTIFICATION_TYPE, options, ROLE } from "@/lib/labels";
import { businessFormSchema, profileSchema, userSchema } from "@/lib/schemas/account";
import { profitRulesFormSchema } from "@/lib/schemas/finance";

export function ProfileForm({ defaults }: { defaults: Values }) {
  return (
    <AutoForm
      schema={profileSchema}
      defaults={defaults}
      action={saveProfile}
      submitLabel="Save"
      successMessage="Your account is updated"
      groups={[
        {
          fields: [
            { name: "name", label: "Name", required: true, hint: "Also used on partner accounts and reports." },
            { name: "email", label: "Email", type: "email", required: true, hint: "You sign in with this." },
            { name: "phone", label: "Phone", type: "tel" },
          ],
        },
      ]}
    />
  );
}

export function SignOutOthers() {
  return (
    <ActionButton variant="outline" action={signOutOthers} input={{}} successMessage="Other devices are signed out" confirm={{ title: "Sign out every other device?", description: "This device stays signed in.", label: "Sign out others" }}>
      Sign out other devices
    </ActionButton>
  );
}

export function BusinessForm({ defaults }: { defaults: Values }) {
  return (
    <AutoForm
      schema={businessFormSchema}
      defaults={defaults}
      action={saveBusiness}
      submitLabel="Save"
      successMessage="Business details saved"
      groups={[
        {
          fields: [
            { name: "name", label: "Business name", required: true },
            { name: "phone", label: "Phone", type: "tel" },
            { name: "email", label: "Email", type: "email" },
            { name: "website", label: "Website" },
            { name: "address", label: "Address", type: "textarea", rows: 3, full: true },
            { name: "deadlineWarningDays", label: "Warn before a deadline (days)", type: "number", required: true, hint: "Projects this close to their deadline are shown as due soon." },
          ],
        },
      ]}
    />
  );
}

export function LogoControl({ custom, version }: { custom: boolean; version: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  async function send(file: File | null) {
    setPending(true);
    try {
      const response = await fetch("/api/settings/logo", file ? { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } } : { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The logo could not be saved.");
      toast.success(file ? "Logo updated" : "The Zenith logo is back");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The logo could not be saved.");
    } finally {
      setPending(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private image served by this app */}
      <img src={`/api/settings/logo?v=${encodeURIComponent(version)}`} alt="Current logo" className="size-16 rounded-lg border bg-white object-contain p-1" />
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1} aria-label="Logo file" onChange={(event) => event.target.files?.[0] && void send(event.target.files[0])} />
        <Button type="button" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />} Change logo
        </Button>
        {custom && (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => void send(null)}>
            Use the default logo
          </Button>
        )}
        <p className="basis-full text-xs text-faint">PNG or JPG, under 1 MB. Used on abstracts, reports and exports.</p>
      </div>
    </div>
  );
}

export function ProfitRulesForm({ defaults, partners }: { defaults: Values; partners: [string, string] }) {
  const rest = (key: string) => (values: Values) => {
    const share = Number(values[key]);
    return Number.isFinite(share) && share >= 0 && share <= 100 ? `${partners[1]} gets ${Math.round((100 - share) * 100) / 100}%.` : undefined;
  };
  return (
    <AutoForm
      schema={profitRulesFormSchema}
      defaults={defaults}
      action={saveProfitRules}
      submitLabel="Save rules"
      successMessage="Profit rules saved. New projects will use them"
      groups={[
        {
          title: "Shares",
          fields: [
            { name: "softwareShare", label: `${partners[0]}'s share, software and other projects`, type: "percent", required: true, hint: rest("softwareShare") },
            { name: "hardwareShare", label: `${partners[0]}'s share, hardware projects`, type: "percent", required: true, hint: rest("hardwareShare") },
          ],
        },
        {
          title: "Hardware costs",
          fields: [
            { name: "hardwareCostRule", label: "How hardware costs are shared", type: "select", options: options(HARDWARE_RULE), full: true },
            { name: "hardwareCostShare", label: `${partners[0]}'s share of hardware costs`, type: "percent", required: true, hint: rest("hardwareCostShare"), show: (values) => values.hardwareCostRule === "SEPARATE_RATIO" },
          ],
        },
        {
          title: "General expenses",
          fields: [{ name: "chargeOverheads", label: "Take general business expenses out of both partners' balances", type: "switch", full: true, hint: "Off: rent, software and other general costs are reported separately and do not change partner balances." }],
        },
      ]}
    />
  );
}

export function EditAccount({ account }: { account: Values & { id: string } }) {
  return (
    <FormDialog
      title="Edit account"
      trigger={<Button variant="outline" size="sm">Edit</Button>}
      schema={userSchema}
      action={saveUser}
      defaults={account}
      submitLabel="Save"
      successMessage="Account updated"
      groups={[
        {
          fields: [
            { name: "name", label: "Name", required: true },
            { name: "email", label: "Email", type: "email", required: true },
            { name: "phone", label: "Phone", type: "tel" },
            { name: "role", label: "Role", type: "select", options: options(ROLE), hint: "An owner can also change settings, accounts and integrations." },
            { name: "isActive", label: "Can sign in", type: "switch", full: true },
          ],
        },
      ]}
    />
  );
}

/** Shown once. The other partner has to choose their own password at the next sign-in. */
export function TemporaryPassword({ id, name }: { id: string; name: string }) {
  const [password, setPassword] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [asked, setAsked] = useState(false);
  if (password)
    return (
      <Notice className="w-full" title={`New password for ${name}`}>
        <code className="rounded bg-background px-2 py-1 text-sm text-foreground select-all">{password}</code>
        <p className="mt-2 text-xs">Pass it on privately. It is shown only once, and {name} will be asked to change it.</p>
      </Notice>
    );
  if (!asked)
    return (
      <Button variant="outline" size="sm" onClick={() => setAsked(true)}>
        Reset password
      </Button>
    );
  return (
    <Notice
      tone="warning"
      className="w-full"
      title={`Give ${name} a new password?`}
      action={
        <>
          <Button
            size="sm"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              const result = await issueTemporaryPassword({ id }).catch(() => null);
              setPending(false);
              if (result?.ok) setPassword(result.data.password);
              else toast.error(result?.error ?? "The server could not be reached. Try again.");
            }}
          >
            {pending && <LoaderCircle className="animate-spin" aria-hidden />} Create a new password
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAsked(false)}>
            Cancel
          </Button>
        </>
      }
    >
      The current password stops working and they are signed out everywhere.
    </Notice>
  );
}

type Preference = { type: keyof typeof NOTIFICATION_TYPE; inApp: boolean; email: boolean };

export function NotificationForm({ initial, emailReady }: { initial: Preference[]; emailReady: boolean }) {
  const router = useRouter();
  const [preferences, setPreferences] = useState(initial);
  const [pending, setPending] = useState(false);
  const set = (type: string, change: Partial<Preference>) => setPreferences(preferences.map((item) => (item.type === type ? { ...item, ...change } : item)));
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        const result = await saveNotificationPreferences({ preferences }).catch(() => null);
        setPending(false);
        if (!result?.ok) return void toast.error(result?.error ?? "The server could not be reached. Try again.");
        toast.success("Preferences saved");
        router.refresh();
      }}
    >
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="py-2 text-left font-medium">
              Tell me about
            </th>
            <th scope="col" className="w-20 py-2 font-medium">
              In the app
            </th>
            <th scope="col" className="w-20 py-2 font-medium">
              By email
            </th>
          </tr>
        </thead>
        <tbody>
          {preferences.map((item) => (
            <tr key={item.type} className="border-b last:border-0">
              <th scope="row" className="py-3 text-left font-normal">
                {NOTIFICATION_TYPE[item.type]}
              </th>
              <td className="text-center">
                <Checkbox checked={item.inApp} aria-label={`${NOTIFICATION_TYPE[item.type]} in the app`} onCheckedChange={(checked) => set(item.type, { inApp: checked === true })} />
              </td>
              <td className="text-center">
                <Checkbox checked={item.email} aria-label={`${NOTIFICATION_TYPE[item.type]} by email`} onCheckedChange={(checked) => set(item.type, { email: checked === true })} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!emailReady && <p className="mt-3 text-xs text-warning">Email is not set up yet, so email choices take effect once it is connected in Integrations.</p>}
      <Button type="submit" className="mt-4" disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />} Save preferences
      </Button>
    </form>
  );
}
