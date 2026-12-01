"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Card, Dot, Stat } from "@/components/ui";
import { BudgetMeter, GroupedBars, HBars } from "@/components/charts";
import { DIVISIONS, REQUEST_STATUSES, divisionColor } from "@/lib/meta";
import { cn, money, shortDate } from "@/lib/utils";
import type { MoneyPicture } from "@/lib/money";

export function Overview({ pic, fin, season }: { pic: MoneyPicture; fin: boolean; season: string }) {
  const { settings, dir, team } = useApp();
  const visible = pic.byDivision.map((d) => d.division);
  const [div, setDiv] = React.useState<string>(visible.length === 1 ? visible[0] : "all");
  const fmt = (n: number) => money(n, settings.currency, { compact: true });
  const sel = div === "all" ? pic.byDivision : pic.byDivision.filter((d) => d.division === div);
  const sum = (k: keyof (typeof sel)[number]) => sel.reduce((a, d) => a + (d[k] as number), 0);
  const label = (d: string) => DIVISIONS.find((x) => x.id === d)?.label ?? d;
  const cash = pic.balances.filter((b) => !b.archived).reduce((a, b) => a + b.balance, 0) + pic.unassigned;
  const committed = pic.committed.owedPay + pic.committed.owedReimb + pic.committed.approvedReq;
  const chart = pic.history.map((h) => ({ label: h.label, values: [sel.reduce((a, d) => a + h.byDivision[d.division as keyof typeof h.byDivision][0], 0), sel.reduce((a, d) => a + h.byDivision[d.division as keyof typeof h.byDivision][1], 0)] }));
  const tx = pic.seasonTx.filter((t) => div === "all" || t.division === div);
  const byCat = new Map<string, number>();
  for (const t of tx.filter((t) => t.type === "expense")) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
  const budgetRows =
    div === "all"
      ? sel.map((d) => ({ id: d.division, name: label(d.division), color: divisionColor(d.division), budget: d.budget, spent: d.expense }))
      : [
          ...dir.teams
            .filter((t) => t.division === div)
            .map((t) => ({ id: t.id, name: t.name, color: t.color, budget: pic.budgets.filter((b) => b.subteamId === t.id && b.kind === "expense").reduce((a, b) => a + b.amount, 0), spent: tx.filter((x) => x.type === "expense" && x.subteamId === t.id).reduce((a, x) => a + x.amount, 0) })),
          { id: "rest", name: `${label(div)} (shared)`, color: divisionColor(div), budget: pic.budgets.filter((b) => b.division === div && !b.subteamId && b.kind === "expense").reduce((a, b) => a + b.amount, 0), spent: tx.filter((x) => x.type === "expense" && !x.subteamId).reduce((a, x) => a + x.amount, 0) },
        ].filter((r) => r.budget || r.spent);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 md:px-6">
      {visible.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {["all", ...visible].map((d) => (
            <button
              key={d}
              onClick={() => setDiv(d)}
              className={cn("flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px]", div === d ? "border-line-strong bg-surface-2 font-medium" : "border-line bg-surface text-muted hover:text-fg")}
            >
              {d !== "all" && <Dot color={divisionColor(d)} />}
              {d === "all" ? "All of Overflow" : label(d)}
            </button>
          ))}
        </div>
      )}

      <div className={cn("grid grid-cols-2 gap-3", fin && div === "all" ? "md:grid-cols-3 xl:grid-cols-6" : "lg:grid-cols-4")}>
        {fin && div === "all" && <Stat label="Cash on hand" value={fmt(cash)} sub={`${pic.balances.filter((b) => !b.archived).length} accounts`} tone={cash < 0 ? "bad" : undefined} />}
        <Stat label={`Income · ${season}`} value={fmt(sum("income"))} sub={sum("incomeTarget") ? `${Math.round((sum("income") / sum("incomeTarget")) * 100)}% of target` : undefined} />
        <Stat label={`Spent · ${season}`} value={fmt(sum("expense"))} sub={sum("budget") ? `${Math.round((sum("expense") / sum("budget")) * 100)}% of budget` : undefined} />
        <Stat label="Net" value={fmt(sum("net"))} tone={sum("net") < 0 ? "bad" : "ok"} sub={sum("transfersIn") || sum("transfersOut") ? `incl. ${fmt(sum("transfersIn") - sum("transfersOut"))} transfers` : "Income − expenses"} />
        <Stat label="Expected in" value={fmt(sum("expected"))} sub={sum("overdue") ? `${fmt(sum("overdue"))} overdue` : "Not yet received"} tone={sum("overdue") ? "warn" : undefined} />
        {fin && div === "all" && <Stat label="Committed out" value={fmt(committed)} sub="Pay, reimbursements, approved buys" tone={committed ? "warn" : undefined} />}
      </div>

      {div === "all" && sel.length > 1 && (
        <Card title="By division">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-4 py-2 font-normal" />
                  <th className="px-2 py-2 text-right font-normal">Income</th>
                  <th className="px-2 py-2 text-right font-normal">Expenses</th>
                  <th className="px-2 py-2 text-right font-normal">Transfers</th>
                  <th className="px-2 py-2 text-right font-normal">Net</th>
                  <th className="px-2 py-2 text-right font-normal">Budget used</th>
                  <th className="px-4 py-2 text-right font-normal">Expected in</th>
                </tr>
              </thead>
              <tbody>
                {sel.map((d) => (
                  <tr key={d.division} onClick={() => setDiv(d.division)} className="cursor-default border-b border-line/70 last:border-0 hover:bg-surface-2/60">
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2 font-medium">
                        <Dot color={divisionColor(d.division)} />
                        {label(d.division)}
                      </span>
                    </td>
                    <td className="tabular px-2 py-2.5 text-right">{fmt(d.income)}</td>
                    <td className="tabular px-2 py-2.5 text-right">{fmt(d.expense)}</td>
                    <td className="tabular px-2 py-2.5 text-right text-muted">{d.transfersIn - d.transfersOut ? money(d.transfersIn - d.transfersOut, "", { compact: true, sign: true }) : "—"}</td>
                    <td className={cn("tabular px-2 py-2.5 text-right font-medium", d.net < 0 ? "text-bad" : "text-ok")}>{fmt(d.net)}</td>
                    <td className="tabular px-2 py-2.5 text-right text-muted">{d.budget ? `${Math.round((d.expense / d.budget) * 100)}%` : "—"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{d.expected ? fmt(d.expected) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card title="Cash flow, last 6 months">
          <div className="p-4">
            <GroupedBars data={chart} series={[{ name: "Income", color: "var(--chart-1)" }, { name: "Expenses", color: "var(--chart-2)" }]} format={fmt} />
          </div>
        </Card>
        <Card title="Next months" action={<Link href="/finance/expected" className="text-xs text-muted hover:text-fg">Expected income</Link>}>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="px-4 py-2 font-normal">Month</th>
                <th className="px-2 py-2 text-right font-normal">Coming in</th>
                {fin && div === "all" && <th className="px-4 py-2 text-right font-normal">Going out</th>}
              </tr>
            </thead>
            <tbody>
              {pic.forecast.map((f, i) => (
                <tr key={f.month} className="border-b border-line/70 last:border-0">
                  <td className="px-4 py-2.5">
                    {f.month}
                    {i === 0 && <span className="ml-1 text-xs text-subtle">incl. overdue</span>}
                  </td>
                  <td className="tabular px-2 py-2.5 text-right text-ok">{fmt(div === "all" ? f.expectedIn : (f.byDivision[div] ?? 0))}</td>
                  {fin && div === "all" && <td className="tabular px-4 py-2.5 text-right">{f.committedOut ? fmt(f.committedOut) : "—"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {fin && div === "all" && (
            <div className="space-y-1 border-t border-line px-4 py-3 text-xs text-muted">
              <div className="flex justify-between">
                <span>Instructor pay owed</span>
                <span className="tabular">{fmt(pic.committed.owedPay)}</span>
              </div>
              <div className="flex justify-between">
                <span>Reimbursements owed</span>
                <span className="tabular">{fmt(pic.committed.owedReimb)}</span>
              </div>
              <div className="flex justify-between">
                <span>Approved purchases not yet bought</span>
                <span className="tabular">{fmt(pic.committed.approvedReq)}</span>
              </div>
              {pic.undated > 0 && (
                <div className="flex justify-between">
                  <span>Expected income with no date</span>
                  <span className="tabular">{fmt(pic.undated)}</span>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Budget vs. spent" action={fin && <Link href="/finance/budgets" className="text-xs text-muted hover:text-fg">Edit</Link>}>
          <div className="space-y-4 p-4">
            {budgetRows.map((b) => (
              <div key={b.id}>
                <div className="mb-1.5 flex items-center gap-2 text-[13px] font-medium">
                  <Dot color={b.color} />
                  {b.name}
                </div>
                <BudgetMeter spent={b.spent} budget={b.budget} format={fmt} />
              </div>
            ))}
            {!budgetRows.length && <p className="text-[13px] text-subtle">No budgets set for this season.</p>}
          </div>
        </Card>
        <Card title="Spending by category">
          <div className="p-4">{byCat.size ? <HBars rows={[...byCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v }))} format={fmt} color="var(--chart-2)" /> : <p className="text-[13px] text-subtle">No expenses this season.</p>}</div>
        </Card>
        <Card title="Awaiting action" action={<Link href="/finance/requests" className="flex items-center gap-1 text-xs text-muted hover:text-fg">Requests <ArrowUpRight className="size-3" /></Link>}>
          <div className="divide-y divide-line">
            {pic.requests
              .filter((r) => div === "all" || team(r.subteamId)?.division === div)
              .slice(0, 6)
              .map((r) => {
                const st = REQUEST_STATUSES.find((x) => x.id === r.status)!;
                return (
                  <Link key={r.id} href={`/finance/requests?r=${r.number}`} className="flex items-center gap-2 px-4 py-2.5 text-[13px] hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <span className="tabular w-16 text-right text-xs text-muted">{fmt(r.total)}</span>
                  </Link>
                );
              })}
            {!pic.requests.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">Nothing waiting.</p>}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card title="Recent transactions" action={<Link href={`/finance/transactions${div !== "all" ? `?division=${div}` : ""}`} className="flex items-center gap-1 text-xs text-muted hover:text-fg">All <ArrowUpRight className="size-3" /></Link>}>
          <div className="divide-y divide-line">
            {pic.recent
              .filter((t) => div === "all" || t.division === div)
              .map((t) => (
                <div key={t.id} className="flex items-center gap-2 px-4 py-2.5 text-[13px]">
                  <Dot color={team(t.subteamId)?.color ?? divisionColor(t.division)} />
                  <span className="min-w-0 flex-1 truncate">{t.description}</span>
                  <span className="text-xs text-subtle">{shortDate(t.date)}</span>
                  <span className={cn("tabular w-24 text-right text-xs", t.type === "income" && "text-ok")}>{money(t.type === "income" ? t.amount : -t.amount, settings.currency, { compact: true, sign: true })}</span>
                </div>
              ))}
          </div>
        </Card>
        {fin && pic.balances.length > 0 && (
          <Card title="Accounts" action={<Link href="/finance/accounts" className="text-xs text-muted hover:text-fg">Manage</Link>}>
            <div className="divide-y divide-line">
              {pic.balances
                .filter((b) => !b.archived)
                .map((b) => (
                  <div key={b.id} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                    <span>{b.name}</span>
                    <span className={cn("tabular font-medium", b.balance < 0 && "text-bad")}>{money(b.balance, settings.currency)}</span>
                  </div>
                ))}
              {pic.unassigned !== 0 && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px] text-muted">
                  <span>No account set</span>
                  <span className="tabular">{money(pic.unassigned, settings.currency)}</span>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
