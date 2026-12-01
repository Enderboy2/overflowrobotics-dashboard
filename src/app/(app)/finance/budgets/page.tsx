import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { getBudgets, getTransactions } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { isFinance } from "@/lib/perm";
import { BudgetsClient } from "./client";

export const metadata = { title: "Budgets" };

export default async function Page() {
  const me = await requireMe();
  if (!isFinance(me)) redirect("/finance");
  const settings = await getSettings();
  const [budgets, txs] = await Promise.all([getBudgets(settings.season), getTransactions()]);
  const season = txs.filter((t) => t.date >= settings.seasonStart);
  // actuals keyed "<division>:<unit or *>:<kind>"
  const actual: Record<string, number> = {};
  for (const t of season) {
    const kind = t.type === "income" ? "income" : "expense";
    for (const k of [`${t.division}:*:${kind}`, ...(t.subteamId ? [`${t.division}:${t.subteamId}:${kind}`] : [`${t.division}:-:${kind}`])]) actual[k] = (actual[k] ?? 0) + t.amount;
  }
  return <BudgetsClient budgets={budgets.map((b) => ({ subteamId: b.subteamId, division: b.division, kind: b.kind, amount: b.amount, notes: b.notes }))} actual={actual} settings={settings} />;
}
