import { uploadSchema } from "@/lib/schemas/documents";
import { assertSameOrigin, authorize } from "@/server/auth/session";
import { startUpload } from "@/server/documents/service";
import { AppError } from "@/server/errors";
import { enforce } from "@/server/rate-limit";
import { respond } from "@/server/route";

export async function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const user = await authorize("documents.manage");
    await enforce(`upload:${user.id}`, 120, 3600, "Too many uploads.");
    const parsed = uploadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? "Check the file and try again.", "INVALID");
    return Response.json(await startUpload(parsed.data, user.id), { status: 201 });
  });
}
