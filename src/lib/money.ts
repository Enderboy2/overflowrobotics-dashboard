import "server-only";
import { addMonths, format, startOfMonth, subMonths } from "date-fns";
import { asc, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { getBudgets, getRequests, getTransactions } from "./queries";
import type { MoneyDivision } from "@/db/schema";

export const MONEY_DIVISIONS: MoneyDivision[] = ["rov", "tis", "industry", "shared", "general"];

/** Everything the finance overview needs, computed once on the server. */
export async function getMoneyPicture(season: string, seasonStart: string) {
  const db = await getDb();
  const [txs, transfers, receivables, budgets, accounts, pay, requests] = await Promise.all([
    getTransactions(),
    db.select().from(s.transfers).orderBy(asc(s.transfers.date)),
    db.select().from(s.receivables),
    getBudgets(season),
    db.select().from(s.accounts).orderBy(asc(s.accounts.sort)),
    db.select({ amount: s.sessionStaff.amount, status: s.sessionStaff.payStatus }).from(s.sessionStaff).where(eq(s.sessionStaff.payStatus, "unpaid")),
    getRequests(),
  ]);
  const season_ = txs.filter((t) => t.date >= seasonStart);
  const today = format(new Date(), "yyyy-MM-dd");

  const byDivision = MONEY_DIVISIONS.map((d) => {
    const mine = season_.filter((t) => t.division === d);
    const income = mine.filter((t) => t.type === "income").reduce((a, t) => a + t.amount, 0);
    const expense = mine.filter((t) => t.type === "expense").reduce((a, t) => a + t.amount, 0);
    const tIn = transfers.filter((t) => t.toDivision === d && t.fromDivision !== d && t.date >= seasonStart).reduce((a, t) => a + t.amount, 0);
    const tOut = transfers.filter((t) => t.fromDivision === d && t.toDivision !== d && t.date >= seasonStart).reduce((a, t) => a + t.amount, 0);
    const open = receivables.filter((r) => r.division === d && (r.status === "expected" || r.status === "invoiced"));
    const budget = budgets.filter((b) => b.division === d && b.kind === "expense").reduce((a, b) => a + b.amount, 0);
    const incomeTarget = budgets.filter((b) => b.division === d && b.kind === "income").reduce((a, b) => a + b.amount, 0);
    return {
      division: d,
      income,
      expense,
      transfersIn: tIn,
      transfersOut: tOut,
      net: income - expense + tIn - tOut,
      expected: open.reduce((a, r) => a + r.amount, 0),
      overdue: open.filter((r) => r.dueDate && r.dueDate < today).reduce((a, r) => a + r.amount, 0),
      budget,
      incomeTarget,
    };
  });

  const balances = accounts.map((a) => {
    const inc = txs.filter((t) => t.accountId === a.id && t.type === "income").reduce((x, t) => x + t.amount, 0);
    const exp = txs.filter((t) => t.accountId === a.id && t.type === "expense").reduce((x, t) => x + t.amount, 0);
    const tin = transfers.filter((t) => t.toAccountId === a.id).reduce((x, t) => x + t.amount, 0);
    const tout = transfers.filter((t) => t.fromAccountId === a.id).reduce((x, t) => x + t.amount, 0);
    return { id: a.id, name: a.name, kind: a.kind, archived: a.archived, openingBalance: a.openingBalance, balance: a.openingBalance + inc - exp + tin - tout };
  });
  const unassigned = txs.filter((t) => !t.accountId).reduce((x, t) => x + (t.type === "income" ? t.amount : -t.amount), 0);

  // Money already committed to go out
  const owedPay = pay.reduce((a, p) => a + (p.amount ?? 0), 0);
  const owedReimb = txs.filter((t) => t.reimbursement === "pending").reduce((a, t) => a + t.amount, 0);
  const approvedReq = requests.filter((r) => r.status === "approved" || r.status === "head_approved").reduce((a, r) => a + r.total, 0);

  // Forecast: this month + next 3
  const months = Array.from({ length: 4 }, (_, i) => startOfMonth(addMonths(new Date(), i)));
  const forecast = months.map((m, i) => {
    const key = format(m, "yyyy-MM");
    const inMonth = receivables.filter((r) => (r.status === "expected" || r.status === "invoiced") && r.dueDate && (i === 0 ? r.dueDate.slice(0, 7) <= key : r.dueDate.startsWith(key)));
    return {
      month: format(m, "MMM yyyy"),
      expectedIn: inMonth.reduce((a, r) => a + r.amount, 0),
      byDivision: Object.fromEntries(MONEY_DIVISIONS.map((d) => [d, inMonth.filter((r) => r.division === d).reduce((a, r) => a + r.amount, 0)])),
      committedOut: i === 0 ? owedPay + owedReimb + approvedReq : 0,
    };
  });
  const undated = receivables.filter((r) => (r.status === "expected" || r.status === "invoiced") && !r.dueDate).reduce((a, r) => a + r.amount, 0);

  // Monthly history per division for charts (last 6 months)
  const history = Array.from({ length: 6 }, (_, i) => startOfMonth(subMonths(new Date(), 5 - i))).map((m) => {
    const k = format(m, "yyyy-MM");
    const inM = txs.filter((t) => t.date.startsWith(k));
    return {
      label: format(m, "MMM"),
      byDivision: Object.fromEntries(
        MONEY_DIVISIONS.map((d) => [d, [inM.filter((t) => t.division === d && t.type === "income").reduce((a, t) => a + t.amount, 0), inM.filter((t) => t.division === d && t.type === "expense").reduce((a, t) => a + t.amount, 0)]]),
      ) as Record<MoneyDivision, [number, number]>,
    };
  });

  return {
    byDivision,
    balances,
    unassigned,
    committed: { owedPay, owedReimb, approvedReq },
    forecast,
    undated,
    history,
    budgets: budgets.map((b) => ({ ...b })),
    seasonTx: season_.map((t) => ({ type: t.type, amount: t.amount, category: t.category, division: t.division, subteamId: t.subteamId })),
    requests: requests.filter((r) => ["pending", "head_approved", "approved"].includes(r.status)).map((r) => ({ id: r.id, number: r.number, title: r.title, status: r.status, total: r.total, subteamId: r.subteamId, requestedBy: r.requestedBy })),
    recent: txs.slice(0, 10).map((t) => ({ id: t.id, description: t.description, amount: t.amount, type: t.type, date: t.date, division: t.division, subteamId: t.subteamId, paidBy: t.paidBy })),
  };
}

export type MoneyPicture = Awaited<ReturnType<typeof getMoneyPicture>>;
