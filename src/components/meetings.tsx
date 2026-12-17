"use client";

import * as React from "react";
import { addMinutes, format, parseISO } from "date-fns";
import { ExternalLink, Users, Video, X } from "lucide-react";
import { useApp } from "./app-context";
import { Avatar, Button, Chip, Dialog, Dot, Field, Picker, Select, Toggle, useAction } from "./ui";
import { scheduleMeeting, updateMeeting } from "@/lib/actions/meetings";
import { DIVISIONS } from "@/lib/meta";
import { cn } from "@/lib/utils";
import type { Division } from "@/db/schema";
import type { MeetingRow } from "@/lib/meetings-data";

export const REMINDER_OPTIONS = [
  { min: 1440, label: "1 day before" },
  { min: 60, label: "1 hour before" },
  { min: 15, label: "15 minutes before" },
  { min: 0, label: "When it starts" },
];

/** Recognizes the video service from a link, for the right label. */
export function meetingService(url: string | null | undefined) {
  if (!url) return null;
  if (/meet\.google\.com/.test(url)) return "Google Meet";
  if (/zoom\.us/.test(url)) return "Zoom";
  if (/teams\.(microsoft|live)\.com/.test(url)) return "Microsoft Teams";
  if (/discord\.(gg|com)/.test(url)) return "Discord";
  return "Video call";
}

