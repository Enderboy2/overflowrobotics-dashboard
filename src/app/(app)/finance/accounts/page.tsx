import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { getSettings } from "@/lib/settings";
import { getMoneyPicture } from "@/lib/money";
import { isFinance } from "@/lib/perm";
import { AccountsClient } from "./client";

export const metadata = { title: "Accounts & transfers" };

export default async function Page() {
  const me = await requireMe();
  if (!isFinance(me)) redirect("/finance");
  const settings = await getSettings();
  const db = await getDb();
  const [pic, transfers] = await Promise.all([getMoneyPicture(settings.season, settings.seasonStart), db.select().from(s.transfers).orderBy(desc(s.transfers.date))]);
  return <AccountsClient balances={pic.balances} unassigned={pic.unassigned} transfers={transfers.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() }))} />;
}
