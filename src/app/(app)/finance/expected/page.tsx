import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { isFinance, isLead } from "@/lib/perm";
import { divisionVisible } from "@/lib/finance-scope";
import { ExpectedClient } from "./client";

export const metadata = { title: "Expected income" };

export default async function Page() {
  const me = await requireMe();
  if (!isLead(me)) redirect("/finance/requests");
  const db = await getDb();
  const [rows, schools, phases, sponsors, accounts] = await Promise.all([
    db.select().from(s.receivables).orderBy(asc(s.receivables.dueDate)),
    db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools).orderBy(asc(s.schools.name)),
    db.select({ id: s.industryPhases.id, name: s.industryPhases.name }).from(s.industryPhases).orderBy(asc(s.industryPhases.sort)),
    isFinance(me) ? db.select({ id: s.sponsors.id, name: s.sponsors.name }).from(s.sponsors) : Promise.resolve([]),
    db.select({ id: s.accounts.id, name: s.accounts.name }).from(s.accounts).where(eq(s.accounts.archived, false)).orderBy(asc(s.accounts.sort)),
  ]);
  const visible = divisionVisible(me);
  return <ExpectedClient rows={rows.filter((r) => visible(r.division)).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))} refs={{ schools, phases, sponsors }} accounts={accounts} />;
}
