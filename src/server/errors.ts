/** An error whose message is safe and useful to show to the person using the app. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly code: "INVALID" | "NOT_FOUND" | "FORBIDDEN" | "UNAUTHENTICATED" | "CONFLICT" | "CONFIRM" | "RATE_LIMITED" | "NOT_CONFIGURED" | "EXTERNAL" = "INVALID",
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const HTTP_STATUS: Record<AppError["code"], number> = {
  INVALID: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  UNAUTHENTICATED: 401,
  CONFLICT: 409,
  CONFIRM: 409,
  RATE_LIMITED: 429,
  NOT_CONFIGURED: 503,
  EXTERNAL: 502,
};

export function notFound(what: string): AppError {
  return new AppError(`${what} was not found. It may have been removed.`, "NOT_FOUND");
}

/** Turns database errors into messages people can act on. Anything unknown stays unknown. */
export function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  const value = error as { code?: string; message?: string; meta?: { target?: unknown } };
  const message = value?.message ?? "";
  if (message.includes("APPEND_ONLY")) return new AppError("Financial and audit records cannot be changed or deleted. Record a reversal instead.", "FORBIDDEN");
  if (value?.code === "P2002") return new AppError("That record already exists.", "CONFLICT");
  if (value?.code === "P2025") return new AppError("That record was not found. It may have been removed.", "NOT_FOUND");
  if (value?.code === "P2003" || /foreign key|violates RESTRICT/i.test(message)) return new AppError("This is linked to other records, so it cannot be removed.", "CONFLICT");
  return null;
}

/** Logs details on the server without leaking them to the browser. */
export function logError(scope: string, error: unknown): void {
  const value = error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { message: String(error) };
  console.error(JSON.stringify({ level: "error", scope, time: new Date().toISOString(), ...value }));
}
