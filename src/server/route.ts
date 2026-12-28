import "server-only";
import { unstable_rethrow } from "next/navigation";
import { HTTP_STATUS, logError, toAppError } from "./errors";

/** JSON error handling for route handlers. */
export async function respond(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error);
    const known = toAppError(error);
    if (known) return Response.json({ error: known.message, code: known.code }, { status: HTTP_STATUS[known.code] });
    logError("route", error);
    return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
  }
}

export function attachment(filename: string, inline = false): string {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
