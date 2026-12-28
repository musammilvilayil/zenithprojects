"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";
import { AutoForm, type AutoFormProps } from "@/components/form/auto-form";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/action-result";

/** A form in a dialog. It closes itself once the server has saved. */
export function FormDialog<Output>({ title, description, trigger, children, open: controlled, onOpenChange, ...form }: Omit<AutoFormProps<Output>, "onCancel" | "compact"> & {
  title: string;
  description?: ReactNode;
  trigger?: ReactNode;
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-surface sm:max-w-xl" aria-describedby={description ? undefined : ""}>
        <DialogHeader className="text-left">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <AutoForm
          {...form}
          compact
          onCancel={() => setOpen(false)}
          onSuccess={(data) => {
            setOpen(false);
            form.onSuccess?.(data);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

type Runner<Input, Output> = (input: Input) => Promise<ActionResult<Output>>;

/** A button that runs one server action, after a confirmation when the result is hard to undo. */
export function ActionButton<Input, Output>({ action, input, confirm, successMessage, redirectTo, onDone, children, disabled, ...props }: Omit<ComponentProps<typeof Button>, "onClick" | "action"> & {
  action: Runner<Input, Output>;
  input: Input;
  confirm?: { title: string; description: ReactNode; label: string; destructive?: boolean };
  successMessage?: string | ((data: Output) => string);
  redirectTo?: string;
  onDone?: (data: Output) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    try {
      const result = await action(input);
      if (result.ok) {
        const message = typeof successMessage === "function" ? successMessage(result.data) : successMessage;
        if (message) toast.success(message);
        onDone?.(result.data);
        if (redirectTo) router.push(redirectTo);
      } else toast.error(result.error, { duration: 8000 });
    } catch {
      toast.error("The server could not be reached. Check the connection and try again.");
    }
    setPending(false);
    setOpen(false);
  }

  return (
    <>
      <Button {...props} disabled={disabled || pending} onClick={() => (confirm ? setOpen(true) : void run())}>
        {pending && !open ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
        {children}
      </Button>
      {confirm && (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogContent className="bg-surface">
            <AlertDialogHeader>
              <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div>{confirm.description}</div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
              <Button variant={confirm.destructive === false ? "default" : "destructive"} disabled={pending} onClick={() => void run()}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                {confirm.label}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
