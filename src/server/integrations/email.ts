import "server-only";
import { AppError } from "../errors";
import { recordFailure, recordSuccess, requireIntegration } from "./store";

/** Sends one plain-text email through Resend. Throws NOT_CONFIGURED when email is not set up. */
export async function sendEmail(message: { to: string; subject: string; text: string }): Promise<void> {
  const { apiKey, from } = await requireIntegration("email");
  let problem: string;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return recordSuccess("email");
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    problem = `Resend answered ${response.status}${body?.message ? `: ${body.message}` : ""}`;
  } catch (error) {
    problem = `Resend could not be reached: ${error instanceof Error ? error.message : "unknown error"}`;
  }
  await recordFailure("email", problem);
  throw new AppError(problem, "EXTERNAL");
}
