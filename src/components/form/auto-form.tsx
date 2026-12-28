"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useId, useState, type ReactNode } from "react";
import { Controller, useForm, useWatch, type Control, type FieldValues, type Resolver } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Notice } from "@/components/common";
import { Combobox, type OptionSource } from "@/components/form/combobox";
import { NativeSelect } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/cn";
import type { Option } from "@/lib/labels";

export type Values = Record<string, unknown>;

export interface Field {
  name: string;
  label: string;
  type?: "text" | "email" | "tel" | "url" | "password" | "number" | "date" | "money" | "percent" | "color" | "textarea" | "select" | "combo" | "checks" | "switch";
  options?: Option[];
  /** Text of the empty choice. Leave it out when a value is always needed. */
  emptyOption?: string;
  source?: OptionSource;
  sourceParams?: (values: Values) => Record<string, string>;
  allowNew?: boolean;
  placeholder?: string;
  hint?: ReactNode | ((values: Values) => ReactNode);
  required?: boolean;
  full?: boolean;
  rows?: number;
  show?: (values: Values) => boolean;
  disabled?: (values: Values) => boolean;
  autoComplete?: string;
  /** Other fields to change when this one changes. */
  onSet?: (value: unknown, values: Values) => Values | void;
}

export interface FieldGroup {
  title?: string;
  description?: ReactNode;
  fields: Field[];
  show?: (values: Values) => boolean;
  /** Shown under the fields, with the current values. */
  after?: (values: Values) => ReactNode;
}

/** Lets a part above the fields read and fill in the form. */
export interface FormHandle {
  getValues: () => Values;
  fill: (values: Values, labels?: Record<string, string>) => void;
}

export interface AutoFormProps<Output> {
  schema: z.ZodType;
  groups: FieldGroup[];
  defaults: Values | (() => Values);
  // Each action validates its own input again on the server.
  action: (input: any) => Promise<ActionResult<Output>>;
  submitLabel: string;
  successMessage?: string;
  onSuccess?: (data: Output) => void;
  redirectTo?: (data: Output) => string;
  onCancel?: () => void;
  /** Names for records that are already chosen: { [id]: label }. */
  labels?: Record<string, string | null | undefined>;
  compact?: boolean;
  destructive?: boolean;
  intro?: (form: FormHandle) => ReactNode;
}

