"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarClock, Plus } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Dot, Empty, Select } from "@/components/ui";
import { ReceivableDialog, ReceiveDialog, type Receivable } from "@/components/finance-forms";
import { DIVISIONS, RECEIVABLE_STATUSES, divisionColor } from "@/lib/meta";
import { isFinance } from "@/lib/perm";
import { cn, daysUntil, money, shortDate } from "@/lib/utils";

export function ExpectedClient({ rows, refs, accounts }: { rows: Receivable[]; refs: { schools: { id: string; name: string }[]; phases: { id: string; name: string }[]; sponsors: { id: string; name: string }[] }; accounts: { id: string; name: string }[] }) {
  const { me, project, settings } = useApp();
  const sp = useSearchParams();
  const [div, setDiv] = React.useState("all");
  const [status, setStatus] = React.useState<"open" | "received" | "all">("open");
  const [school, setSchool] = React.useState(sp.get("school") ?? "all");
  const [edit, setEdit] = React.useState<Receivable | "new" | null>(null);
  const [receive, setReceive] = React.useState<Receivable | null>(null);
  const fin = isFinance(me);
  const canAdd = fin || me.memberships.some((m) => (m.role === "head" || m.role === "cohead") && (m.division === "tis" || m.division === "industry"));
  const list = rows.filter(
    (r) =>
      (div === "all" || r.division === div) &&
      (school === "all" || r.schoolId === school) &&
      (status === "all" || (status === "open" ? r.status === "expected" || r.status === "invoiced" : r.status === "received")),
  );
  const total = list.reduce((a, r) => a + r.amount, 0);
  const overdue = list.filter((r) => (r.status === "expected" || r.status === "invoiced") && r.dueDate && daysUntil(r.dueDate) < 0);
  const linked = (r: Receivable) => refs.schools.find((x) => x.id === r.schoolId)?.name ?? project(r.projectId)?.name ?? refs.sponsors.find((x) => x.id === r.sponsorId)?.name;
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-4 md:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-md border border-line bg-surface p-0.5">
          {(["open", "received", "all"] as const).map((x) => (
            <button key={x} onClick={() => setStatus(x)} className={cn("h-6 rounded px-2.5 text-[12.5px] capitalize", status === x ? "bg-surface-3 font-medium" : "text-muted hover:text-fg")}>
              {x === "open" ? "Not received" : x}
            </button>
          ))}
        </div>
        <Select value={div} onChange={(e) => setDiv(e.target.value)} className="h-7 w-auto text-xs">
          <option value="all">All divisions</option>
          {DIVISIONS.filter((d) => rows.some((r) => r.division === d.id)).map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </Select>
        {refs.schools.length > 0 && (
          <Select value={school} onChange={(e) => setSchool(e.target.value)} className="h-7 w-auto text-xs">
            <option value="all">All schools</option>
            {refs.schools.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        )}
        <span className="ml-2 text-[13px] text-muted">
          {list.length} · <span className="tabular font-medium text-fg">{money(total, settings.currency)}</span>
          {overdue.length > 0 && <span className="text-bad"> · {overdue.length} overdue</span>}
        </span>
        {canAdd && (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => setEdit("new")}>
            <Plus />
            Add expected payment
          </Button>
        )}
      </div>
      {!list.length ? (
        <Empty icon={<CalendarClock />} title="Nothing here">
          Delivered TIS sessions and industry payment milestones show up here automatically. Add anything else you&apos;re waiting on, like term fees or sponsor installments.
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          {list.map((r) => {
            const st = RECEIVABLE_STATUSES.find((x) => x.id === r.status)!;
            const late = (r.status === "expected" || r.status === "invoiced") && r.dueDate && daysUntil(r.dueDate) < 0;
            return (
              <div key={r.id} className="flex items-center gap-3 border-b border-line/70 px-4 py-2.5 text-[13px] last:border-0 hover:bg-surface-2/60">
                <Dot color={divisionColor(r.division)} />
                <button onClick={() => setEdit(r)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate">{r.title}</span>
                  <span className="block truncate text-xs text-muted">
                    {DIVISIONS.find((d) => d.id === r.division)?.label}
                    {linked(r) ? ` · ${linked(r)}` : ""}
                  </span>
                </button>
                {r.projectId && (
                  <Link href={`/industry/${r.projectId}?tab=money`} className="hidden text-xs text-muted hover:text-fg sm:inline">
                    Project
                  </Link>
                )}
                <span className={cn("w-24 text-right text-xs", late ? "text-bad" : "text-muted")}>{r.status === "received" && r.receivedAt ? `Paid ${shortDate(r.receivedAt)}` : r.dueDate ? `Due ${shortDate(r.dueDate)}` : "No date"}</span>
                <Badge tone={late ? "red" : st.tone}>{late ? "Overdue" : st.label}</Badge>
                <span className="tabular w-24 text-right font-medium">{money(r.amount, settings.currency)}</span>
                {fin && (r.status === "expected" || r.status === "invoiced") ? (
                  <Button size="sm" onClick={() => setReceive(r)}>
                    Received
                  </Button>
                ) : (
                  <span className="w-[74px]" />
                )}
              </div>
            );
          })}
        </div>
      )}
      {edit && <ReceivableDialog item={edit === "new" ? undefined : edit} defaults={school !== "all" ? { division: "tis", schoolId: school } : undefined} refs={refs} onClose={() => setEdit(null)} />}
      {receive && <ReceiveDialog item={receive} accounts={accounts} onClose={() => setReceive(null)} />}
    </div>
  );
}
