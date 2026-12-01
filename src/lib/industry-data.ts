import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";

export async function getIndustryData() {
  const db = await getDb();
  const [projects, clients, phases, ideas, votes, notes, devices, receivables, txs, accounts] = await Promise.all([
    db.select().from(s.projects).where(eq(s.projects.division, "industry")).orderBy(desc(s.projects.createdAt)),
    db.select().from(s.clients).orderBy(asc(s.clients.name)),
    db.select().from(s.industryPhases).orderBy(asc(s.industryPhases.sort)),
    db.select().from(s.ideas).orderBy(desc(s.ideas.createdAt)),
    db.select().from(s.ideaVotes),
    db.select().from(s.projectNotes).orderBy(desc(s.projectNotes.date), desc(s.projectNotes.createdAt)),
    db.select().from(s.devices).orderBy(asc(s.devices.name)),
    db.select().from(s.receivables).where(eq(s.receivables.division, "industry")).orderBy(asc(s.receivables.dueDate)),
    db
      .select({ id: s.transactions.id, type: s.transactions.type, amount: s.transactions.amount, date: s.transactions.date, description: s.transactions.description, category: s.transactions.category, projectId: s.transactions.projectId })
      .from(s.transactions)
      .where(eq(s.transactions.division, "industry"))
      .orderBy(desc(s.transactions.date)),
    db.select({ id: s.accounts.id, name: s.accounts.name }).from(s.accounts).where(eq(s.accounts.archived, false)).orderBy(asc(s.accounts.sort)),
  ]);
  return {
    projects: projects.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
    clients: clients.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    phases,
    ideas: ideas.map((i) => ({ ...i, createdAt: i.createdAt.toISOString(), voters: votes.filter((v) => v.ideaId === i.id).map((v) => v.userId) })),
    notes: notes.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    devices,
    receivables: receivables.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    txs,
    accounts,
  };
}

export type IndustryData = Awaited<ReturnType<typeof getIndustryData>>;
export type IndustryProject = IndustryData["projects"][number];
