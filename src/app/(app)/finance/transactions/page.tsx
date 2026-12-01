import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { getTransactions } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { isLead, isFinance } from "@/lib/perm";
import { txVisible } from "@/lib/finance-scope";
import { TransactionsClient } from "./client";

export const metadata = { title: "Transactions" };

export default async function Page() {
  const me = await requireMe();
  if (!isLead(me)) redirect("/finance/requests");
  const db = await getDb();
  const [txs, settings, sponsors, tasks, schools, accounts] = await Promise.all([
    getTransactions(),
    getSettings(),
    isFinance(me) ? db.select({ id: s.sponsors.id, name: s.sponsors.name }).from(s.sponsors) : Promise.resolve([]),
    db.select({ id: s.tasks.id, number: s.tasks.number, title: s.tasks.title, subteamId: s.tasks.subteamId }).from(s.tasks),
    db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools),
    db.select({ id: s.accounts.id, name: s.accounts.name }).from(s.accounts).where(eq(s.accounts.archived, false)).orderBy(s.accounts.sort),
  ]);
  return (
    <TransactionsClient
      rows={txs.filter(txVisible(me)).map((t) => ({ ...t, createdAt: t.createdAt.toISOString() }))}
      settings={settings}
      refs={{ sponsors, tasks, schools, accounts }}
    />
  );
}