export function JoinButton({ m, size = "md" }: { m: Pick<MeetingRow, "meetingUrl" | "startsAt" | "endsAt" | "cancelled">; size?: "sm" | "md" }) {
  if (!m.meetingUrl || m.cancelled) return null;
  const start = parseISO(m.startsAt).getTime();
  const end = m.endsAt ? parseISO(m.endsAt).getTime() : start + 3600e3;
  const live = Date.now() >= start - 15 * 60e3 && Date.now() <= end;
  return (
    <a href={m.meetingUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      <Button size={size === "sm" ? "sm" : "md"} variant={live ? "primary" : "secondary"}>
        <Video />
        {live ? "Join now" : "Join"}
      </Button>
    </a>
  );
}

const local = (iso: string) => format(parseISO(iso), "yyyy-MM-dd'T'HH:mm");

export function MeetingDialog({ meeting, defaults, onClose, onSaved }: { meeting?: MeetingRow; defaults?: { start?: string; attendeeIds?: string[]; projectId?: string; taskId?: string; title?: string; schoolId?: string; division?: Division; location?: string; agenda?: string }; onClose: () => void; onSaved?: (id: string) => void }) {
  const { me, dir, activePeople } = useApp();
  const { run, pending } = useAction();
  // next full hour during the day, otherwise 6 pm (today if it's still early, else tomorrow)
  const startDefault = defaults?.start ?? (() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    if (d.getHours() < 9 || d.getHours() > 20) {
      if (d.getHours() > 20) d.setDate(d.getDate() + 1);
      d.setHours(18);
    }
    return format(d, "yyyy-MM-dd'T'HH:mm");
  })();
  const [f, setF] = React.useState(() => ({
    title: meeting?.title ?? defaults?.title ?? "",
    start: meeting ? local(meeting.startsAt) : startDefault,
    duration: meeting?.endsAt ? String(Math.round((parseISO(meeting.endsAt).getTime() - parseISO(meeting.startsAt).getTime()) / 60e3)) : "60",
    meetingUrl: meeting?.meetingUrl ?? "",
    location: meeting?.location ?? defaults?.location ?? "",
    agenda: meeting?.agenda ?? defaults?.agenda ?? "",
    attendees: meeting ? meeting.attendees.filter((a) => a.userId !== meeting.createdBy).map((a) => ({ userId: a.userId, optional: a.optional })) : (defaults?.attendeeIds ?? []).filter((id) => id !== me.id).map((userId) => ({ userId, optional: false })),
    reminders: meeting?.reminders ?? [1440, 60],
    emailAttendees: meeting?.emailAttendees ?? true,
    division: (meeting?.division ?? defaults?.division ?? "") as Division | "",
    subteamId: meeting?.subteamId ?? "",
    projectId: meeting?.projectId ?? defaults?.projectId ?? "",
    taskId: meeting?.taskId ?? defaults?.taskId ?? "",
    schoolId: meeting?.schoolId ?? defaults?.schoolId ?? "",
    repeat: "none" as "none" | "weekly" | "biweekly" | "monthly",
    repeatCount: "4",
    scope: "one" as "one" | "future",
  }));
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const addPeople = (ids: string[]) => set({ attendees: [...f.attendees, ...ids.filter((id) => id !== me.id && !f.attendees.some((a) => a.userId === id)).map((userId) => ({ userId, optional: false }))] });
  const members = (pred: (m: (typeof dir.memberships)[number]) => boolean) => [...new Set(dir.memberships.filter(pred).map((m) => m.userId))].filter((id) => activePeople.some((p) => p.id === id));
  const groups = [
    { label: "Everyone", ids: activePeople.map((p) => p.id) },
    { label: "All heads & subheads", ids: members((m) => m.role === "head" || m.role === "cohead") },
    { label: "CEO, CFO & Operations", ids: activePeople.filter((p) => p.exec).map((p) => p.id) },
    ...DIVISIONS.filter((d) => d.id !== "general").map((d) => ({ label: `All of ${d.label}`, ids: members((m) => dir.teams.find((t) => t.id === m.subteamId)?.division === d.id) })),
    ...dir.teams.map((t) => ({ label: t.name, ids: members((m) => m.subteamId === t.id) })),
  ].filter((g) => g.ids.length);
  const service = meetingService(f.meetingUrl);
  const submit = () => {
    const start = new Date(f.start);
    const payload = {
      title: f.title,
      startsAt: start.toISOString(),
      endsAt: addMinutes(start, Number(f.duration) || 60).toISOString(),
      meetingUrl: f.meetingUrl,
      location: f.location,
      agenda: f.agenda,
      attendees: f.attendees,
      reminders: f.reminders,
      emailAttendees: f.emailAttendees,
      division: f.division,
      subteamId: f.subteamId,
      projectId: f.projectId,
      taskId: f.taskId,
      schoolId: f.schoolId,
    };
    if (meeting)
      run(() => updateMeeting(meeting.id, { ...payload, scope: f.scope }), {
        success: "Meeting updated, attendees notified",
        then: (r) => r.ok && (onClose(), onSaved?.(meeting.id)),
      });
    else
      run(() => scheduleMeeting({ ...payload, repeat: f.repeat, repeatCount: Number(f.repeatCount) || 1 }), {
        success: "Meeting scheduled, invites sent",
        then: (r) => {
          if (!r.ok) return;
          onClose();
          onSaved?.(r.data);
        },
      });
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={meeting ? "Edit meeting" : "Schedule a meeting"}
      description={meeting ? "Attendees are notified of changes to the time or link." : "Invitees get a dashboard notification, a push notification, and an email with a calendar invite."}
      wide
      footer={
        <>
          {meeting?.seriesId && (
            <Select value={f.scope} onChange={(e) => set({ scope: e.target.value as "one" | "future" })} className="mr-auto h-8 w-auto text-xs">
              <option value="one">Only this meeting</option>
              <option value="future">This and following meetings</option>
            </Select>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.title.trim()} onClick={submit}>
            {meeting ? "Save changes" : `Schedule${f.repeat !== "none" ? ` ${f.repeatCount} meetings` : ""}`}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-[1fr_1fr_120px]">
        <Field label="Title" className="sm:col-span-3">
          <input autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" placeholder="e.g. Weekly ROV sync" />
        </Field>
        <Field label="Starts" className="sm:col-span-2">
          <input type="datetime-local" value={f.start} onChange={(e) => set({ start: e.target.value })} className="input" />
        </Field>
        <Field label="Length">
          <Select value={f.duration} onChange={(e) => set({ duration: e.target.value })}>
            {[15, 30, 45, 60, 90, 120, 180].map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} min` : `${m / 60} h`}
              </option>
            ))}
            {![15, 30, 45, 60, 90, 120, 180].includes(Number(f.duration)) && <option value={f.duration}>{f.duration} min</option>}
          </Select>
        </Field>

        <div className="sm:col-span-3">
          <span className="label">Video link</span>
          <div className="flex gap-2">
            <input value={f.meetingUrl} onChange={(e) => set({ meetingUrl: e.target.value })} className="input" placeholder="Paste a Google Meet, Zoom or Teams link" />
            <a href="https://meet.google.com/new" target="_blank" rel="noreferrer">
              <Button type="button" className="h-8">
                <ExternalLink />
                New Meet
              </Button>
            </a>
          </div>
          <p className="mt-1 text-xs text-subtle">{service ? `${service} link · attendees get a Join button` : "“New Meet” opens Google Meet in a new tab. Copy the link it gives you and paste it here."}</p>
        </div>
        <Field label="Location (optional)" className="sm:col-span-3">
          <input value={f.location} onChange={(e) => set({ location: e.target.value })} className="input" placeholder="Lab, school name, factory site… leave empty if online only" />
        </Field>

        <div className="sm:col-span-3">
          <span className="label">Who should attend · {f.attendees.length + 1} including you</span>
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 text-[12.5px]">
              <Avatar id={me.id} name={me.name} size={16} />
              {me.name.split(" ")[0]} <span className="text-subtle">organizer</span>
            </span>
            {f.attendees.map((a) => {
              const p = activePeople.find((x) => x.id === a.userId);
              return (
                <span key={a.userId} className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border pl-1.5 pr-1 text-[12.5px]", a.optional ? "border-dashed border-line-strong text-muted" : "border-line bg-surface")}>
                  <Avatar id={a.userId} name={p?.name ?? "?"} size={16} />
                  {p?.name ?? "Former member"}
                  <button
                    type="button"
                    onClick={() => set({ attendees: f.attendees.map((x) => (x.userId === a.userId ? { ...x, optional: !x.optional } : x)) })}
                    className="rounded px-1 text-[11px] text-subtle hover:bg-surface-2 hover:text-fg"
                    title="Toggle optional"
                  >
                    {a.optional ? "optional" : "required"}
                  </button>
                  <button type="button" aria-label="Remove" onClick={() => set({ attendees: f.attendees.filter((x) => x.userId !== a.userId) })} className="rounded p-0.5 text-subtle hover:bg-surface-2 hover:text-fg">
                    <X className="size-3" />
                  </button>
                </span>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Picker
              options={activePeople.filter((p) => p.id !== me.id && !f.attendees.some((a) => a.userId === p.id)).map((p) => ({ value: p.id, label: p.name, hint: p.title ?? undefined, icon: <Avatar id={p.id} name={p.name} size={16} /> }))}
              value={null}
              placeholder="Add a person…"
              onChange={(v) => typeof v === "string" && addPeople([v])}
              trigger={<Chip>Add person</Chip>}
            />
            <Picker
              options={groups.map((g, i) => ({ value: String(i), label: g.label, hint: String(g.ids.length), icon: <Users className="size-3.5 text-muted" /> }))}
              value={null}
              placeholder="Add a whole group…"
              onChange={(v) => typeof v === "string" && addPeople(groups[Number(v)].ids)}
              trigger={
                <Chip>
                  <Users />
                  Add a group
                </Chip>
              }
            />
            {f.attendees.length > 0 && (
              <button type="button" className="text-xs text-muted hover:text-fg" onClick={() => set({ attendees: [] })}>
                Clear
              </button>
            )}
          </div>
        </div>

        <Field label="Agenda" className="sm:col-span-3">
          <textarea rows={4} value={f.agenda} onChange={(e) => set({ agenda: e.target.value })} className="input" placeholder={"- Progress since last week\n- Blockers\n- Decisions needed"} />
        </Field>

        <div className="sm:col-span-3">
          <span className="label">Reminders (dashboard, push and email)</span>
          <div className="flex flex-wrap gap-1.5">
            {REMINDER_OPTIONS.map((r) => {
              const on = f.reminders.includes(r.min);
              return (
                <Chip key={r.min} active={on} onClick={() => set({ reminders: on ? f.reminders.filter((x) => x !== r.min) : [...f.reminders, r.min] })}>
                  {r.label}
                </Chip>
              );
            })}
          </div>
        </div>
        <div className="sm:col-span-3">
          <Toggle checked={f.emailAttendees} onChange={(emailAttendees) => set({ emailAttendees })} label="Email the invite and reminders (adds it to their calendar)" />
        </div>

        {!meeting && (
          <>
            <Field label="Repeats">
              <Select value={f.repeat} onChange={(e) => set({ repeat: e.target.value as typeof f.repeat })}>
                <option value="none">Doesn&apos;t repeat</option>
                <option value="weekly">Every week</option>
                <option value="biweekly">Every 2 weeks</option>
                <option value="monthly">Every month</option>
              </Select>
            </Field>
            {f.repeat !== "none" ? (
              <Field label="Number of meetings">
                <input type="number" min={2} max={52} value={f.repeatCount} onChange={(e) => set({ repeatCount: e.target.value })} className="input tabular" />
              </Field>
            ) : (
              <div />
            )}
            <div />
          </>
        )}
        <Field label="Part of">
          <Select value={f.division} onChange={(e) => set({ division: e.target.value as Division | "", subteamId: "" })}>
            <option value="">All of Overflow</option>
            {DIVISIONS.filter((d) => d.id !== "general").map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unit">
          <Select value={f.subteamId} onChange={(e) => set({ subteamId: e.target.value })}>
            <option value="">—</option>
            {dir.teams
              .filter((t) => !f.division || t.division === f.division)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Project">
          <Select value={f.projectId} onChange={(e) => set({ projectId: e.target.value })}>
            <option value="">—</option>
            {dir.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}

export function RsvpSummary({ attendees }: { attendees: MeetingRow["attendees"] }) {
  const c = (k: string) => attendees.filter((a) => a.rsvp === k).length;
  return (
    <span className="flex items-center gap-2 text-xs text-muted">
      <span className="flex items-center gap-1">
        <Dot color="var(--ok)" />
        {c("yes")}
      </span>
      {c("maybe") > 0 && (
        <span className="flex items-center gap-1">
          <Dot color="var(--warn)" />
          {c("maybe")}
        </span>
      )}
      {c("no") > 0 && (
        <span className="flex items-center gap-1">
          <Dot color="var(--bad)" />
          {c("no")}
        </span>
      )}
      {c("pending") > 0 && <span className="text-subtle">{c("pending")} waiting</span>}
    </span>
  );
}
