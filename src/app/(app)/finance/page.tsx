import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { getMoneyPicture } from "@/lib/money";
import { isFinance, isLead, moneyDivisions } from "@/lib/perm";
import { Overview } from "./overview";

export const metadata = { title: "Finance" };

export default async function FinancePage() {
  const me = await requireMe();
  if (!isLead(me)) redirect("/finance/requests");
  const settings = await getSettings();
  const pic = await getMoneyPicture(settings.season, settings.seasonStart);
  const fin = isFinance(me);
  const allowed = fin ? null : (moneyDivisions(me) as string[]);
  const scoped = allowed
    ? {
        ...pic,
        byDivision: pic.byDivision.filter((d) => allowed.includes(d.division)),
        balances: [],
        unassigned: 0,
        budgets: pic.budgets.filter((b) => allowed.includes(b.division)),
        seasonTx: pic.seasonTx.filter((t) => allowed.includes(t.division)),
        recent: pic.recent.filter((t) => allowed.includes(t.division) || t.paidBy === me.id),
        forecast: pic.forecast.map((f) => ({ ...f, expectedIn: allowed.reduce((a, d) => a + (f.byDivision[d] ?? 0), 0), committedOut: 0 })),
        undated: 0,
      }
    : pic;
  return <Overview pic={scoped} fin={fin} season={settings.season} />;
}
