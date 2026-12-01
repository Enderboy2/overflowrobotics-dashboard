"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema as s } from "@/db";
import type { DB } from "@/db";
import { actor, deny } from "@/lib/auth";
import { managesDivision, type Me } from "@/lib/perm";
import { log, notify } from "@/lib/log";
import { safe } from "@/lib/safe";

const done = () => revalidatePath("/", "layout");
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optStr = z
  .string()
  .trim()
  .max(8000)
  .nullish()
  .transform((v) => v || null);
const optId = z
  .string()
  .uuid()
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);
const optNum = z.number().min(0).nullish().transform((v) => v ?? null);

const manager = (me: Me) => managesDivision(me, "industry");

async function project(db: DB, id: string) {
  const [p] = await db.select().from(s.projects).where(and(eq(s.projects.id, id), eq(s.projects.division, "industry")));
  if (!p) deny("Project not found");
  return p;
}
const canEditProject = (me: Me, p: { leadId: string | null }) => manager(me) || p.leadId === me.id;
const inIndustry = (me: Me) => manager(me) || me.memberships.some((m) => m.division === "industry");

async function industryUnitId(db: DB) {
  const [u] = await db.select().from(s.subteams).where(eq(s.subteams.division, "industry"));
  return u?.id ?? null;
}

/* ───────── Clients ───────── */

const ClientInput = z.object({
  name: z.string().trim().min(1).max(160),
  sector: optStr,
  address: optStr,
  contactName: optStr,
  contactRole: optStr,
  contactPhone: optStr,
  contactEmail: optStr,
  notes: optStr,
});

export async function saveClient(id: string | null, input: z.input<typeof ClientInput>) {
  return safe(async () => {
    const me = await actor();
    if (!manager(me)) deny("Only Industry heads and subheads can edit clients.");
    const v = ClientInput.parse(input);
    const db = await getDb();
    if (id) await db.update(s.clients).set(v).where(eq(s.clients.id, id));
    else id = (await db.insert(s.clients).values(v).returning())[0].id;
    done();
    return id;
  });
}

export async function deleteClient(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!manager(me)) deny();
    const db = await getDb();
    await db.delete(s.clients).where(eq(s.clients.id, id));
    done();
  });
}

/* ───────── Phases ───────── */

export async function savePhases(rows: { id?: string; name: string; color: string; closed: boolean }[]) {
  return safe(async () => {
    const me = await actor();
    if (!manager(me)) deny("Only Industry heads and subheads can edit phases.");
    const v = z.array(z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), closed: z.boolean() })).min(1).parse(rows);
    const db = await getDb();
    const existing = await db.select().from(s.industryPhases);
    for (const [i, r] of v.entries()) {
      if (r.id) await db.update(s.industryPhases).set({ name: r.name, color: r.color, closed: r.closed, sort: i + 1 }).where(eq(s.industryPhases.id, r.id));
      else await db.insert(s.industryPhases).values({ name: r.name, color: r.color, closed: r.closed, sort: i + 1 });
    }
    for (const e of existing) if (!v.some((r) => r.id === e.id)) await db.delete(s.industryPhases).where(eq(s.industryPhases.id, e.id));
    done();
  });
}

/* ───────── Projects ───────── */

const ProjectInput = z.object({
  name: z.string().trim().min(1).max(160),
  clientId: optId,
  phaseId: optId,
  leadId: optId,
  contractValue: optNum,
  budget: optNum,
  problem: optStr,
  description: optStr,
  startDate: DATE.nullish().or(z.literal("")).transform((v) => v || null),
  targetDate: DATE.nullish().or(z.literal("")).transform((v) => v || null),
  status: z.enum(["planned", "active", "on_hold", "done"]),
});

