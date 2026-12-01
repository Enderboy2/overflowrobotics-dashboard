"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarPlus, Mail, Pencil, Phone, Plus, Users } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Card, Empty, IconButton, Progress, Stat, useAction } from "@/components/ui";
import { ClassDialog, ScheduleDialog, SchoolDialog, SchoolStaffDialog, SessionDialog, SessionLine, useTis } from "@/components/tis";
import { deleteSchool } from "@/lib/actions/tis";
import { BILLING_TYPES, RECEIVABLE_STATUSES } from "@/lib/meta";
import { isFinance } from "@/lib/perm";
import { money, shortDate, todayISO } from "@/lib/utils";

export function SchoolClient({ id }: { id: string }) {
  const t = useTis();
  const { me, person, settings } = useApp();
  const { run } = useAction();
  const s = t.school(id);
  const [dialog, setDialog] = React.useState<null | "edit" | "staff" | "schedule" | { cls?: string }>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  if (!s) return <Empty title="School not found" />;
  const canLead = t.leadsSchool(id);
  const fin = isFinance(me) || t.isManager;
  const today = todayISO();
  const ses = t.sessions.filter((x) => x.schoolId === id);
  const upcoming = ses.filter((x) => x.status === "scheduled" && x.date >= today);
  const past = ses.filter((x) => x.date < today || x.status === "delivered").sort((a, b) => b.date.localeCompare(a.date));
  const staff = t.staff.filter((x) => x.schoolId === id).sort((a, b) => (a.role === "lead" ? -1 : 1) - (b.role === "lead" ? -1 : 1));
  const classes = t.classes.filter((c) => c.schoolId === id);
  const charges = t.receivables.filter((r) => r.schoolId === id);
  const billed = charges.filter((r) => r.status !== "cancelled").reduce((a, r) => a + r.amount, 0);
  const received = charges.filter((r) => r.status === "received").reduce((a, r) => a + r.amount, 0);
  const cost = ses.flatMap((x) => x.staff).reduce((a, x) => a + (x.amount ?? 0), 0);
  const bt = BILLING_TYPES.find((b) => b.id === s.billingType)!;
  const sel = t.sessions.find((x) => x.id === open);
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-1.5 size-3 rounded-[3px]" style={{ background: s.color }} />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted">
            <Link href="/tis/schools" className="hover:text-fg">
              Schools
            </Link>{" "}
            /
          </div>
          <h1 className="text-lg font-semibold tracking-tight">{s.name}</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {s.area && <span>{s.area}</span>}
            {s.contactName && (
              <span>
                {s.contactName}
                {s.contactRole ? `, ${s.contactRole}` : ""}
              </span>
            )}
            {s.contactPhone && (
              <a href={`tel:${s.contactPhone}`} className="flex items-center gap-1 hover:text-fg">
                <Phone className="size-3.5" />
                {s.contactPhone}
              </a>
            )}
            {s.contactEmail && (
              <a href={`mailto:${s.contactEmail}`} className="flex items-center gap-1 hover:text-fg">
                <Mail className="size-3.5" />
                {s.contactEmail}
              </a>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {canLead && (
            <Button size="sm" onClick={() => setDialog("schedule")}>
              <CalendarPlus />
              Schedule
            </Button>
          )}
          {t.isManager && (
            <Button size="sm" onClick={() => setDialog("edit")}>
              <Pencil />
              Edit
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Delivered" value={ses.filter((x) => x.status === "delivered").length} sub={`${upcoming.length} upcoming`} />
        <Stat label="Students" value={classes.filter((c) => c.active).reduce((a, c) => a + c.studentCount, 0)} sub={`${classes.filter((c) => c.active).length} active classes`} />
        {fin ? (
          <>
            <Stat label="Billed / received" value={money(billed, settings.currency, { compact: true })} sub={`${money(received, settings.currency, { compact: true })} received`} />
            <Stat label="Margin" value={money(billed - cost, settings.currency, { compact: true })} sub={`Instructor cost ${money(cost, settings.currency, { compact: true })}`} tone={billed - cost < 0 ? "bad" : undefined} />
          </>
        ) : (
          <Stat label="Instructors" value={staff.length} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card title={`Upcoming · ${upcoming.length}`}>{upcoming.length ? upcoming.slice(0, 12).map((x) => <SessionLine key={x.id} ses={x} showSchool={false} onOpen={() => setOpen(x.id)} />) : <p className="px-4 py-6 text-center text-[13px] text-subtle">Nothing scheduled.</p>}</Card>
          <Card title="Classes" action={canLead && <Button size="sm" variant="ghost" onClick={() => setDialog({})}><Plus />Add class</Button>}>
            <div className="divide-y divide-line">
              {classes.map((c) => {
                const total = t.lessons.filter((l) => l.trackId === c.trackId).length;
                const done = new Set(ses.filter((x) => x.classId === c.id && x.status === "delivered" && x.lessonId).map((x) => x.lessonId)).size;
                return (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Users className="size-4 text-subtle" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium">
                        {c.name} {!c.active && <Badge>Inactive</Badge>}
                      </div>
                      <div className="text-xs text-muted">{[t.track(c.trackId)?.name, `${c.studentCount} students`, c.term].filter(Boolean).join(" · ")}</div>
                    </div>
                    {total > 0 && (
                      <div className="flex w-40 items-center gap-2">
                        <Progress value={done / total} color={s.color} />
                        <span className="tabular shrink-0 text-xs text-muted">
                          {done}/{total}
                        </span>
                      </div>
                    )}
                    {canLead && (
                      <IconButton label="Edit class" onClick={() => setDialog({ cls: c.id })}>
                        <Pencil />
                      </IconButton>
                    )}
                  </div>
                );
              })}
              {!classes.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">No classes yet.</p>}
            </div>
          </Card>
          <Card title={`History · ${past.length}`}>{past.length ? past.slice(0, 20).map((x) => <SessionLine key={x.id} ses={x} showSchool={false} onOpen={() => setOpen(x.id)} />) : <p className="px-4 py-6 text-center text-[13px] text-subtle">No sessions yet.</p>}</Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Instructors" action={t.isManager && <Button size="sm" variant="ghost" onClick={() => setDialog("staff")}>Manage</Button>}>
            <div className="divide-y divide-line">
              {staff.map((x) => {
                const p = person(x.userId);
                return (
                  <Link key={x.userId} href={`/people/${x.userId}`} className="flex items-center gap-2.5 px-4 py-2 hover:bg-surface-2/60">
                    <Avatar id={x.userId} name={p?.name ?? "?"} size={24} />
                    <span className="min-w-0 flex-1 text-[13px]">
                      {p?.name}
                      <span className="block text-xs text-muted">{x.role === "lead" ? "Lead instructor" : "Assistant"}</span>
                    </span>
                    {fin && <span className="tabular text-xs text-muted">{money(x.rate ?? p?.hourlyRate ?? 0, settings.currency)}/h</span>}
                  </Link>
                );
              })}
              {!staff.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">No instructors yet.</p>}
            </div>
          </Card>
          {fin && (
            <Card title="Payment" action={<Link href={`/finance/expected?school=${id}`} className="text-xs text-muted hover:text-fg">Expected income</Link>}>
              <div className="space-y-2 p-4 text-[13px]">
                <div>
                  <span className="text-muted">{bt.label}:</span> <span className="tabular font-medium">{s.billingRate ? money(s.billingRate, settings.currency) : "—"}</span>
                </div>
                {s.billingNotes && <p className="whitespace-pre-wrap text-xs text-muted">{s.billingNotes}</p>}
              </div>
              <div className="divide-y divide-line border-t border-line">
                {charges.slice(0, 8).map((r) => {
                  const st = RECEIVABLE_STATUSES.find((x) => x.id === r.status)!;
                  return (
                    <div key={r.id} className="flex items-center gap-2 px-4 py-2 text-xs">
                      <span className="min-w-0 flex-1 truncate">{r.title.replace(`${s.name} — `, "")}</span>
                      <span className="text-subtle">{r.dueDate ? shortDate(r.dueDate) : ""}</span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <span className="tabular w-16 text-right">{money(r.amount, settings.currency, { compact: true })}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
          {s.notes && (
            <Card title="Notes">
              <p className="whitespace-pre-wrap p-4 text-[13px] text-muted">{s.notes}</p>
            </Card>
          )}
          {t.isManager && (
            <button className="text-xs text-subtle hover:text-bad" onClick={() => confirm(`Delete ${s.name} and all its classes and sessions? This can't be undone.`) && run(() => deleteSchool(id), { then: () => (location.href = "/tis/schools") })}>
              Delete school
            </button>
          )}
        </div>
      </div>
      {dialog === "edit" && <SchoolDialog school={s} onClose={() => setDialog(null)} />}
      {dialog === "staff" && <SchoolStaffDialog schoolId={id} onClose={() => setDialog(null)} />}
      {dialog === "schedule" && <ScheduleDialog defaults={{ schoolId: id }} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === "object" && <ClassDialog cls={t.cls(dialog.cls)} schoolId={id} onClose={() => setDialog(null)} />}
      {sel && <SessionDialog ses={sel} onClose={() => setOpen(null)} />}
    </div>
  );
}
