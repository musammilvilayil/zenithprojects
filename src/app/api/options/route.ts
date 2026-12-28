import { z } from "zod";
import { code, LEAD_STATUS, parseCode, PROJECT_STATUS, type Option } from "@/lib/labels";
import { formatPhone, phoneDigits } from "@/lib/text";
import { authorize } from "@/server/auth/session";
import { db } from "@/server/db";
import { respond } from "@/server/route";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  source: z.enum(["clients", "projects", "colleges", "departments", "referrals", "leads", "ideas"]),
  q: z.string().max(100).default(""),
  college: z.string().max(60).optional(),
});

const LIMIT = 20;
const like = (q: string) => ({ contains: q, mode: "insensitive" as const });

/** Choices for the searchable pickers. */
async function find({ source, q, college }: z.infer<typeof querySchema>): Promise<Option[]> {
  const digits = phoneDigits(q);
  const byPhone = digits.length >= 4 ? [{ phoneKey: { contains: digits } }] : [];
  if (source === "clients") {
    const number = parseCode("client", q);
    const rows = await db.client.findMany({ where: { archivedAt: null, ...(q ? { OR: [{ name: like(q) }, ...byPhone, ...(number ? [{ number }] : [])] } : {}) }, orderBy: q ? { name: "asc" } : { createdAt: "desc" }, take: LIMIT, include: { college: { select: { name: true } } } });
    return rows.map((row) => ({ value: row.id, label: row.name, hint: [code("client", row.number), formatPhone(row.phone ?? row.whatsapp), row.college?.name].filter(Boolean).join(" · ") }));
  }
  if (source === "projects") {
    const number = parseCode("project", q);
    const rows = await db.project.findMany({ where: { archivedAt: null, ...(q ? { OR: [{ name: like(q) }, { client: { name: like(q) } }, ...(number ? [{ number }] : [])] } : {}) }, orderBy: { number: "desc" }, take: LIMIT, include: { client: { select: { name: true } } } });
    return rows.map((row) => ({ value: row.id, label: row.name, hint: `${code("project", row.number)} · ${row.client.name} · ${PROJECT_STATUS[row.status]}` }));
  }
  if (source === "colleges") {
    const rows = await db.college.findMany({ where: { archivedAt: null, ...(q ? { OR: [{ name: like(q) }, { location: like(q) }] } : {}) }, orderBy: { name: "asc" }, take: LIMIT });
    return rows.map((row) => ({ value: row.id, label: row.name, hint: row.location ?? undefined }));
  }
  if (source === "departments") {
    if (!college) return [];
    const rows = await db.department.findMany({ where: { collegeId: college, ...(q ? { name: like(q) } : {}) }, orderBy: { name: "asc" }, take: LIMIT });
    return rows.map((row) => ({ value: row.id, label: row.name }));
  }
  if (source === "referrals") {
    const rows = await db.referral.findMany({ where: { status: "ACTIVE", ...(q ? { OR: [{ name: like(q) }, ...byPhone] } : {}) }, orderBy: { name: "asc" }, take: LIMIT, include: { college: { select: { name: true } } } });
    return rows.map((row) => ({ value: row.id, label: row.name, hint: [code("referral", row.number), row.college?.name].filter(Boolean).join(" · ") }));
  }
  if (source === "leads") {
    const number = parseCode("lead", q);
    const rows = await db.lead.findMany({ where: { archivedAt: null, mergedIntoId: null, ...(q ? { OR: [{ clientName: like(q) }, ...byPhone, ...(number ? [{ number }] : [])] } : {}) }, orderBy: { createdAt: "desc" }, take: LIMIT });
    return rows.map((row) => ({ value: row.id, label: row.clientName, hint: `${code("lead", row.number)} · ${LEAD_STATUS[row.status]}` }));
  }
  const rows = await db.abstract.findMany({ where: { status: { not: "ARCHIVED" }, ...(q ? { title: like(q) } : {}) }, orderBy: { createdAt: "desc" }, take: LIMIT });
  return rows.map((row) => ({ value: row.id, label: row.title, hint: code("idea", row.number) }));
}

export async function GET(request: Request) {
  return respond(async () => {
    await authorize("crm.manage");
    const query = querySchema.parse(Object.fromEntries([...new URL(request.url).searchParams].filter(([, value]) => value)));
    return Response.json(await find(query), { headers: { "Cache-Control": "private, no-store" } });
  });
}
