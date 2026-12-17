"use client";

import * as React from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { Camera, ExternalLink, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useApp } from "./app-context";
import { Avatar, AvatarStack, Badge, Button, Chip, Dialog, Field, IconButton, Picker, Select, Toggle, useAction } from "./ui";
import {
  deleteSessions,
  deliverSession,
  reopenSession,
  saveClass,
  saveLesson,
  saveSchool,
  saveTrack,
  scheduleSessions,
  setSchoolStaff,
  updateSession,
} from "@/lib/actions/tis";
import { setAvailability } from "@/lib/actions/availability";
import { BILLING_TYPES, SESSION_STATUSES } from "@/lib/meta";
import { isFinance, managesDivision } from "@/lib/perm";
import { cn, hours, money, todayISO } from "@/lib/utils";
import type { TisData, TisSession } from "@/lib/tis-data";
import type { BillingType, SchoolStatus, StaffRole } from "@/db/schema";

/* ───────── Context ───────── */

type Ctx = TisData & {
  school: (id: string | null | undefined) => TisData["schools"][number] | undefined;
  cls: (id: string | null | undefined) => TisData["classes"][number] | undefined;
  lesson: (id: string | null | undefined) => TisData["lessons"][number] | undefined;
  track: (id: string | null | undefined) => TisData["tracks"][number] | undefined;
  isManager: boolean;
  leadsSchool: (schoolId: string) => boolean;
  tisPeople: { id: string; name: string }[];
  mediaPeople: { id: string; name: string }[];
  canCover: boolean;
};

const C = React.createContext<Ctx | null>(null);
export const useTis = () => {
  const v = React.useContext(C);
  if (!v) throw new Error("useTis outside TisProvider");
  return v;
};

