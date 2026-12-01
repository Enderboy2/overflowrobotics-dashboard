"use client";

import * as React from "react";
import Link from "next/link";
import { addDays, format } from "date-fns";
import { CalendarPlus } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Button, Card, Stat } from "@/components/ui";
import { ScheduleDialog, SessionDialog, SessionLine, needsReport, useTis } from "@/components/tis";
import { isFinance } from "@/lib/perm";
import { hours, money, todayISO } from "@/lib/utils";

export function TisOverview() {
  const t = useTis();
  const { me, settings } = useApp();
  const [open, setOpen] = React.useState<string | null>(null);
  const [scheduling, setScheduling] = React.useState(false);
  const today = todayISO();
  const in14 = format(addDays(new Date(), 14), "yyyy-MM-dd");
  const monthStart = today.slice(0, 8) + "01";
  const live = t.sessions.filter((s) => s.status !== "cancelled");
  const mine = (s: (typeof live)[number]) => s.staff.some((x) => x.userId === me.id);
  const upcoming = live.filter((s) => s.status === "scheduled" && s.date >= today && s.date <= in14 && (t.isManager || isFinance(me) || mine(s)));
  const late = live.filter((s) => needsReport(s) && (t.leadsSchool(s.schoolId) || s.staff.some((x) => x.userId === me.id && x.role === "lead")));
  const deliveredMonth = live.filter((s) => s.status === "delivered" && s.date >= monthStart);
  const fin = isFinance(me) || t.isManager;
  const unpaid = t.sessions.flatMap((s) => s.staff).filter((x) => x.payStatus === "unpaid" && (fin || x.userId === me.id));
  const owedBySchools = t.receivables.filter((r) => r.status === "expected" || r.status === "invoiced");
  const myMonthMinutes = deliveredMonth.flatMap((s) => s.staff).filter((x) => x.userId === me.id).reduce((a, x) => a + (x.minutes ?? 0), 0);
  const sel = t.sessions.find((s) => s.id === open);
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 md:px-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Next 14 days" value={upcoming.length} sub="scheduled sessions" />
        <Stat label="Delivered this month" value={deliveredMonth.length} sub={`${hours(deliveredMonth.reduce((a, s) => a + s.durationMin, 0))} of teaching`} />
        <Stat label={fin ? "Instructor pay owed" : "My unpaid earnings"} value={money(unpaid.reduce((a, x) => a + (x.amount ?? 0), 0), settings.currency, { compact: true })} tone={unpaid.length ? "warn" : undefined} sub={`${unpaid.length} session line${unpaid.length === 1 ? "" : "s"}`} />
        {fin ? (
          <Stat label="Schools owe us" value={money(owedBySchools.reduce((a, r) => a + r.amount, 0), settings.currency, { compact: true })} sub={`${owedBySchools.length} charges outstanding`} />
        ) : (
          <Stat label="I taught this month" value={hours(myMonthMinutes)} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {late.length > 0 && (
            <Card title={<span className="text-bad">Waiting for a report · {late.length}</span>}>
              {late.slice(0, 8).map((s) => (
                <SessionLine key={s.id} ses={s} onOpen={() => setOpen(s.id)} />
              ))}
            </Card>
          )}
          <Card
            title="Coming up"
            action={
              t.schools.some((s) => t.leadsSchool(s.id)) && (
                <Button size="sm" onClick={() => setScheduling(true)}>
                  <CalendarPlus />
                  Schedule
                </Button>
              )
            }
          >
            {upcoming.length ? upcoming.map((s) => <SessionLine key={s.id} ses={s} onOpen={() => setOpen(s.id)} />) : <p className="px-4 py-8 text-center text-[13px] text-subtle">Nothing scheduled in the next two weeks.</p>}
          </Card>
        </div>
        <Card title="Schools" action={<Link href="/tis/schools" className="text-xs text-muted hover:text-fg">All</Link>}>
          <div className="divide-y divide-line">
            {t.schools
              .filter((s) => s.status === "active")
              .map((s) => {
                const ses = live.filter((x) => x.schoolId === s.id);
                const next = ses.find((x) => x.status === "scheduled" && x.date >= today);
                return (
                  <Link key={s.id} href={`/tis/schools/${s.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                    <span className="h-7 w-[3px] rounded-full" style={{ background: s.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{s.name}</span>
                      <span className="block text-xs text-muted">
                        {ses.filter((x) => x.status === "delivered").length} delivered · next {next ? format(new Date(next.date), "MMM d") : "—"}
                      </span>
                    </span>
                  </Link>
                );
              })}
          </div>
        </Card>
      </div>
      {sel && <SessionDialog ses={sel} onClose={() => setOpen(null)} />}
      {scheduling && <ScheduleDialog onClose={() => setScheduling(false)} />}
    </div>
  );
}