export async function saveIndustryProject(id: string | null, input: z.input<typeof ProjectInput>) {
  return safe(async () => {
    const me = await actor();
    const v = ProjectInput.parse(input);
    const db = await getDb();
    if (id) {
      const p = await project(db, id);
      if (!canEditProject(me, p)) deny("Only Industry leads and the project lead can edit this project.");
      if (v.phaseId !== p.phaseId) await log(db, me.id, "project", id, "phase", { from: p.phaseId, to: v.phaseId });
      await db.update(s.projects).set(v).where(eq(s.projects.id, id));
    } else {
      if (!manager(me)) deny("Only Industry heads and subheads can create projects.");
      const [p] = await db
        .insert(s.projects)
        .values({ ...v, division: "industry", subteamId: await industryUnitId(db) })
        .returning();
      id = p.id;
      await log(db, me.id, "project", id, "created", { name: v.name });
      if (v.leadId) await notify(db, me.id, [v.leadId], { title: `You're leading the industry project ${v.name}`, href: `/industry/${id}` });
    }
    done();
    return id;
  });
}

export async function setProjectPhase(id: string, phaseId: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const p = await project(db, id);
    if (!canEditProject(me, p)) deny("Only Industry leads and the project lead can move this project.");
    const [ph] = await db.select().from(s.industryPhases).where(eq(s.industryPhases.id, phaseId));
    await db.update(s.projects).set({ phaseId, status: ph?.closed ? "done" : p.status === "done" ? "active" : p.status }).where(eq(s.projects.id, id));
    await log(db, me.id, "project", id, "phase", { from: p.phaseId, to: phaseId, name: ph?.name });
    const due = await db.select().from(s.receivables).where(and(eq(s.receivables.projectId, id), eq(s.receivables.phaseId, phaseId), eq(s.receivables.status, "expected")));
    if (due.length) {
      const finance = (await db.select({ id: s.users.id, exec: s.users.exec, fin: s.users.financeAccess }).from(s.users).where(eq(s.users.active, true))).filter((u) => u.exec === "cfo" || u.fin).map((u) => u.id);
      await notify(db, me.id, finance, { title: `${p.name} reached ${ph?.name}: ${due.length} payment${due.length === 1 ? "" : "s"} can be invoiced`, href: `/industry/${id}?tab=money` });
    }
    done();
  });
}

export async function deleteIndustryProject(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!manager(me)) deny();
    const db = await getDb();
    const p = await project(db, id);
    await db.delete(s.projects).where(eq(s.projects.id, id));
    await log(db, me.id, "project", id, "deleted", { name: p.name });
    done();
  });
}

/* ───────── Brainstorm ───────── */

const IdeaInput = z.object({
  projectId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: optStr,
  feasibility: z.number().int().min(1).max(5).nullish().transform((v) => v ?? null),
  impact: z.number().int().min(1).max(5).nullish().transform((v) => v ?? null),
  costEstimate: optNum,
  effortDays: optNum,
});

export async function saveIdea(id: string | null, input: z.input<typeof IdeaInput>) {
  return safe(async () => {
    const me = await actor();
    if (!inIndustry(me)) deny("Only Industry members can add ideas.");
    const v = IdeaInput.parse(input);
    const db = await getDb();
    await project(db, v.projectId);
    if (id) {
      const [i] = await db.select().from(s.ideas).where(eq(s.ideas.id, id));
      if (i?.createdBy !== me.id && !manager(me)) deny();
      await db.update(s.ideas).set(v).where(eq(s.ideas.id, id));
    } else await db.insert(s.ideas).values({ ...v, createdBy: me.id });
    done();
  });
}

export async function setIdeaStatus(id: string, status: "open" | "shortlisted" | "selected" | "rejected") {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const [i] = await db.select().from(s.ideas).where(eq(s.ideas.id, id));
    if (!i) return;
    const p = await project(db, i.projectId);
    if (!canEditProject(me, p)) deny("Only the project lead or Industry leads can decide on ideas.");
    await db.update(s.ideas).set({ status }).where(eq(s.ideas.id, id));
    await log(db, me.id, "project", p.id, "idea", { title: i.title, status });
    done();
  });
}

