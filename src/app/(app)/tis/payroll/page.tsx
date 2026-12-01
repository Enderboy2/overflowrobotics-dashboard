import { asc, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { PayrollClient } from "./client";

export const metadata = { title: "TIS payroll" };

export default async function Page() {
  const db = await getDb();
  const accounts = await db.select({ id: s.accounts.id, name: s.accounts.name }).from(s.accounts).where(eq(s.accounts.archived, false)).orderBy(asc(s.accounts.sort));
  return <PayrollClient accounts={accounts} />;
}
