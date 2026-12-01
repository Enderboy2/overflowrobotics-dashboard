"use client";

import * as React from "react";
import { useApp, type Settings } from "@/components/app-context";
import { Button, Card, Dot, useAction } from "@/components/ui";
import { BudgetMeter } from "@/components/charts";
import { saveBudgets } from "@/lib/actions/finance";
import { DIVISIONS, divisionColor } from "@/lib/meta";
import { money } from "@/lib/utils";
import type { MoneyDivision } from "@/db/schema";

type B = { subteamId: string | null; division: MoneyDivision; kind: "expense" | "income"; amount: number; notes: string | null };
type Row = { key: string; label: string; color: string; subteamId: string | null; division: MoneyDivision; kind: "expense" | "income"; actualKey: string };

export function BudgetsClient({ budgets, actual, settings }: { budgets: B[]; actual: Record<string, number>; settings: Settings }) {
  const { dir } = useApp();
  const { run, pending } = useAction();
  const groups = DIVISIONS.map((d) => {
    const division = d.id as MoneyDivision;
    const units = dir.teams.filter((t) => t.division === division);
    const rows: Row[] = [
      ...(division !== "general" && division !== "shared" ? [{ key: `${division}:income`, label: "Income target", color: "var(--chart-1)", subteamId: null, division, kind: "income" as const, actualKey: `${division}:*:income` }] : []),
      ...units.map((u) => ({ key: `${division}:${u.id}`, label: u.name, color: u.color, subteamId: u.id, division, kind: "expense" as const, actualKey: `${division}:${u.id}:expense` })),
      { key: `${division}:shared`, label: units.length ? `Shared ${d.short} costs` : "Spending budget", color: divisionColor(division), subteamId: null, division, kind: "expense" as const, actualKey: `${division}:-:expense` },
    ];
    return { ...d, rows };
  });
  const find = (r: Row) => budgets.find((b) => b.division === r.division && b.subteamId === r.subteamId && b.kind === r.kind)?.amount;
  const [vals, setVals] = React.useState<Record<string, string>>(() => Object.fromEntries(groups.flatMap((g) => g.rows).map((r) => [r.key, find(r)?.toString() ?? ""])));
  const fmt = (n: number) => money(n, settings.currency, { compact: true });
  const totalExpense = groups.flatMap((g) => g.rows).filter((r) => r.kind === "expense").reduce((a, r) => a + (Number(vals[r.key]) || 0), 0);
  const totalIncome = groups.flatMap((g) => g.rows).filter((r) => r.kind === "income").reduce((a, r) => a + (Number(vals[r.key]) || 0), 0);
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold">Season {settings.season}</h2>
          <p className="text-[13px] text-muted">
            Planned spending {money(totalExpense, settings.currency)} · income targets {money(totalIncome, settings.currency)}. Actuals count from {settings.seasonStart}.
          </p>
        </div>
        <Button
          variant="primary"
          disabled={pending}
          onClick={() =>
            run(() => saveBudgets(settings.season, groups.flatMap((g) => g.rows).map((r) => ({ subteamId: r.subteamId, division: r.division, kind: r.kind, amount: Number(vals[r.key]) || 0 }))), { success: "Budgets saved" })
          }
        >
          Save budgets
        </Button>
      </div>
      {groups.map((g) => (
        <Card
          key={g.id}
          title={
            <span className="flex items-center gap-2">
              <Dot color={g.color} />
              {g.label}
            </span>
          }
        >
          {g.rows.map((r) => (
            <div key={r.key} className="grid items-center gap-3 border-b border-line/70 px-4 py-3 last:border-0 sm:grid-cols-[200px_150px_1fr]">
              <span className="flex items-center gap-2 text-[13px]">
                <Dot color={r.color} />
                {r.label}
              </span>
              <input type="number" min={0} value={vals[r.key]} onChange={(e) => setVals((v) => ({ ...v, [r.key]: e.target.value }))} className="input tabular" placeholder="0" aria-label={`${g.label} ${r.label}`} />
              {r.kind === "income" ? (
                <div className="space-y-1">
                  <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.min(100, ((actual[r.actualKey] ?? 0) / (Number(vals[r.key]) || 1)) * 100)}%` }} />
                  </div>
                  <div className="tabular text-xs text-muted">
                    {fmt(actual[r.actualKey] ?? 0)} earned{Number(vals[r.key]) ? ` of ${fmt(Number(vals[r.key]))}` : ""}
                  </div>
                </div>
              ) : (
                <BudgetMeter spent={actual[r.actualKey] ?? 0} budget={Number(vals[r.key]) || 0} format={fmt} />
              )}
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}