export async function toggleVote(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!inIndustry(me)) deny();
    const db = await getDb();
    const [v] = await db.select().from(s.ideaVotes).where(and(eq(s.ideaVotes.ideaId, id), eq(s.ideaVotes.userId, me.id)));
    if (v) await db.delete(s.ideaVotes).where(and(eq(s.ideaVotes.ideaId, id), eq(s.ideaVotes.userId, me.id)));
    else await db.insert(s.ideaVotes).values({ ideaId: id, userId: me.id });
    done();
  });
}

export async function deleteIdea(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const [i] = await db.select().from(s.ideas).where(eq(s.ideas.id, id));
    if (!i) return;
    if (i.createdBy !== me.id && !manager(me)) deny();
    await db.delete(s.ideas).where(eq(s.ideas.id, id));
    done();
  });
}

/** Turns an idea into a task on the project. */
export async function ideaToTask(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const [i] = await db.select().from(s.ideas).where(eq(s.ideas.id, id));
    if (!i) deny("Idea not found");
    const p = await project(db, i.projectId);
    if (!canEditProject(me, p)) deny();
    const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${s.tasks.sortOrder}), 0)` }).from(s.tasks);
    const [t] = await db
      .insert(s.tasks)
      .values({
        title: i.title,
        description: [i.description, i.effortDays ? `Estimated effort: ${i.effortDays} days` : null, i.costEstimate ? `Estimated cost: ${i.costEstimate}` : null].filter(Boolean).join("\n\n"),
        subteamId: p.subteamId ?? (await industryUnitId(db))!,
        projectId: p.id,
        status: "todo",
        priority: 2,
        createdBy: me.id,
        sortOrder: Number(max) + 1,
        estimateHours: i.effortDays ? i.effortDays * 6 : null,
      })
      .returning();
    await db.update(s.ideas).set({ status: "selected" }).where(eq(s.ideas.id, id));
    await log(db, me.id, "task", t.id, "created", { title: t.title });
    done();
    return t.number;
  });
}

/* ───────── Notes ───────── */

const NoteInput = z.object({
  projectId: z.string().uuid(),
  kind: z.enum(["note", "site_visit", "meeting", "requirement", "decision"]),
  title: z.string().trim().min(1).max(200),
  body: optStr,
  date: DATE,
});

export async function saveNote(id: string | null, input: z.input<typeof NoteInput>) {
  return safe(async () => {
    const me = await actor();
    if (!inIndustry(me)) deny();
    const v = NoteInput.parse(input);
    const db = await getDb();
    if (id) {
      const [n] = await db.select().from(s.projectNotes).where(eq(s.projectNotes.id, id));
      if (n?.createdBy !== me.id && !manager(me)) deny();
      await db.update(s.projectNotes).set(v).where(eq(s.projectNotes.id, id));
    } else await db.insert(s.projectNotes).values({ ...v, createdBy: me.id });
    done();
  });
}

export async function deleteNote(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const [n] = await db.select().from(s.projectNotes).where(eq(s.projectNotes.id, id));
    if (!n) return;
    if (n.createdBy !== me.id && !manager(me)) deny();
    await db.delete(s.projectNotes).where(eq(s.projectNotes.id, id));
    done();
  });
}

/* ───────── Devices ───────── */

const DeviceInput = z.object({
  projectId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  kind: optStr,
  serial: optStr,
  location: optStr,
  status: z.enum(["planned", "installed", "needs_service", "retired"]),
  installedOn: DATE.nullish().or(z.literal("")).transform((v) => v || null),
  nextService: DATE.nullish().or(z.literal("")).transform((v) => v || null),
  notes: optStr,
});

export async function saveDevice(id: string | null, input: z.input<typeof DeviceInput>) {
  return safe(async () => {
    const me = await actor();
    if (!inIndustry(me)) deny();
    const v = DeviceInput.parse(input);
    const db = await getDb();
    if (id) await db.update(s.devices).set(v).where(eq(s.devices.id, id));
    else await db.insert(s.devices).values(v);
    done();
  });
}

export async function deleteDevice(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!manager(me)) deny();
    const db = await getDb();
    await db.delete(s.devices).where(eq(s.devices.id, id));
    done();
  });
}
