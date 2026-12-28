"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { changePasswordSchema, forgotSchema, loginSchema, resetSchema } from "@/lib/schemas/account";
import { failure, invalid } from "@/server/action";
import { changePassword as change, checkCredentials, completeReset, requestReset } from "@/server/auth/service";
import { clientIp, createSession, endSession, getUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";

/** Actions that must work without a full session: signing in and choosing a password. */
async function open<Schema extends z.ZodType, Output>(schema: Schema, input: unknown, handler: (value: z.output<Schema>) => Promise<Output>): Promise<ActionResult<Output>> {
  try {
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    return { ok: true, data: await handler(parsed.data) };
  } catch (error) {
    unstable_rethrow(error);
    return failure(error);
  }
}

export async function login(input: z.input<typeof loginSchema>) {
  return open(loginSchema, input, async ({ email, password }) => {
    await createSession(await checkCredentials(email, password, await clientIp()));
    return null;
  });
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}

export async function forgotPassword(input: z.input<typeof forgotSchema>) {
  return open(forgotSchema, input, async ({ email }) => {
    await requestReset(email, await clientIp());
    return null;
  });
}

export async function resetPassword(input: z.input<typeof resetSchema>) {
  return open(resetSchema, input, async ({ token, password }) => {
    await completeReset(token, password, await clientIp());
    return null;
  });
}

export async function changePassword(input: z.input<typeof changePasswordSchema>) {
  return open(changePasswordSchema, input, async ({ current, password }) => {
    const user = await getUser();
    if (!user) throw new AppError("Your session has ended. Sign in again.", "UNAUTHENTICATED");
    await change(user, current, password);
    return null;
  });
}
