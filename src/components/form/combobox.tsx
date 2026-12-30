"use client";

import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import type { Option } from "@/lib/labels";
import { nameKey } from "@/lib/text";

export type OptionSource = "clients" | "projects" | "colleges" | "departments" | "referrals" | "leads" | "ideas";
const NEW = "new:";

/** The choices with every typed word in their name. */
function matching(choices: Option[], typed: string): Option[] {
  const words = nameKey(typed).split(" ");
  return choices.filter(({ label }) => words.every((word) => nameKey(label).includes(word))).slice(0, 50);
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  source?: OptionSource;
  /** The whole list, on pages that cannot ask the server for it. */
  choices?: Option[];
  /** Extra query values, for example the college whose departments to list. */
  params?: Record<string, string>;
  /** Lets the person type a name that is not in the list yet. */
  allowNew?: boolean;
  currentLabel?: string;
  placeholder?: string;
  className?: string;
  id?: string;
  ref?: Ref<HTMLButtonElement>;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/** A searchable picker. Backed by the server, unless it is given its choices, so it stays quick with thousands of records. */
export function Combobox({ value, onChange, source, choices, params, allowNew, currentLabel, placeholder = "Choose", className, ref, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Option[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const [picked, setPicked] = useState<Option | null>(null);
  const extra = new URLSearchParams(params).toString();
  const request = useRef(0);

  useEffect(() => {
    if (!open || !source) return;
    const id = ++request.current;
    const timer = setTimeout(
      async () => {
        setState("loading");
        try {
          const response = await fetch(`/api/options?source=${source}&q=${encodeURIComponent(query)}${extra ? `&${extra}` : ""}`);
          if (!response.ok) throw new Error();
          const data = (await response.json()) as Option[];
          if (id !== request.current) return;
          setFound(data);
          setState("idle");
        } catch {
          if (id === request.current) setState("failed");
        }
      },
      query ? 200 : 0,
    );
    return () => clearTimeout(timer);
  }, [open, query, source, extra]);

  const options = choices ? matching(choices, query) : found;
  const label = !value ? null : value.startsWith(NEW) ? value.slice(NEW.length) : picked?.value === value ? picked.label : (options.find((option) => option.value === value)?.label ?? currentLabel ?? "Selected");
  const typed = query.trim();
  const canAdd = allowNew && typed.length > 1 && !options.some((option) => option.label.toLowerCase() === typed.toLowerCase());

  function choose(option: Option) {
    setPicked(option);
    onChange(option.value);
    setOpen(false);
    setQuery("");
  }

  return (
    <div className={cn("relative w-full", className)}>
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger
          ref={ref}
          type="button"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-elevated pr-8 pl-3 text-left text-base md:text-sm aria-invalid:border-destructive disabled:opacity-50",
            !label && "text-muted-foreground",
          )}
          {...props}
        >
          <span className="truncate">
            {label ?? placeholder}
            {value.startsWith(NEW) && <span className="text-gold"> (new)</span>}
          </span>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
          <Command shouldFilter={false}>
            <CommandInput value={query} onValueChange={setQuery} placeholder={allowNew ? "Search, or type a new name" : "Search"} className="text-base md:text-sm" />
            <CommandList>
              {state === "failed" ? (
                <p className="px-3 py-6 text-center text-sm text-danger">The list could not be loaded. Check the connection and try again.</p>
              ) : (
                <>
                  {!canAdd && <CommandEmpty>{state === "loading" ? "Loading…" : typed ? "Nothing matches." : allowNew ? "Nothing here yet. Type a name to add it." : "Nothing here yet."}</CommandEmpty>}
                  <CommandGroup>
                    {options.map((option) => (
                      <CommandItem key={option.value} value={option.value} onSelect={() => choose(option)}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{option.label}</span>
                          {option.hint && <span className="block truncate text-xs text-faint">{option.hint}</span>}
                        </span>
                        {option.value === value && <Check className="text-gold" aria-hidden />}
                      </CommandItem>
                    ))}
                    {canAdd && (
                      <CommandItem value={`${NEW}${typed}`} onSelect={() => choose({ value: `${NEW}${typed}`, label: typed })}>
                        <Plus aria-hidden /> Add “{typed}”
                      </CommandItem>
                    )}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && !props.disabled ? (
        <button type="button" aria-label={`Clear ${props["aria-label"] ?? "choice"}`} onClick={() => (setPicked(null), onChange(""))} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      ) : (
        <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-faint" aria-hidden />
      )}
    </div>
  );
}
