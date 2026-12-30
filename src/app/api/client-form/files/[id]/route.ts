import { assertSameOrigin } from "@/server/auth/session";
import { receiveFile } from "@/server/documents/service";
import { respond } from "@/server/route";

export const maxDuration = 60;

/** Takes the file a client chose, when files are kept on this computer. The random id in the address is the permission. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    assertSameOrigin(request);
    await receiveFile((await params).id, request.body, null);
    return Response.json({ stored: true });
  });
}