/** A fresh key for every opened form. Saving the same form twice is then recognised by the server. */
export function newKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function AutoForm<Output>({ schema, groups, defaults, action, submitLabel, successMessage, onSuccess, redirectTo, onCancel, labels: known = {}, compact, destructive, intro }: AutoFormProps<Output>) {
  const router = useRouter();
  const formId = useId();
  const [initial] = useState<Values>(defaults);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ message: string; raw: Values } | null>(null);
  const { control, handleSubmit, setError, setValue, getValues, clearErrors } = useForm<FieldValues>({
    // The raw text goes to the server, which parses it again with the same schema.
    resolver: zodResolver(schema as never, undefined, { raw: true }) as unknown as Resolver<FieldValues>,
    defaultValues: initial,
  });
  const values = useWatch({ control }) as Values;
  const [added, setAdded] = useState<Record<string, string>>({});
  const labels = { ...known, ...added };

  function fill(next: Values, names: Record<string, string> = {}) {
    setAdded((current) => ({ ...current, ...names }));
    for (const [name, value] of Object.entries(next)) setValue(name, value, { shouldDirty: true });
    clearErrors(Object.keys(next));
  }

  async function run(raw: Values, confirmed: boolean) {
    setPending(true);
    setProblem(null);
    setConfirming(null);
    try {
      const result = await action(confirmed ? { ...raw, confirmed: true } : raw);
      if (result.ok) {
        if (successMessage) toast.success(successMessage);
        onSuccess?.(result.data);
        if (redirectTo) router.push(redirectTo(result.data));
        else setPending(false);
        return;
      }
      if (result.code === "CONFIRM") setConfirming({ message: result.error, raw });
      else {
        const entries = Object.entries(result.fields ?? {});
        entries.forEach(([name, message], index) => setError(name, { message }, { shouldFocus: index === 0 }));
        setProblem(result.error);
      }
    } catch {
      setProblem("The server could not be reached. Check the connection and try again.");
    }
    setPending(false);
  }

  const visible = groups.filter((group) => group.show?.(values) ?? true);
  return (
    <form id={formId} noValidate onSubmit={handleSubmit((raw) => run(raw, false), () => setProblem("Check the highlighted fields."))} className="flex flex-col gap-6">
      {intro?.({ getValues, fill })}
      {visible.map((group, index) => (
        <fieldset key={group.title ?? index} className={cn("min-w-0", !compact && "rounded-xl border bg-surface p-4 sm:p-5")}>
          {group.title && <legend className={cn("text-sm font-semibold", !compact && "float-left mb-4 w-full")}>{group.title}</legend>}
          {group.description && <p className="clear-both mb-4 text-sm text-muted-foreground">{group.description}</p>}
          <div className={cn("clear-both grid gap-4 sm:grid-cols-2", compact && group.title && "mt-3")}>
            {group.fields
              .filter((field) => field.show?.(values) ?? true)
              .map((field) => (
                <FormField
                  key={field.name}
                  field={field}
                  control={control}
                  values={values}
                  labels={labels}
                  id={`${formId}-${field.name}`}
                  onSet={(value) => {
                    const patch = field.onSet?.(value, getValues());
                    if (patch) for (const [name, next] of Object.entries(patch)) setValue(name, next, { shouldDirty: true });
                  }}
                />
              ))}
          </div>
          {group.after && <Fragment>{group.after(values)}</Fragment>}
        </fieldset>
      ))}
      {confirming ? (
        <Notice
          tone="warning"
          title="Please check this"
          action={
            <>
              <Button type="button" size="sm" disabled={pending} onClick={() => run(confirming.raw, true)}>
                Save anyway
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                Go back
              </Button>
            </>
          }
        >
          {confirming.message}
        </Notice>
      ) : (
        <>
          {problem && <Notice tone="danger">{problem}</Notice>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {(onCancel || !compact) && (
              <Button type="button" variant="ghost" onClick={onCancel ?? (() => router.back())} disabled={pending}>
                Cancel
              </Button>
            )}
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" aria-hidden />}
              {submitLabel}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

function FormField({ field, control, values, labels, id, onSet }: { field: Field; control: Control<FieldValues>; values: Values; labels: Record<string, string | null | undefined>; id: string; onSet: (value: unknown) => void }) {
  const hint = typeof field.hint === "function" ? field.hint(values) : field.hint;
  const type = field.type ?? "text";
  const disabled = field.disabled?.(values) ?? false;
  return (
    <Controller
      name={field.name}
      control={control}
      render={({ field: input, fieldState }) => {
        const error = fieldState.error?.message;
        const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
        const common = { id, "aria-invalid": !!error, "aria-describedby": described, disabled };
        const change = (value: unknown) => {
          input.onChange(value);
          onSet(value);
        };
        const value = input.value as string | undefined;
        if (type === "switch") {
          return (
            <div className={cn("flex items-start justify-between gap-4 sm:col-span-full")}>
              <div>
                <label htmlFor={id} className="text-sm font-medium">
                  {field.label}
                </label>
                {hint && (
                  <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted-foreground">
                    {hint}
                  </p>
                )}
              </div>
              <Switch {...common} ref={input.ref} checked={!!input.value} onCheckedChange={change} />
            </div>
          );
        }
        return (
          <div className={cn("flex min-w-0 flex-col gap-1.5", (field.full || type === "textarea") && "sm:col-span-full")}>
            <label htmlFor={id} id={`${id}-label`} className="text-sm font-medium">
              {field.label}
              {field.required && (
                <span className="text-gold" aria-hidden>
                  {" "}
                  *
                </span>
              )}
            </label>
            {type === "textarea" ? (
              <Textarea {...common} ref={input.ref} value={value ?? ""} onChange={(event) => change(event.target.value)} onBlur={input.onBlur} rows={field.rows ?? 4} placeholder={field.placeholder} className="bg-elevated" />
            ) : type === "select" ? (
              <NativeSelect {...common} value={value ?? ""} onChange={change} options={field.options ?? []} placeholder={field.emptyOption} aria-label={field.label} className="w-full text-foreground sm:max-w-none" />
            ) : type === "combo" ? (
              <Combobox {...common} ref={input.ref} value={value ?? ""} onChange={change} source={field.source!} params={field.sourceParams?.(values)} allowNew={field.allowNew} currentLabel={(value && labels[value]) || undefined} placeholder={field.placeholder ?? "Choose"} aria-label={field.label} />
            ) : type === "checks" ? (
              <div role="group" aria-labelledby={`${id}-label`} className="flex min-h-9 flex-wrap items-center gap-x-5 gap-y-2">
                {(field.options ?? []).map((option) => {
                  const list = (input.value as string[] | undefined) ?? [];
                  return (
                    <label key={option.value} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={list.includes(option.value)} onCheckedChange={(checked) => change(checked ? [...list, option.value] : list.filter((item) => item !== option.value))} />
                      {option.label}
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="relative">
                {type === "money" && <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">₹</span>}
                <Input
                  {...common}
                  ref={input.ref}
                  name={input.name}
                  type={type === "money" || type === "percent" ? "text" : type}
                  inputMode={type === "money" || type === "percent" ? "decimal" : type === "number" ? "numeric" : undefined}
                  value={value ?? ""}
                  onChange={(event) => change(event.target.value)}
                  onBlur={input.onBlur}
                  placeholder={field.placeholder}
                  autoComplete={field.autoComplete ?? "off"}
                  className={cn("bg-elevated", type === "money" && "tnum pl-7", type === "percent" && "tnum pr-8", type === "color" && "w-20 p-1")}
                />
                {type === "percent" && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground">%</span>}
              </div>
            )}
            {hint && (
              <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                {hint}
              </p>
            )}
            {error && (
              <p id={`${id}-error`} className="text-xs text-danger">
                {error}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}
