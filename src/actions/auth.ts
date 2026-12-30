"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";
import { changePasswordSchema, forgotSchema, loginSchema, resetSchema } from "@/lib/schemas/account";
import { open } from "@/server/action";
import { changePassword as change, checkCredentials, completeReset, requestReset } from "@/server/auth/service";
import { clientIp, createSession, endSession, getUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";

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
