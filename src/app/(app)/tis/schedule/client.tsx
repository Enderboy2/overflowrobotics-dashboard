"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { addDays, endOfWeek, format, parseISO, startOfWeek } from "date-fns";
import { CalendarPlus, GraduationCap } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Button, Chip, Dot, Empty, Select } from "@/components/ui";
import { ScheduleDialog, SessionDialog, SessionLine, needsReport, useTis } from "@/components/tis";
import { cn, hours, todayISO } from "@/lib/utils";

export function ScheduleClient() {
  const t = useTis();
  const { me, person } = useApp();
  const sp = useSearchParams();
  const [open, setOpen] = React.useState<string | null>(sp.get("s"));
  const [scheduling, setScheduling] = React.useState(false);
  const [school, setSchool] = React.useState("all");
  const [who, setWho] = React.useState(sp.get("mine") ? me.id : "all");
  const [range, setRange] = React.useState<"upcoming" | "past" | "all">("upcoming");
  const [status, setStatus] = React.useState("all");
  const today = todayISO();
  const people = [...new Set(t.sessions.flatMap((s) => s.staff.map((x) => x.userId)))].map((id) => person(id)).filter(Boolean) as { id: string; name: string }[];
  const list = t.sessions
    .filter(
      (s) =>
        (school === "all" || s.schoolId === school) &&
        (who === "all" || s.staff.some((x) => x.userId === who)) &&
        (status === "all" || (status === "needs_report" ? needsReport(s) : s.status === status)) &&
        (range === "all" || (range === "upcoming" ? s.date >= today : s.date < today)),
    )
    .sort((a, b) => (range === "past" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || (a.startTime ?? "").localeCompare(b.startTime ?? ""));
  const weeks = new Map<string, typeof list>();
  for (const s of list) {
    const k = format(startOfWeek(parseISO(s.date), { weekStartsOn: 6 }), "yyyy-MM-dd");
    weeks.set(k, [...(weeks.get(k) ?? []), s]);
  }
  const sel = t.sessions.find((s) => s.id === open);
  const canSchedule = t.schools.some((s) => t.leadsSchool(s.id));
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-4 md:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-md border border-line bg-surface p-0.5">
          {(["upcoming", "past", "all"] as const).map((r) => (
            <button key={r} onClick={() => setRange(r)} className={cn("h-6 rounded px-2.5 text-[12.5px] capitalize", range === r ? "bg-surface-3 font-medium" : "text-muted hover:text-fg")}>
              {r}
            </button>
          ))}
        </div>
        <Chip active={who === me.id} onClick={() => setWho(who === me.id ? "all" : me.id)}>
          Only mine
        </Chip>
        <Select value={school} onChange={(e) => setSchool(e.target.value)} className="h-7 w-auto text-xs">
          <option value="all">All schools</option>
          {t.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select value={who} onChange={(e) => setWho(e.target.value)} className="h-7 w-auto text-xs">
          <option value="all">Everyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="h-7 w-auto text-xs">
          <option value="all">Any status</option>
          <option value="scheduled">Scheduled</option>
          <option value="needs_report">Needs report</option>
          <option value="delivered">Delivered</option>
          <option value="postponed">Postponed</option>
          <option value="cancelled">Cancelled</option>
        </Select>
        {canSchedule && (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => setScheduling(true)}>
            <CalendarPlus />
            Schedule sessions
          </Button>
        )}
      </div>
      {!list.length ? (
        <Empty icon={<GraduationCap />} title="No sessions here">
          {canSchedule ? "Schedule a single session or a weekly series that follows a class's curriculum." : "Sessions you're assigned to show up here."}
        </Empty>
      ) : (
        <div className="space-y-5">
          {[...weeks].map(([wk, items]) => (
            <section key={wk}>
              <div className="mb-1.5 flex items-baseline gap-2 text-xs">
                <span className="font-medium">
                  {format(parseISO(wk), "MMM d")} – {format(endOfWeek(parseISO(wk), { weekStartsOn: 6 }), "MMM d")}
                </span>
                <span className="text-subtle">
                  {items.length} session{items.length === 1 ? "" : "s"} · {hours(items.reduce((a, s) => a + s.durationMin, 0))}
                </span>
                {wk === format(startOfWeek(new Date(), { weekStartsOn: 6 }), "yyyy-MM-dd") && <span className="text-accent">This week</span>}
                {wk === format(startOfWeek(addDays(new Date(), 7), { weekStartsOn: 6 }), "yyyy-MM-dd") && <span className="text-muted">Next week</span>}
              </div>
              <div className="overflow-hidden rounded-lg border border-line bg-surface">
                {items.map((s) => (
                  <SessionLine key={s.id} ses={s} onOpen={() => setOpen(s.id)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted">
        {t.schools
          .filter((s) => s.status === "active")
          .map((s) => (
            <span key={s.id} className="flex items-center gap-1.5">
              <Dot color={s.color} />
              {s.name}
            </span>
          ))}
      </div>
      {sel && <SessionDialog ses={sel} onClose={() => setOpen(null)} />}
      {scheduling && <ScheduleDialog onClose={() => setScheduling(false)} />}
    </div>
  );
}