export function TisProvider({ data, children }: { data: TisData; children: React.ReactNode }) {
  const { me, dir, activePeople } = useApp();
  const value = React.useMemo<Ctx>(() => {
    const by = <T extends { id: string }>(list: T[]) => {
      const m = new Map(list.map((x) => [x.id, x]));
      return (id: string | null | undefined) => (id ? m.get(id) : undefined);
    };
    const isManager = managesDivision(me, "tis");
    const unitIds = (div: string) => dir.teams.filter((t) => t.division === div).map((t) => t.id);
    const inUnits = (ids: string[]) => activePeople.filter((p) => dir.memberships.some((m) => m.userId === p.id && ids.includes(m.subteamId)));
    return {
      ...data,
      school: by(data.schools),
      cls: by(data.classes),
      lesson: by(data.lessons),
      track: by(data.tracks),
      isManager,
      leadsSchool: (schoolId) => isManager || data.staff.some((x) => x.schoolId === schoolId && x.userId === me.id && x.role === "lead"),
      tisPeople: inUnits(unitIds("tis")),
      mediaPeople: inUnits(unitIds("shared")),
      canCover: isManager || managesDivision(me, "shared"),
    };
  }, [data, me, dir, activePeople]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

/* ───────── Small bits ───────── */

export function SessionStatusBadge({ status }: { status: string }) {
  const st = SESSION_STATUSES.find((x) => x.id === status)!;
  return <Badge tone={st.tone}>{st.label}</Badge>;
}

export function sessionTitle(t: Ctx, ses: TisSession) {
  return t.lesson(ses.lessonId)?.title ?? ses.title ?? "Session";
}

/** Assigned instructors who said they can't make it. */
export const instructorsOut = (ses: TisSession) => ses.out.filter((o) => o.purpose === "teach" && ses.staff.some((st) => st.userId === o.userId && st.role !== "media"));

/** Past scheduled sessions that still need a report. */
export const needsReport = (ses: TisSession) => ses.status === "scheduled" && ses.date < todayISO();
const started = (ses: TisSession) => new Date(`${ses.date}T${ses.startTime ?? "23:59"}:00`).getTime() < Date.now();

export function SessionLine({ ses, onOpen, showSchool = true }: { ses: TisSession; onOpen: () => void; showSchool?: boolean }) {
  const t = useTis();
  const { person } = useApp();
  const school = t.school(ses.schoolId);
  const cls = t.cls(ses.classId);
  const people = ses.staff.filter((x) => x.role !== "media").map((x) => person(x.userId)).filter(Boolean) as { id: string; name: string }[];
  const media = ses.staff.filter((x) => x.role === "media");
  const late = needsReport(ses);
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 border-b border-line/70 px-4 py-2.5 text-left last:border-0 hover:bg-surface-2/60">
      <div className="w-12 shrink-0 text-center">
        <div className="text-[10px] uppercase text-muted">{format(parseISO(ses.date), "EEE")}</div>
        <div className="text-[15px] font-semibold leading-tight">{format(parseISO(ses.date), "d")}</div>
        <div className="text-[10px] text-subtle">{format(parseISO(ses.date), "MMM")}</div>
      </div>
      <span className="h-8 w-[3px] shrink-0 rounded-full" style={{ background: school?.color }} />
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-[13px] font-medium", ses.status === "cancelled" && "text-muted line-through")}>{sessionTitle(t, ses)}</div>
        <div className="truncate text-xs text-muted">
          {[showSchool && school?.name, cls?.name, ses.startTime, hours(ses.durationMin)].filter(Boolean).join(" · ")}
        </div>
      </div>
      {late && <Badge tone="red">Needs report</Badge>}
      {!late && ses.status === "scheduled" && instructorsOut(ses).length > 0 && <Badge tone="amber">{instructorsOut(ses).length} can&apos;t make it</Badge>}
      {ses.needsCoverage && (
        <span title={media.length ? "Media assigned" : "Needs media coverage"} className={cn("flex items-center gap-1 text-xs", media.length ? "text-muted" : "text-warn")}>
          <Camera className="size-3.5" />
          {media.length || ""}
        </span>
      )}
      {!late && <SessionStatusBadge status={ses.status} />}
      <AvatarStack people={people} max={3} size={20} />
    </button>
  );
}

/* ───────── Session detail ───────── */

export function SessionDialog({ ses, onClose }: { ses: TisSession; onClose: () => void }) {
  const t = useTis();
  const { me, person, settings } = useApp();
  const { run, pending } = useAction();
  const [mode, setMode] = React.useState<"view" | "edit" | "deliver">("view");
  const school = t.school(ses.schoolId);
  const lesson = t.lesson(ses.lessonId);
  const cls = t.cls(ses.classId);
  const canManage = t.leadsSchool(ses.schoolId);
  const isLeadHere = ses.staff.some((x) => x.userId === me.id && x.role === "lead");
  const canDeliver = (canManage || isLeadHere) && ses.status !== "delivered" && ses.status !== "cancelled";
  const seesPay = isFinance(me) || canManage;
  const instructors = ses.staff.filter((x) => x.role !== "media");
  const media = ses.staff.filter((x) => x.role === "media");

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      wide
      title={sessionTitle(t, ses)}
      description={`${school?.name ?? ""}${cls ? ` · ${cls.name}` : ""} · ${format(parseISO(ses.date), "EEEE, MMM d")}${ses.startTime ? ` at ${ses.startTime}` : ""} · ${hours(ses.durationMin)}`}
      footer={
        mode === "view" ? (
          <>
            {canManage && ses.status !== "delivered" && (
              <Button
                variant="ghost"
                className="mr-auto"
                onClick={() => confirm("Delete this session?") && run(() => deleteSessions([ses.id]), { success: "Session deleted", then: (r) => r.ok && onClose() })}
              >
                <Trash2 />
                Delete
              </Button>
            )}
            {canManage && ses.status === "delivered" && (
              <Button variant="ghost" className="mr-auto" disabled={pending} onClick={() => confirm("Reopen this session? Its pay lines and school charge will be removed.") && run(() => reopenSession(ses.id), { success: "Reopened" })}>
                <RotateCcw />
                Reopen
              </Button>
            )}
            {(canManage || t.canCover) && ses.status !== "delivered" && <Button onClick={() => setMode("edit")}>Edit</Button>}
            {ses.status === "scheduled" && instructors.some((x) => x.userId === me.id) && !started(ses) && (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  const out = ses.out.some((o) => o.userId === me.id && o.purpose === "teach");
                  const note = out ? "" : prompt("Why can't you make it? Your school lead and the TIS heads are told so they can find a replacement.");
                  if (note === null) return;
                  run(() => setAvailability({ kind: "session", itemId: ses.id, purpose: "teach", status: out ? "yes" : "no", note }), { success: out ? "Marked available again" : "Your lead was told" });
                }}
              >
                {ses.out.some((o) => o.userId === me.id && o.purpose === "teach") ? "I can make it after all" : "I can't make it"}
              </Button>
            )}
            {canDeliver && (
              <Button variant="primary" onClick={() => setMode("deliver")}>
                Mark as delivered
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {mode === "edit" ? (
        <SessionEditor ses={ses} onDone={() => setMode("view")} />
      ) : mode === "deliver" ? (
        <DeliverForm ses={ses} onDone={() => setMode("view")} />
      ) : (
        <div className="space-y-5 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <SessionStatusBadge status={ses.status} />
            {needsReport(ses) && <Badge tone="red">Report missing</Badge>}
            {ses.needsCoverage && <Badge tone={media.length ? "violet" : "amber"}>{media.length ? "Media assigned" : "Needs media coverage"}</Badge>}
            {ses.attendance !== null && <span className="text-xs text-muted">{ses.attendance} students attended</span>}
          </div>

          {lesson && (
            <div className="rounded-md border border-line p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-muted">
                    {t.track(lesson.trackId)?.name} · Lesson {lesson.sort}
                  </div>
                  <div className="text-[13px] font-medium">{lesson.title}</div>
                </div>
                {lesson.contentUrl && (
                  <a href={lesson.contentUrl} target="_blank" rel="noreferrer">
                    <Button size="sm">
                      <ExternalLink />
                      Lesson content
                    </Button>
                  </a>
                )}
              </div>
              {lesson.objectives && <p className="mt-2 whitespace-pre-wrap text-[13px] text-muted">{lesson.objectives}</p>}
              {lesson.materials && (
                <p className="mt-2 text-xs text-muted">
                  <span className="font-medium text-fg">Materials:</span> {lesson.materials}
                </p>
              )}
            </div>
          )}

          <div>
            <div className="mb-1.5 text-xs font-medium text-muted">Instructors</div>
            <div className="divide-y divide-line rounded-md border border-line">
              {instructors.map((x) => {
                const p = person(x.userId);
                const mine = x.userId === me.id;
                return (
                  <div key={x.userId} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
                    <Avatar id={x.userId} name={p?.name ?? "?"} size={22} />
                    <span className="flex-1">
                      {p?.name}
                      <span className="ml-1.5 text-xs text-muted">{x.role === "lead" ? "Lead" : "Assistant"}</span>
                      {ses.out.some((o) => o.userId === x.userId && o.purpose === "teach") && (
                        <span className="ml-2 text-xs font-medium text-warn">
                          Can&apos;t make it{ses.out.find((o) => o.userId === x.userId)?.note ? ` · ${ses.out.find((o) => o.userId === x.userId)?.note}` : ""}
                        </span>
                      )}
                    </span>
                    {ses.status === "delivered" && (seesPay || mine) && (
                      <>
                        <span className="tabular text-xs text-muted">{hours(x.minutes ?? 0)}</span>
                        <span className="tabular w-24 text-right text-xs">{money(x.amount ?? 0, settings.currency)}</span>
                        <Badge tone={x.payStatus === "paid" ? "green" : x.payStatus === "unpaid" ? "amber" : "gray"}>{x.payStatus === "paid" ? "Paid" : x.payStatus === "unpaid" ? "Unpaid" : "No pay"}</Badge>
                      </>
                    )}
                  </div>
                );
              })}
              {!instructors.length && <div className="px-3 py-2 text-[13px] text-subtle">Nobody assigned yet.</div>}
            </div>
          </div>

          {(ses.needsCoverage || media.length > 0) && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Media coverage</div>
              <div className="flex flex-wrap gap-2 text-[13px]">
                {media.map((x) => (
                  <span key={x.userId} className="flex items-center gap-1.5">
                    <Avatar id={x.userId} name={person(x.userId)?.name ?? "?"} size={18} />
                    {person(x.userId)?.name}
                  </span>
                ))}
                {!media.length && <span className="text-subtle">Not assigned yet.</span>}
              </div>
            </div>
          )}

          {ses.report && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Session report</div>
              <p className="whitespace-pre-wrap rounded-md bg-surface-2 px-3 py-2 text-[13px]">{ses.report}</p>
            </div>
          )}
          {school && (
            <Link href={`/tis/schools/${school.id}`} className="inline-block text-xs text-muted hover:text-fg">
              Open {school.name} →
            </Link>
          )}
        </div>
      )}
    </Dialog>
  );
}

