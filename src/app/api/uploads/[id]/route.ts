import { assertSameOrigin, authorize } from "@/server/auth/session";
import { receiveFile } from "@/server/documents/service";
import { respond } from "@/server/route";

export const maxDuration = 60;

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    assertSameOrigin(request);
    const user = await authorize("documents.manage");
    await receiveFile((await params).id, request.body, user.id);
    return Response.json({ stored: true });
  });
}
