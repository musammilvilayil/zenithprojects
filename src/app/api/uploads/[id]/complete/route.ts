import { revalidatePath } from "next/cache";
import { assertSameOrigin, authorize } from "@/server/auth/session";
import { completeUpload } from "@/server/documents/service";
import { respond } from "@/server/route";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    assertSameOrigin(request);
    const user = await authorize("documents.manage");
    const document = await completeUpload((await params).id, user.id);
    revalidatePath("/", "layout");
    return Response.json({ id: document.id, name: document.name });
  });
}