function StaffEditor({
  value,
  onChange,
  schoolId,
  allowInstructors,
  allowMedia,
}: {
  value: { userId: string; role: StaffRole }[];
  onChange: (v: { userId: string; role: StaffRole }[]) => void;
  schoolId: string;
  allowInstructors: boolean;
  allowMedia: boolean;
}) {
  const t = useTis();
  const { person, activePeople } = useApp();
  const schoolStaff = t.staff.filter((x) => x.schoolId === schoolId);
  const ranked = [...activePeople].sort((a, b) => {
    const sa = schoolStaff.some((x) => x.userId === a.id) ? 0 : t.tisPeople.some((p) => p.id === a.id) ? 1 : 2;
    const sb = schoolStaff.some((x) => x.userId === b.id) ? 0 : t.tisPeople.some((p) => p.id === b.id) ? 1 : 2;
    return sa - sb || a.name.localeCompare(b.name);
  });
  const add = (role: StaffRole) => (id: string | number | (string | number)[] | null) => {
    if (typeof id !== "string" || value.some((x) => x.userId === id)) return;
    onChange([...value, { userId: id, role }]);
  };
  const hint = (id: string) => {
    const st = schoolStaff.find((x) => x.userId === id);
    return st ? (st.role === "lead" ? "Lead here" : "Assistant here") : t.mediaPeople.some((p) => p.id === id) ? "Media" : undefined;
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((x) => (
          <span key={x.userId} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface pl-1.5 pr-1 text-[12.5px]">
            <Avatar id={x.userId} name={person(x.userId)?.name ?? "?"} size={16} />
            {person(x.userId)?.name}
            <span className="text-subtle">{x.role === "lead" ? "Lead" : x.role === "media" ? "Media" : "Assistant"}</span>
            {(x.role === "media" ? allowMedia : allowInstructors) && (
              <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((y) => y.userId !== x.userId))} className="rounded p-0.5 text-subtle hover:bg-surface-2 hover:text-fg">
                <X className="size-3" />
              </button>
            )}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {allowInstructors && !value.some((x) => x.role === "lead") && (
          <Picker options={ranked.map((p) => ({ value: p.id, label: p.name, hint: hint(p.id) }))} value={null} onChange={add("lead")} trigger={<Chip><Plus />Lead instructor</Chip>} />
        )}
        {allowInstructors && <Picker options={ranked.map((p) => ({ value: p.id, label: p.name, hint: hint(p.id) }))} value={null} onChange={add("assistant")} trigger={<Chip><Plus />Assistant</Chip>} />}
        {allowMedia && (
          <Picker
            options={[...t.mediaPeople, ...activePeople.filter((p) => !t.mediaPeople.some((m) => m.id === p.id))].map((p) => ({ value: p.id, label: p.name, hint: hint(p.id) }))}
            value={null}
            onChange={add("media")}
            trigger={<Chip><Camera />Media</Chip>}
          />
        )}
      </div>
    </div>
  );
}

