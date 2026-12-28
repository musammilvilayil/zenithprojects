import { code, parseCode } from "@/lib/labels";
import { formatPhone, phoneDigits } from "@/lib/text";
import { authorize } from "@/server/auth/session";
import { db } from "@/server/db";
import { respond } from "@/server/route";

export const dynamic = "force-dynamic";

export interface SearchHit {
  group: string;
  title: string;
  hint: string;
  href: string;
}

export async function GET(request: Request) {
  return respond(async () => {
    await authorize("crm.manage");
    const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return Response.json([]);
    const text = { contains: q, mode: "insensitive" as const };
    const digits = phoneDigits(q);
    const phone = digits.length >= 5 ? [{ phoneKey: { contains: digits } }] : [];
    const number = (kind: "lead" | "project" | "client") => {
      const value = parseCode(kind, q);
      return value ? [{ number: value }] : [];
    };
    const take = 5;
    const [projects, leads, clients, referrals, colleges, ideas, tasks] = await Promise.all([
      db.project.findMany({ where: { OR: [{ name: text }, { client: { name: text } }, ...number("project")] }, take, orderBy: { number: "desc" }, include: { client: { select: { name: true } } } }),
      db.lead.findMany({ where: { mergedIntoId: null, OR: [{ clientName: text }, ...phone, ...number("lead")] }, take, orderBy: { number: "desc" } }),
      db.client.findMany({ where: { OR: [{ name: text }, { email: text }, ...phone, ...number("client")] }, take, orderBy: { name: "asc" } }),
      db.referral.findMany({ where: { OR: [{ name: text }, ...phone] }, take, orderBy: { name: "asc" } }),
      db.college.findMany({ where: { name: text }, take, orderBy: { name: "asc" } }),
      db.abstract.findMany({ where: { OR: [{ title: text }, { tags: { has: q.toLowerCase() } }] }, take, orderBy: { number: "desc" } }),
      db.projectTask.findMany({ where: { title: text }, take, orderBy: { number: "desc" }, include: { project: { select: { name: true } } } }),
    ]);
    const hits: SearchHit[] = [
      ...projects.map((row) => ({ group: "Projects", title: row.name, hint: `${code("project", row.number)} · ${row.client.name}`, href: `/projects/${row.id}` })),
      ...leads.map((row) => ({ group: "Enquiries", title: row.clientName, hint: `${code("lead", row.number)} · ${formatPhone(row.phone ?? row.whatsapp) || "No number"}`, href: `/enquiries/${row.id}` })),
      ...clients.map((row) => ({ group: "Clients", title: row.name, hint: `${code("client", row.number)} · ${formatPhone(row.phone ?? row.whatsapp) || "No number"}`, href: `/clients/${row.id}` })),
      ...referrals.map((row) => ({ group: "Referral people", title: row.name, hint: code("referral", row.number), href: `/referrals/${row.id}` })),
      ...colleges.map((row) => ({ group: "Colleges", title: row.name, hint: row.location ?? "", href: `/colleges/${row.id}` })),
      ...tasks.map((row) => ({ group: "Tasks", title: row.title, hint: row.project?.name ?? "No project", href: `/tasks/${row.id}` })),
      ...ideas.map((row) => ({ group: "Project ideas", title: row.title, hint: code("idea", row.number), href: `/abstracts/${row.id}` })),
    ];
    return Response.json(hits, { headers: { "Cache-Control": "private, no-store" } });
  });
}
