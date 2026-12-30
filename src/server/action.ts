import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { Permission } from "@/lib/permissions";
import type { ActionResult } from "@/lib/action-result";
import { authorize, type SessionUser } from "./auth/session";
import { AppError, logError, toAppError } from "./errors";

/**
 * Wraps a Server Action: checks the session and permission, validates input,
 * and turns failures into a result the form can show. Every mutation by a partner uses it,
 * so no action can skip the server-side checks.
 */
export function action<Schema extends z.ZodType, Output>(
  permission: Permission,
  schema: Schema,
  handler: (input: z.output<Schema>, user: SessionUser) => Promise<Output>,
): (input: z.input<Schema>) => Promise<ActionResult<Output>> {
  return async (input) => {
    try {
      const user = await authorize(permission);
      const parsed = schema.safeParse(input);
      if (!parsed.success) return invalid(parsed.error);
      const data = await handler(parsed.data, user);
      revalidatePath("/", "layout");
      return { ok: true, data };
    } catch (error) {
      unstable_rethrow(error);
      return failure(error);
    }
  };
}

/** For the few actions that must work without a session: signing in, choosing a password and the client form. */
export async function open<Schema extends z.ZodType, Output>(schema: Schema, input: unknown, handler: (value: z.output<Schema>) => Promise<Output>): Promise<ActionResult<Output>> {
  try {
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    return { ok: true, data: await handler(parsed.data) };
  } catch (error) {
    unstable_rethrow(error);
    return failure(error);
  }
}

export function invalid(error: z.ZodError): ActionResult<never> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !fields[key]) fields[key] = issue.message;
  }
  const first = error.issues[0];
  return { ok: false, code: "INVALID", error: Object.keys(fields).length ? "Check the highlighted fields." : (first?.message ?? "Check the details and try again."), fields };
}

export function failure(error: unknown): ActionResult<never> {
  const known = toAppError(error);
  if (known) return { ok: false, code: known.code, error: known.message, fields: known.fields };
  logError("action", error);
  return { ok: false, code: "UNKNOWN", error: "Something went wrong on the server. Nothing was saved. Try again." };
}

export { AppError };