function SessionEditor({ ses, onDone }: { ses: TisSession; onDone: () => void }) {
  const t = useTis();
  const { run, pending } = useAction();
  const canManage = t.leadsSchool(ses.schoolId);
  const cls = t.cls(ses.classId);
  const lessons = t.lessons.filter((l) => !cls?.trackId || l.trackId === cls.trackId);
  const [f, setF] = React.useState({
    date: ses.date,
    startTime: ses.startTime ?? "",
    durationMin: String(ses.durationMin),
    lessonId: ses.lessonId ?? "",
    title: ses.title ?? "",
    needsCoverage: ses.needsCoverage,
    staff: ses.staff.map((x) => ({ userId: x.userId, role: x.role })),
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <div className="space-y-3 pb-3">
      <fieldset disabled={!canManage} className="grid gap-3 sm:grid-cols-3">
        <Field label="Date">
          <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} className="input" />
        </Field>
        <Field label="Start time">
          <input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} className="input" />
        </Field>
        <Field label="Duration (minutes)">
          <input type="number" min={5} value={f.durationMin} onChange={(e) => set({ durationMin: e.target.value })} className="input tabular" />
        </Field>
        <Field label="Lesson" className="sm:col-span-2">
          <Select value={f.lessonId} onChange={(e) => set({ lessonId: e.target.value })}>
            <option value="">No lesson (custom session)</option>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {t.track(l.trackId)?.name} · {l.sort}. {l.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Custom title">
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" placeholder="Optional" />
        </Field>
      </fieldset>
      <div>
        <span className="label">People</span>
        <StaffEditor value={f.staff} onChange={(staff) => set({ staff })} schoolId={ses.schoolId} allowInstructors={canManage} allowMedia={t.canCover} />
      </div>
      <Toggle checked={f.needsCoverage} onChange={(needsCoverage) => set({ needsCoverage })} label="Needs media coverage" />
      <div className="flex justify-between gap-2 border-t border-line pt-3">
        <div className="flex gap-2">
          {canManage && ses.status === "scheduled" && (
            <>
              <Button variant="ghost" disabled={pending} onClick={() => run(() => updateSession(ses.id, { status: "postponed" }), { success: "Marked postponed", then: onDone })}>
                Postpone
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => run(() => updateSession(ses.id, { status: "cancelled" }), { success: "Cancelled", then: onDone })}>
                Cancel session
              </Button>
            </>
          )}
          {canManage && ses.status !== "scheduled" && (
            <Button variant="ghost" disabled={pending} onClick={() => run(() => updateSession(ses.id, { status: "scheduled" }), { success: "Back on the schedule", then: onDone })}>
              Put back on schedule
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button onClick={onDone}>Back</Button>
          <Button
            variant="primary"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updateSession(
                    ses.id,
                    canManage
                      ? { date: f.date, startTime: f.startTime, durationMin: Number(f.durationMin), lessonId: f.lessonId, title: f.title, needsCoverage: f.needsCoverage, staff: f.staff }
                      : { needsCoverage: f.needsCoverage, staff: f.staff },
                  ),
                { success: "Session updated", then: (r) => r.ok && onDone() },
              )
            }
          >
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

function DeliverForm({ ses, onDone }: { ses: TisSession; onDone: () => void }) {
  const { person } = useApp();
  const t = useTis();
  const { run, pending } = useAction();
  const cls = t.cls(ses.classId);
  const [attendance, setAttendance] = React.useState(cls?.studentCount ? String(cls.studentCount) : "");
  const [report, setReport] = React.useState("");
  const [mins, setMins] = React.useState<Record<string, string>>(() => Object.fromEntries(ses.staff.map((x) => [x.userId, String(ses.durationMin)])));
  return (
    <div className="space-y-3 pb-3">
      <p className="text-[13px] text-muted">This records the session, adds each instructor&apos;s pay to payroll, and adds the school&apos;s charge to expected income.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Students attended">
          <input type="number" min={0} value={attendance} onChange={(e) => setAttendance(e.target.value)} className="input tabular" />
        </Field>
      </div>
      <div>
        <span className="label">Time worked</span>
        <div className="divide-y divide-line rounded-md border border-line">
          {ses.staff.map((x) => (
            <div key={x.userId} className="flex items-center gap-2.5 px-3 py-1.5 text-[13px]">
              <Avatar id={x.userId} name={person(x.userId)?.name ?? "?"} size={20} />
              <span className="flex-1">
                {person(x.userId)?.name} <span className="text-xs text-muted">{x.role === "lead" ? "Lead" : x.role === "media" ? "Media" : "Assistant"}</span>
              </span>
              <input type="number" min={0} value={mins[x.userId]} onChange={(e) => setMins((m) => ({ ...m, [x.userId]: e.target.value }))} className="input h-7 w-20 tabular" aria-label="Minutes" />
              <span className="text-xs text-subtle">min</span>
            </div>
          ))}
          {!ses.staff.length && <div className="px-3 py-2 text-[13px] text-warn">Nobody is assigned, so no pay will be recorded.</div>}
        </div>
      </div>
      <Field label="Report">
        <textarea rows={4} value={report} onChange={(e) => setReport(e.target.value)} className="input" placeholder="What was covered, what didn't work, kit issues, students to follow up…" />
      </Field>
      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <Button onClick={onDone}>Back</Button>
        <Button
          variant="primary"
          disabled={pending}
          onClick={() =>
            run(
              () =>
                deliverSession(ses.id, {
                  attendance: attendance === "" ? null : Number(attendance),
                  report,
                  staff: Object.entries(mins).map(([userId, m]) => ({ userId, minutes: Number(m) || 0 })),
                }),
              { success: "Session delivered", then: (r) => r.ok && onDone() },
            )
          }
        >
          Confirm delivery
        </Button>
      </div>
    </div>
  );
}

/* ───────── Scheduling ───────── */

export function ScheduleDialog({ defaults, onClose }: { defaults?: { schoolId?: string; classId?: string; date?: string }; onClose: () => void }) {
  const t = useTis();
  const { run, pending } = useAction();
  const schools = t.schools.filter((s) => t.leadsSchool(s.id) && s.status !== "ended");
  const [f, setF] = React.useState(() => {
    const schoolId = defaults?.schoolId ?? schools[0]?.id ?? "";
    const lead = t.staff.find((x) => x.schoolId === schoolId && x.role === "lead");
    return {
      schoolId,
      classId: defaults?.classId ?? t.classes.find((c) => c.schoolId === schoolId && c.active)?.id ?? "",
      firstDate: defaults?.date ?? todayISO(),
      weeks: "1",
      startTime: "13:00",
      durationMin: "90",
      followTrack: true,
      startLessonId: "",
      lessonId: "",
      title: "",
      needsCoverage: false,
      staff: [
        ...(lead ? [{ userId: lead.userId, role: "lead" as StaffRole }] : []),
        ...t.staff.filter((x) => x.schoolId === schoolId && x.role === "assistant").map((x) => ({ userId: x.userId, role: "assistant" as StaffRole })),
      ],
    };
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const cls = t.cls(f.classId);
  const trackLessons = t.lessons.filter((l) => l.trackId === cls?.trackId);
  const done = new Set(t.sessions.filter((x) => x.classId === f.classId && x.status !== "cancelled" && x.lessonId).map((x) => x.lessonId));
  const nextLesson = trackLessons.find((l) => !done.has(l.id));
  const following = f.followTrack && !!cls?.trackId;
  const pickSchool = (schoolId: string) => {
    const lead = t.staff.find((x) => x.schoolId === schoolId && x.role === "lead");
    set({
      schoolId,
      classId: t.classes.find((c) => c.schoolId === schoolId && c.active)?.id ?? "",
      startLessonId: "",
      staff: [
        ...(lead ? [{ userId: lead.userId, role: "lead" as StaffRole }] : []),
        ...t.staff.filter((x) => x.schoolId === schoolId && x.role === "assistant").map((x) => ({ userId: x.userId, role: "assistant" as StaffRole })),
      ],
    });
  };
  if (!schools.length)
    return (
      <Dialog open onOpenChange={(v) => !v && onClose()} title="Schedule sessions">
        <p className="pb-4 text-[13px] text-muted">You need to be a TIS head, subhead or a school&apos;s lead instructor to schedule sessions.</p>
      </Dialog>
    );
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Schedule sessions"
      description="Create one session, or a weekly series that follows the class's curriculum."
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={pending || !f.schoolId}
            onClick={() =>
              run(
                () =>
                  scheduleSessions({
                    schoolId: f.schoolId,
                    classId: f.classId || null,
                    firstDate: f.firstDate,
                    weeks: Number(f.weeks) || 1,
                    startTime: f.startTime,
                    durationMin: Number(f.durationMin) || 90,
                    followTrack: following,
                    startLessonId: f.startLessonId || nextLesson?.id || null,
                    lessonId: following ? null : f.lessonId || null,
                    title: f.title,
                    staff: f.staff,
                    needsCoverage: f.needsCoverage,
                  }),
                { then: (r) => r.ok && onClose(), success: "Sessions scheduled" },
              )
            }
          >
            Schedule {Number(f.weeks) > 1 ? `${f.weeks} sessions` : "session"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="School">
          <Select value={f.schoolId} onChange={(e) => pickSchool(e.target.value)}>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Class">
          <Select value={f.classId} onChange={(e) => set({ classId: e.target.value, startLessonId: "" })}>
            <option value="">No specific class</option>
            {t.classes
              .filter((c) => c.schoolId === f.schoolId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.active ? " (inactive)" : ""}
                </option>
              ))}
          </Select>
        </Field>
        {cls?.trackId ? (
          <>
            <div className="sm:col-span-2">
              <Toggle checked={f.followTrack} onChange={(followTrack) => set({ followTrack })} label={`Follow the ${t.track(cls.trackId)?.name} curriculum, one lesson per week`} />
            </div>
            {following && (
              <Field label="Start from lesson" className="sm:col-span-2">
                <Select value={f.startLessonId || nextLesson?.id || ""} onChange={(e) => set({ startLessonId: e.target.value })}>
                  {trackLessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.sort}. {l.title} ({l.durationMin} min){done.has(l.id) ? " — already scheduled" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </>
        ) : null}
        {!following && (
          <>
            <Field label="Lesson">
              <Select value={f.lessonId} onChange={(e) => set({ lessonId: e.target.value })}>
                <option value="">No lesson</option>
                {t.lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {t.track(l.trackId)?.name} · {l.sort}. {l.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Custom title">
              <input value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" placeholder="e.g. Open day workshop" />
            </Field>
          </>
        )}
        <Field label="First session date">
          <input type="date" value={f.firstDate} onChange={(e) => set({ firstDate: e.target.value })} className="input" />
        </Field>
        <Field label="Repeat weekly for">
          <div className="flex items-center gap-2">
            <input type="number" min={1} max={52} value={f.weeks} onChange={(e) => set({ weeks: e.target.value })} className="input w-20 tabular" />
            <span className="text-[13px] text-muted">{following ? "weeks (stops at the last lesson)" : "weeks"}</span>
          </div>
        </Field>
        <Field label="Start time">
          <input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} className="input" />
        </Field>
        <Field label={following ? "Duration (uses each lesson's length)" : "Duration (minutes)"}>
          <input type="number" min={5} disabled={following} value={f.durationMin} onChange={(e) => set({ durationMin: e.target.value })} className="input tabular" />
        </Field>
        <div className="sm:col-span-2">
          <span className="label">People</span>
          <StaffEditor value={f.staff} onChange={(staff) => set({ staff })} schoolId={f.schoolId} allowInstructors allowMedia={t.canCover} />
        </div>
        <div className="sm:col-span-2">
          <Toggle checked={f.needsCoverage} onChange={(needsCoverage) => set({ needsCoverage })} label="Needs media coverage (the media head will see it)" />
        </div>
      </div>
    </Dialog>
  );
}

/* ───────── Schools ───────── */

export function SchoolDialog({ school, onClose }: { school?: TisData["schools"][number]; onClose: () => void }) {
  const { settings } = useApp();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({
    name: school?.name ?? "",
    area: school?.area ?? "",
    address: school?.address ?? "",
    contactName: school?.contactName ?? "",
    contactRole: school?.contactRole ?? "",
    contactPhone: school?.contactPhone ?? "",
    contactEmail: school?.contactEmail ?? "",
    status: (school?.status ?? "active") as SchoolStatus,
    billingType: (school?.billingType ?? "per_session") as BillingType,
    billingRate: school?.billingRate?.toString() ?? "",
    billingNotes: school?.billingNotes ?? "",
    color: school?.color ?? "#12A594",
    notes: school?.notes ?? "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const bt = BILLING_TYPES.find((b) => b.id === f.billingType)!;
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={school ? `Edit ${school.name}` : "Add school"}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.name.trim()} onClick={() => run(() => saveSchool(school?.id ?? null, { ...f, billingRate: f.billingRate ? Number(f.billingRate) : null }), { success: "School saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-[1fr_1fr_60px]">
        <Field label="School name" className="sm:col-span-2">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" />
        </Field>
        <Field label="Color">
          <input type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-full cursor-pointer rounded-md border border-line bg-surface" />
        </Field>
        <Field label="Area">
          <input value={f.area} onChange={(e) => set({ area: e.target.value })} className="input" placeholder="Smouha, Sporting…" />
        </Field>
        <Field label="Status" className="sm:col-span-2">
          <Select value={f.status} onChange={(e) => set({ status: e.target.value as SchoolStatus })}>
            <option value="prospect">Prospect</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="ended">Ended</option>
          </Select>
        </Field>
        <Field label="Address" className="sm:col-span-3">
          <input value={f.address} onChange={(e) => set({ address: e.target.value })} className="input" />
        </Field>
        <Field label="Contact person">
          <input value={f.contactName} onChange={(e) => set({ contactName: e.target.value })} className="input" />
        </Field>
        <Field label="Their role" className="sm:col-span-2">
          <input value={f.contactRole} onChange={(e) => set({ contactRole: e.target.value })} className="input" placeholder="Activities coordinator" />
        </Field>
        <Field label="Phone">
          <input value={f.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} className="input" />
        </Field>
        <Field label="Email" className="sm:col-span-2">
          <input type="email" value={f.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} className="input" />
        </Field>
        <div className="mt-2 border-t border-line pt-3 sm:col-span-3">
          <div className="mb-2 text-[13px] font-medium">How this school pays</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Payment plan">
              <Select value={f.billingType} onChange={(e) => set({ billingType: e.target.value as BillingType })}>
                {BILLING_TYPES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={`${bt.rateLabel} (${settings.currency})`}>
              <input type="number" min={0} value={f.billingRate} onChange={(e) => set({ billingRate: e.target.value })} className="input tabular" />
            </Field>
            <p className="text-xs text-subtle sm:col-span-2">
              {f.billingType === "per_session" || f.billingType === "per_student_session"
                ? "Each delivered session automatically adds the school's charge to expected income."
                : "Add charges for this school manually under Finance → Expected income."}
            </p>
            <Field label="Payment notes" className="sm:col-span-2">
              <textarea rows={2} value={f.billingNotes} onChange={(e) => set({ billingNotes: e.target.value })} className="input" placeholder="e.g. Pays monthly for delivered sessions, cheque to the school accountant" />
            </Field>
          </div>
        </div>
        <Field label="Notes" className="sm:col-span-3">
          <textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} className="input" />
        </Field>
      </div>
    </Dialog>
  );
}

export function SchoolStaffDialog({ schoolId, onClose }: { schoolId: string; onClose: () => void }) {
  const t = useTis();
  const { person, activePeople, settings } = useApp();
  const { run, pending } = useAction();
  const [rows, setRows] = React.useState(() => t.staff.filter((x) => x.schoolId === schoolId).map((x) => ({ userId: x.userId, role: x.role, rate: x.rate?.toString() ?? "" })));
  const options = [...t.tisPeople, ...activePeople.filter((p) => !t.tisPeople.some((x) => x.id === p.id))].filter((p) => !rows.some((r) => r.userId === p.id));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Instructors at this school"
      description="Instructors can work at several schools. Leave the rate empty to use their default hourly rate."
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending} onClick={() => run(() => setSchoolStaff(schoolId, rows.map((r) => ({ userId: r.userId, role: r.role, rate: r.rate === "" ? null : Number(r.rate) }))), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-2 pb-3">
        <div className="divide-y divide-line rounded-md border border-line">
          {rows.map((r, i) => {
            const p = person(r.userId);
            return (
              <div key={r.userId} className="flex items-center gap-2.5 px-3 py-2">
                <Avatar id={r.userId} name={p?.name ?? "?"} size={22} />
                <span className="flex-1 text-[13px]">{p?.name}</span>
                <Select value={r.role} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, role: e.target.value as "lead" | "assistant" } : x)))} className="h-7 w-36 text-xs">
                  <option value="lead">Lead instructor</option>
                  <option value="assistant">Assistant</option>
                </Select>
                <input
                  type="number"
                  min={0}
                  value={r.rate}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))}
                  placeholder={p?.hourlyRate ? `${p.hourlyRate}` : "Rate"}
                  className="input h-7 w-24 text-xs tabular"
                  aria-label="Hourly rate"
                />
                <span className="text-[11px] text-subtle">{settings.currency}/h</span>
                <IconButton label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <X />
                </IconButton>
              </div>
            );
          })}
          {!rows.length && <div className="px-3 py-3 text-[13px] text-subtle">No instructors yet.</div>}
        </div>
        <Picker options={options.map((p) => ({ value: p.id, label: p.name }))} value={null} onChange={(v) => typeof v === "string" && setRows([...rows, { userId: v, role: rows.some((r) => r.role === "lead") ? "assistant" : "lead", rate: "" }])} trigger={<Chip><Plus />Add instructor</Chip>} />
      </div>
    </Dialog>
  );
}

