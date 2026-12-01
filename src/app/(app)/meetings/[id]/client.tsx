"use client";

import * as React from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { Ban, Bell, CalendarPlus, Check, CircleHelp, Download, ListChecks, MapPin, Pencil, Repeat, Video, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Card, PageHeader, StatusIcon, useAction } from "@/components/ui";
import { JoinButton, MeetingDialog, RsvpSummary, meetingService } from "@/components/meetings";
import { useCreateTask } from "@/components/task-create";
import { RichText } from "@/components/task-detail";
import { cancelMeeting, markAttendance, nudgePending, rsvp, saveMinutes } from "@/lib/actions/meetings";
import { isExec, manages } from "@/lib/perm";
import { cn } from "@/lib/utils";
import type { MeetingRow } from "@/lib/meetings-data";
import type { TaskStatus } from "@/db/schema";

export function MeetingClient({ m, actionItems, gcal }: { m: MeetingRow; actionItems: { id: string; number: number; title: string; status: TaskStatus; subteamId: string }[]; gcal: string }) {
  const { me, person, project, taskKey, team } = useApp();
  const { run, pending } = useAction();
  const create = useCreateTask();
  const [editing, setEditing] = React.useState(false);
  const my = m.attendees.find((a) => a.userId === me.id);
  const organizer = m.createdBy === me.id || isExec(me) || (!!m.subteamId && manages(me, m.subteamId));
  const start = parseISO(m.startsAt);
  const end = m.endsAt ? parseISO(m.endsAt) : new Date(start.getTime() + 3600e3);
  const started = Date.now() >= start.getTime();
  const [note, setNote] = React.useState(my?.rsvpNote ?? "");
  const [minutes, setMinutes] = React.useState(m.minutes ?? "");
  const [editingMinutes, setEditingMinutes] = React.useState(false);
  const order = { yes: 0, maybe: 1, pending: 2, no: 3 } as const;
  const sorted = [...m.attendees].sort((a, b) => Number(b.userId === m.createdBy) - Number(a.userId === m.createdBy) || order[a.rsvp] - order[b.rsvp]);
  const canNotes = !!my || organizer;
  const cancel = () => {
    const scope = m.seriesId && confirm("This meeting repeats. Cancel all following meetings too? (OK = this and following, Cancel = only this one)") ? "future" : "one";
    const reason = prompt("Reason (sent to attendees, optional):");
    if (reason !== null) run(() => cancelMeeting(m.id, scope, reason), { success: "Meeting cancelled, attendees notified" });
  };
  return (
    <>
      <PageHeader title={m.title} crumbs={[{ label: "Meetings", href: "/meetings" }]}>
        {organizer && !m.cancelled && (
          <>
            <Button size="sm" variant="ghost" onClick={cancel}>
              <Ban />
              Cancel meeting
            </Button>
            <Button size="sm" onClick={() => setEditing(true)}>
              <Pencil />
              Edit
            </Button>
          </>
        )}
      </PageHeader>
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-5 md:px-6">
        {m.cancelled && <div className="rounded-lg border border-bad/30 bg-bad/5 px-4 py-3 text-[13px] font-medium text-bad">This meeting was cancelled.</div>}
        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="text-[15px] font-semibold">
              {format(start, "EEEE, MMMM d")} · {format(start, "HH:mm")}–{format(end, "HH:mm")}
              {m.seriesId && (
                <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-muted">
                  <Repeat className="size-3.5" />
                  Repeats
                </span>
              )}
            </div>
            {m.meetingUrl && (
              <div className="flex items-center gap-2 text-[13px]">
                <Video className="size-4 text-muted" />
                <a href={m.meetingUrl} target="_blank" rel="noreferrer" className="truncate text-info hover:underline">
                  {meetingService(m.meetingUrl)} · {m.meetingUrl.replace(/^https?:\/\//, "")}
                </a>
              </div>
            )}
            {m.location && (
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <MapPin className="size-4" />
                {m.location}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <span>Organized by {person(m.createdBy)?.name ?? "—"}</span>
              {m.subteamId && <span>{team(m.subteamId)?.name}</span>}
              {m.projectId && (
                <Link href={`/projects/${m.projectId}`} className="hover:text-fg">
                  {project(m.projectId)?.name}
                </Link>
              )}
              {m.reminders.length > 0 && (
                <span className="flex items-center gap-1">
                  <Bell className="size-3" />
                  Reminders {m.reminders.map((r) => (r >= 1440 ? `${r / 1440}d` : r >= 60 ? `${r / 60}h` : r === 0 ? "at start" : `${r}m`)).join(", ")}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <JoinButton m={m} />
            <a href={gcal} target="_blank" rel="noreferrer">
              <Button>
                <CalendarPlus />
                Google Calendar
              </Button>
            </a>
            <a href={`/api/meetings/${m.id}/ics`}>
              <Button>
                <Download />
                .ics
              </Button>
            </a>
          </div>
        </div>

        {my && m.createdBy !== me.id && !m.cancelled && !started && (
          <Card>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <span className="text-[13px] font-medium">Are you going?</span>
              <div className="flex rounded-md border border-line bg-surface p-0.5">
                {(
                  [
                    ["yes", "Going", <Check key="y" />],
                    ["maybe", "Maybe", <CircleHelp key="m" />],
                    ["no", "Can't go", <X key="n" />],
                  ] as const
                ).map(([k, label, icon]) => (
                  <button
                    key={k}
                    disabled={pending}
                    onClick={() => run(() => rsvp(m.id, k, note))}
                    className={cn(
                      "flex h-7 items-center gap-1.5 rounded px-3 text-[13px] [&_svg]:size-3.5",
                      my.rsvp === k ? (k === "yes" ? "bg-ok/15 font-medium text-ok" : k === "maybe" ? "bg-warn/15 font-medium text-warn" : "bg-bad/10 font-medium text-bad") : "text-muted hover:text-fg",
                    )}
                  >
                    {icon}
                    {label}
                  </button>
                ))}
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => my.rsvp !== "pending" && note !== (my.rsvpNote ?? "") && run(() => rsvp(m.id, my.rsvp as "yes" | "maybe" | "no", note))} placeholder="Note for the organizer (optional)" className="input h-7 max-w-xs flex-1" />
              {my.optional && <Badge>Optional for you</Badge>}
            </div>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-6">
            <Card title="Agenda">
              <div className="p-4">{m.agenda ? <RichText text={m.agenda} /> : <p className="text-[13px] text-subtle">No agenda yet.</p>}</div>
            </Card>
            <Card
              title="Meeting notes"
              action={
                canNotes &&
                !editingMinutes && (
                  <Button size="sm" variant="ghost" onClick={() => setEditingMinutes(true)}>
                    <Pencil />
                    {m.minutes ? "Edit" : "Write notes"}
                  </Button>
                )
              }
            >
              <div className="p-4">
                {editingMinutes ? (
                  <>
                    <textarea autoFocus rows={10} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="input" placeholder={"Decisions:\n- …\n\nNotes:\n- …"} />
                    <div className="mt-2 flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => (setMinutes(m.minutes ?? ""), setEditingMinutes(false))}>
                        Cancel
                      </Button>
                      <Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => saveMinutes(m.id, minutes), { success: "Notes saved", then: () => setEditingMinutes(false) })}>
                        Save notes
                      </Button>
                    </div>
                  </>
                ) : m.minutes ? (
                  <RichText text={m.minutes} />
                ) : (
                  <p className="text-[13px] text-subtle">Decisions and notes from the meeting go here, so people who missed it can catch up.</p>
                )}
              </div>
            </Card>
            <Card
              title="Action items"
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    create({
                      subteamId: m.subteamId ?? undefined,
                      projectId: m.projectId,
                      description: `From the meeting “${m.title}” on ${format(start, "MMM d")}: /meetings/${m.id}`,
                    })
                  }
                >
                  <ListChecks />
                  Add action item
                </Button>
              }
            >
              {actionItems.length ? (
                actionItems.map((t) => (
                  <Link key={t.id} href={`?task=${t.number}`} scroll={false} className="flex items-center gap-2 border-b border-line/70 px-4 py-2.5 text-[13px] last:border-0 hover:bg-surface-2/60">
                    <StatusIcon status={t.status} />
                    <span className="font-mono text-[11px] text-subtle">{taskKey(t)}</span>
                    <span className="truncate">{t.title}</span>
                  </Link>
                ))
              ) : (
                <p className="px-4 py-4 text-[13px] text-subtle">Turn decisions into tasks with owners and due dates. They link back to this meeting.</p>
              )}
            </Card>
          </div>

          <Card
            title={
              <span className="flex items-center gap-2">
                Attendees · {m.attendees.length}
                <RsvpSummary attendees={m.attendees} />
              </span>
            }
            action={
              organizer &&
              !m.cancelled &&
              !started &&
              m.attendees.some((a) => a.rsvp === "pending") && (
                <Button size="sm" variant="ghost" onClick={() => run(() => nudgePending(m.id), { success: "Reminded everyone who hasn't answered" })}>
                  <Bell />
                  Nudge
                </Button>
              )
            }
          >
            <div className="divide-y divide-line">
              {sorted.map((a) => {
                const p = person(a.userId);
                return (
                  <div key={a.userId} className="flex items-center gap-2.5 px-4 py-2">
                    <Avatar id={a.userId} name={p?.name ?? "?"} size={24} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px]">
                        {p?.name ?? "Former member"}
                        {a.userId === m.createdBy && <span className="ml-1.5 text-xs text-muted">organizer</span>}
                        {a.optional && <span className="ml-1.5 text-xs text-subtle">optional</span>}
                      </div>
                      {a.rsvpNote && <div className="truncate text-xs text-muted">“{a.rsvpNote}”</div>}
                    </div>
                    {started && organizer ? (
                      <label className="flex items-center gap-1.5 text-xs text-muted">
                        <input type="checkbox" checked={!!a.attended} onChange={(e) => run(() => markAttendance(m.id, [{ userId: a.userId, attended: e.target.checked }]))} className="accent-[var(--accent)]" />
                        Attended
                      </label>
                    ) : started && a.attended !== null ? (
                      <Badge tone={a.attended ? "green" : "gray"}>{a.attended ? "Attended" : "Absent"}</Badge>
                    ) : (
                      <Badge tone={a.rsvp === "yes" ? "green" : a.rsvp === "maybe" ? "amber" : a.rsvp === "no" ? "red" : "gray"}>{{ yes: "Going", maybe: "Maybe", no: "Not going", pending: "No answer" }[a.rsvp]}</Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
      {editing && <MeetingDialog meeting={m} onClose={() => setEditing(false)} />}
    </>
  );
}
