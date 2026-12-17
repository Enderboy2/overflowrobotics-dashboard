"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, School } from "lucide-react";
import { useApp } from "@/components/app-context";
import { AvatarStack, Badge, Button, Chip, Empty } from "@/components/ui";
import { SchoolDialog, useTis } from "@/components/tis";
import { BILLING_TYPES } from "@/lib/meta";
import { isFinance } from "@/lib/perm";
import { money } from "@/lib/utils";

const tone = { prospect: "gray", active: "green", paused: "amber", ended: "gray" } as const;

export function SchoolsClient() {
  const t = useTis();
  const { me, person, settings } = useApp();
  const [adding, setAdding] = React.useState(false);
  const [status, setStatus] = React.useState<string>("current");
  const fin = isFinance(me) || t.isManager;
  const list = t.schools.filter((s) => (status === "current" ? s.status === "active" || s.status === "paused" : s.status === "ended"));
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-4 md:px-6">
      <div className="mb-3 flex items-center gap-1.5">
        <Chip active={status === "current"} onClick={() => setStatus("current")}>
          Current
        </Chip>
        <Chip active={status === "ended"} onClick={() => setStatus("ended")}>
          Ended
        </Chip>
        <Link href="/tis/partners" className="ml-2 text-xs text-muted hover:text-fg">
          Schools we&apos;re talking to are in Partnerships →
        </Link>
        {t.isManager && (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus />
            Add school
          </Button>
        )}
      </div>
      {!list.length ? (
        <Empty icon={<School />} title="No schools yet" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => {
            const ses = t.sessions.filter((x) => x.schoolId === s.id && x.status !== "cancelled");
            const staff = t.staff.filter((x) => x.schoolId === s.id);
            const lead = staff.find((x) => x.role === "lead");
            const billed = t.receivables.filter((r) => r.schoolId === s.id && r.status !== "cancelled").reduce((a, r) => a + r.amount, 0);
            const cost = ses.flatMap((x) => x.staff).reduce((a, x) => a + (x.amount ?? 0), 0);
            return (
              <Link key={s.id} href={`/tis/schools/${s.id}`} className="rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                <div className="flex items-start gap-2">
                  <span className="mt-1 size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold">{s.name}</div>
                    <div className="text-xs text-muted">{[s.area, BILLING_TYPES.find((b) => b.id === s.billingType)?.label].filter(Boolean).join(" · ")}</div>
                  </div>
                  <Badge tone={tone[s.status]}>{s.status[0].toUpperCase() + s.status.slice(1)}</Badge>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="tabular text-[15px] font-semibold">{t.classes.filter((c) => c.schoolId === s.id && c.active).length}</div>
                    <div className="text-[11px] text-muted">classes</div>
                  </div>
                  <div>
                    <div className="tabular text-[15px] font-semibold">{ses.filter((x) => x.status === "delivered").length}</div>
                    <div className="text-[11px] text-muted">delivered</div>
                  </div>
                  <div>
                    <div className="tabular text-[15px] font-semibold">{ses.filter((x) => x.status === "scheduled").length}</div>
                    <div className="text-[11px] text-muted">upcoming</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
                  <span className="flex items-center gap-2">
                    <AvatarStack people={staff.map((x) => person(x.userId)).filter(Boolean) as { id: string; name: string }[]} size={18} />
                    {lead ? `Lead: ${person(lead.userId)?.name.split(" ")[0]}` : "No lead yet"}
                  </span>
                  {fin && <span className="tabular">Margin {money(billed - cost, settings.currency, { compact: true })}</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {adding && <SchoolDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
