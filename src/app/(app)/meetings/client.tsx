"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { format, isToday, isTomorrow, parseISO, startOfDay } from "date-fns";
import { CalendarPlus, Repeat, Video } from "lucide-react";
import { useApp } from "@/components/app-context";
import { AvatarStack, Badge, Button, Chip, Empty } from "@/components/ui";
import { JoinButton, MeetingDialog, RsvpSummary, meetingService } from "@/components/meetings";
import { cn } from "@/lib/utils";
import type { MeetingRow } from "@/lib/meetings-data";

const RSVP_LABEL = { yes: ["Going", "green"], maybe: ["Maybe", "amber"], no: ["Not going", "red"], pending: ["Not answered", "violet"] } as const;

export function MeetingsClient({ meetings }: { meetings: MeetingRow[] }) {
  const { me, person } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = React.useState<"upcoming" | "past">("upcoming");
  const [mine, setMine] = React.useState(true);
  const [creating, setCreating] = React.useState(sp.get("new") === "1");
  const now = Date.now();
  const end = (m: MeetingRow) => (m.endsAt ? parseISO(m.endsAt).getTime() : parseISO(m.startsAt).getTime() + 3600e3);
  const list = meetings
    .filter((m) => (tab === "upcoming" ? end(m) >= now : end(m) < now))
    .filter((m) => !mine || m.createdBy === me.id || m.attendees.some((a) => a.userId === me.id))
    .sort((a, b) => (tab === "upcoming" ? a.startsAt.localeCompare(b.startsAt) : b.startsAt.localeCompare(a.startsAt)));
  const pending = meetings.filter((m) => !m.cancelled && end(m) >= now && m.attendees.some((a) => a.userId === me.id && a.rsvp === "pending")).length;
  const days = new Map<string, MeetingRow[]>();
  for (const m of list) {
    const k = format(startOfDay(parseISO(m.startsAt)), "yyyy-MM-dd");
    days.set(k, [...(days.get(k) ?? []), m]);
  }
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-4 md:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-md border border-line bg-surface p-0.5">
          {(["upcoming", "past"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn("h-6 rounded px-2.5 text-[12.5px] capitalize", tab === t ? "bg-surface-3 font-medium" : "text-muted hover:text-fg")}>
              {t}
            </button>
          ))}
        </div>
        <Chip active={mine} onClick={() => setMine((v) => !v)}>
          Only mine
        </Chip>
        {pending > 0 && <span className="ml-1 text-[13px] text-[#6e56cf] dark:text-[#b197fc]">{pending} waiting for your answer</span>}
        <Button size="sm" variant="primary" className="ml-auto" onClick={() => setCreating(true)}>
          <CalendarPlus />
          Schedule meeting
        </Button>
      </div>
      {!list.length ? (
        <Empty icon={<Video />} title={tab === "upcoming" ? "No upcoming meetings" : "No past meetings"}>
          Schedule a meeting, paste its Google Meet link and pick who should attend. They&apos;ll be notified here, by push and by email, and reminded before it starts.
        </Empty>
      ) : (
        <div className="space-y-5">
          {[...days].map(([day, items]) => {
            const d = parseISO(day);
            return (
              <section key={day}>
                <div className="mb-1.5 text-xs font-medium text-muted">{isToday(d) ? "Today" : isTomorrow(d) ? "Tomorrow" : format(d, "EEEE, MMMM d")}</div>
                <div className="overflow-hidden rounded-lg border border-line bg-surface">
                  {items.map((m) => {
                    const my = m.attendees.find((a) => a.userId === me.id);
                    const people = m.attendees.map((a) => person(a.userId)).filter(Boolean) as { id: string; name: string }[];
                    const rs = my && m.createdBy !== me.id ? RSVP_LABEL[my.rsvp] : null;
                    return (
                      <div key={m.id} onClick={() => router.push(`/meetings/${m.id}`)} className="flex cursor-default items-start gap-3 border-b border-line/70 px-4 py-3 last:border-0 hover:bg-surface-2/60 sm:items-center">
                        <div className="w-14 shrink-0 sm:w-24">
                          <div className={cn("text-[13px] font-semibold tabular", m.cancelled && "text-muted line-through")}>{format(parseISO(m.startsAt), "HH:mm")}</div>
                          <div className="text-xs text-subtle">{m.endsAt ? `to ${format(parseISO(m.endsAt), "HH:mm")}` : ""}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={cn("flex items-center gap-2 text-[13.5px] font-medium", m.cancelled && "text-muted line-through")}>
                            <span className="truncate">{m.title}</span>
                            {m.seriesId && <Repeat className="size-3.5 shrink-0 text-subtle" aria-label="Repeats" />}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
                            {m.meetingUrl && <span>{meetingService(m.meetingUrl)}</span>}
                            {m.location && <span>{m.location}</span>}
                            <span>by {m.createdBy === me.id ? "you" : (person(m.createdBy)?.name ?? "—")}</span>
                            <RsvpSummary attendees={m.attendees} />
                          </div>
                          <div className="mt-2 flex items-center gap-2 sm:hidden">
                            {m.cancelled ? <Badge tone="red">Cancelled</Badge> : rs && <Badge tone={rs[1]}>{rs[0]}</Badge>}
                            <AvatarStack people={people} max={3} size={20} />
                            <span className="ml-auto">{tab === "upcoming" && <JoinButton m={m} size="sm" />}</span>
                          </div>
                        </div>
                        <div className="hidden shrink-0 items-center gap-3 sm:flex">
                          {m.cancelled ? <Badge tone="red">Cancelled</Badge> : rs && <Badge tone={rs[1]}>{rs[0]}</Badge>}
                          <AvatarStack people={people} max={4} size={20} />
                          {tab === "upcoming" && <JoinButton m={m} size="sm" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {creating && <MeetingDialog onClose={() => setCreating(false)} onSaved={(id) => router.push(`/meetings/${id}`)} />}
    </div>
  );
}
