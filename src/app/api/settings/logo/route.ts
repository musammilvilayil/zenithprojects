import { readFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { matchesType } from "@/lib/files";
import { audit } from "@/server/audit";
import { assertSameOrigin, authorize } from "@/server/auth/session";
import { db } from "@/server/db";
import { currentStorage, newKey, storageFor } from "@/server/documents/storage";
import { AppError, logError } from "@/server/errors";
import { respond } from "@/server/route";
import { readBusiness, saveBusiness } from "@/server/settings";

export const dynamic = "force-dynamic";
const MAX = 1024 * 1024;

export async function GET() {
  return respond(async () => {
    await authorize("documents.manage");
    const business = await readBusiness(db);
    const bytes = business.logoKey ? await storageFor(business.logoDriver).read(business.logoKey) : new Uint8Array(await readFile(path.join(process.cwd(), "assets", "logo.png")));
    return new Response(bytes as BodyInit, { headers: { "Content-Type": business.logoType || "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  });
}

export async function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const user = await authorize("settings.manage");
    if (Number(request.headers.get("content-length") ?? 0) > MAX) throw new AppError("Use a logo smaller than 1 MB.", "INVALID");
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX) throw new AppError("Use a logo smaller than 1 MB.", "INVALID");
    const type = matchesType("png", bytes) ? "png" : matchesType("jpg", bytes) ? "jpg" : null;
    if (!type) throw new AppError("Use a PNG or JPG image.", "INVALID");
    const storage = currentStorage();
    const key = newKey(type);
    const mime = type === "png" ? "image/png" : "image/jpeg";
    await storage.write(key, bytes, mime);
    await replaceLogo(user.id, { logoKey: key, logoDriver: storage.name, logoType: mime });
    return Response.json({ saved: true });
  });
}

export async function DELETE(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const user = await authorize("settings.manage");
    await replaceLogo(user.id, { logoKey: "", logoDriver: "", logoType: "" });
    return Response.json({ saved: true });
  });
}

async function replaceLogo(userId: string, logo: { logoKey: string; logoDriver: string; logoType: string }) {
  const before = await readBusiness(db);
  await saveBusiness(db, { ...before, ...logo });
  await audit(db, { userId, action: "settings.logo", entity: "AppSetting", entityId: "business", summary: logo.logoKey ? "Changed the logo" : "Went back to the Zenith logo" });
  if (before.logoKey) await storageFor(before.logoDriver).remove(before.logoKey).catch((error) => logError("storage.remove", error));
  revalidatePath("/", "layout");
}