export function ClassDialog({ cls, schoolId, onClose }: { cls?: TisData["classes"][number]; schoolId: string; onClose: () => void }) {
  const t = useTis();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({ name: cls?.name ?? "", trackId: cls?.trackId ?? t.tracks[0]?.id ?? "", studentCount: String(cls?.studentCount ?? ""), term: cls?.term ?? "", active: cls?.active ?? true, notes: cls?.notes ?? "" });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={cls ? "Edit class" : "Add class"}
      description="Only the number of students is stored, never their names."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.name.trim()} onClick={() => run(() => saveClass(cls?.id ?? null, { ...f, schoolId, studentCount: Number(f.studentCount) || 0 }), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" placeholder="Grade 7 — Group A" />
        </Field>
        <Field label="Curriculum" className="sm:col-span-2">
          <Select value={f.trackId} onChange={(e) => set({ trackId: e.target.value })}>
            <option value="">None</option>
            {t.tracks.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {tr.name}
                {tr.level ? ` (${tr.level})` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Students">
          <input type="number" min={0} value={f.studentCount} onChange={(e) => set({ studentCount: e.target.value })} className="input tabular" />
        </Field>
        <Field label="Term">
          <input value={f.term} onChange={(e) => set({ term: e.target.value })} className="input" placeholder="Term 1 2026–27" />
        </Field>
        <div className="sm:col-span-2">
          <Toggle checked={f.active} onChange={(active) => set({ active })} label="Active" />
        </div>
      </div>
    </Dialog>
  );
}

export function TrackDialog({ track, onClose }: { track?: TisData["tracks"][number]; onClose: () => void }) {
  const { run, pending } = useAction();
  const [f, setF] = React.useState({ name: track?.name ?? "", level: track?.level ?? "", ageRange: track?.ageRange ?? "", description: track?.description ?? "", active: track?.active ?? true });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={track ? "Edit curriculum" : "New curriculum"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.name.trim()} onClick={() => run(() => saveTrack(track?.id ?? null, f), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" placeholder="Robotics Foundations" />
        </Field>
        <Field label="Level">
          <input value={f.level} onChange={(e) => set({ level: e.target.value })} className="input" placeholder="Level 1" />
        </Field>
        <Field label="Ages">
          <input value={f.ageRange} onChange={(e) => set({ ageRange: e.target.value })} className="input" placeholder="12–14" />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} className="input" />
        </Field>
        <Toggle checked={f.active} onChange={(active) => set({ active })} label="In use" />
      </div>
    </Dialog>
  );
}

export function LessonDialog({ lesson, trackId, onClose }: { lesson?: TisData["lessons"][number]; trackId: string; onClose: () => void }) {
  const { run, pending } = useAction();
  const [f, setF] = React.useState({ title: lesson?.title ?? "", objectives: lesson?.objectives ?? "", durationMin: String(lesson?.durationMin ?? 90), contentUrl: lesson?.contentUrl ?? "", materials: lesson?.materials ?? "" });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={lesson ? "Edit lesson" : "New lesson"}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.title.trim()} onClick={() => run(() => saveLesson(lesson?.id ?? null, { ...f, trackId, durationMin: Number(f.durationMin) || 90 }), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-[1fr_140px]">
        <Field label="Title">
          <input autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" />
        </Field>
        <Field label="Duration (min)">
          <input type="number" min={5} value={f.durationMin} onChange={(e) => set({ durationMin: e.target.value })} className="input tabular" />
        </Field>
        <Field label="Content link (slides, folder, doc)" className="sm:col-span-2">
          <input value={f.contentUrl} onChange={(e) => set({ contentUrl: e.target.value })} className="input" placeholder="https://drive.google.com/…" />
        </Field>
        <Field label="Objectives" className="sm:col-span-2">
          <textarea rows={3} value={f.objectives} onChange={(e) => set({ objectives: e.target.value })} className="input" placeholder="By the end, students can…" />
        </Field>
        <Field label="Materials / kit" className="sm:col-span-2">
          <input value={f.materials} onChange={(e) => set({ materials: e.target.value })} className="input" placeholder="1 kit per 3 students, spare batteries" />
        </Field>
      </div>
    </Dialog>
  );
}
