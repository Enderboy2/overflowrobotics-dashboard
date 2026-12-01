"use client";

import * as React from "react";
import { format, parseISO } from "date-fns";
import { Camera, Plus, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Chip, Dot, Empty, Picker, useAction } from "@/components/ui";
import { setEventCoverage } from "@/lib/actions/misc";
import { updateSession } from "@/lib/actions/tis";
import { DIVISIONS, divisionColor } from "@/lib/meta";
import { cn } from "@/lib/utils";

type Item = { kind: "event" | "session"; id: string; title: string; date: string; allDay: boolean; where: string | null; division: string | null; needsCoverage: boolean; media: { userId: string; role: string | null }[] };

export function CoverageClient({ items, canAssign }: { items: Item[]; canAssign: boolean }) {
  const { me, dir, person, activePeople } = useApp();
  const { run } = useAction();
  const [filter, setFilter] = React.useState<"needs" | "mine" | "all">(canAssign ? "needs" : "mine");
  const mediaUnit = dir.teams.filter((t) => t.division === "shared").map((t) => t.id);
  const mediaPeople = activePeople.filter((p) => dir.memberships.some((m) => m.userId === p.id && mediaUnit.includes(m.subteamId)));
  const options = [...mediaPeople, ...activePeople.filter((p) => !mediaPeople.some((m) => m.id === p.id))];
  const list = items.filter((i) => (filter === "needs" ? i.needsCoverage && !i.media.length : filter === "mine" ? i.media.some((m) => m.userId === me.id) : true));
  const save = (i: Item, media: { userId: string; role: string | null }[]) =>
    i.kind === "event" ? run(() => setEventCoverage(i.id, media, i.needsCoverage || media.length > 0)) : run(() => updateSession(i.id, { staff: media.map((m) => ({ userId: m.userId, role: "media" as const })), needsCoverage: true }));
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-5 md:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {canAssign && (
          <Chip active={filter === "needs"} onClick={() => setFilter("needs")}>
            Needs someone <span className="tabular text-subtle">{items.filter((i) => i.needsCoverage && !i.media.length).length}</span>
          </Chip>
        )}
        <Chip active={filter === "mine"} onClick={() => setFilter("mine")}>
          I&apos;m covering
        </Chip>
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>
          Everything upcoming
        </Chip>
      </div>
      {!list.length ? (
        <Empty icon={<Camera />} title={filter === "needs" ? "Everything is covered" : "Nothing here"}>
          Events and TIS sessions marked “needs media coverage” show up here for the media head to assign.
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          {list.map((i) => (
            <div key={i.kind + i.id} className="flex flex-wrap items-center gap-3 border-b border-line/70 px-4 py-3 last:border-0">
              <div className="w-12 shrink-0 text-center">
                <div className="text-[10px] uppercase text-muted">{format(parseISO(i.date), "EEE")}</div>
                <div className="text-[15px] font-semibold leading-tight">{format(parseISO(i.date), "d")}</div>
                <div className="text-[10px] text-subtle">{format(parseISO(i.date), "MMM")}</div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[13px] font-medium">
                  <Dot color={divisionColor(i.division ?? "general")} />
                  <span className="truncate">{i.title}</span>
                  {i.needsCoverage && !i.media.length && <Badge tone="amber">Needs coverage</Badge>}
                </div>
                <div className="pl-4 text-xs text-muted">{[DIVISIONS.find((d) => d.id === i.division)?.label ?? "All of Overflow", !i.allDay && format(parseISO(i.date), "HH:mm"), i.where].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {i.media.map((m) => (
                  <span key={m.userId} className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border border-line pl-1.5 pr-1 text-[12.5px]", m.userId === me.id && "border-accent/40 bg-accent-soft")}>
                    <Avatar id={m.userId} name={person(m.userId)?.name ?? "?"} size={16} />
                    {person(m.userId)?.name.split(" ")[0]}
                    {canAssign && (
                      <button aria-label="Remove" onClick={() => save(i, i.media.filter((x) => x.userId !== m.userId))} className="rounded p-0.5 text-subtle hover:bg-surface-2 hover:text-fg">
                        <X className="size-3" />
                      </button>
                    )}
                  </span>
                ))}
                {canAssign && (
                  <Picker
                    options={options.filter((p) => !i.media.some((m) => m.userId === p.id)).map((p) => ({ value: p.id, label: p.name, hint: mediaPeople.some((m) => m.id === p.id) ? "Media" : undefined }))}
                    value={null}
                    align="end"
                    onChange={(v) => typeof v === "string" && save(i, [...i.media, { userId: v, role: null }])}
                    trigger={
                      <Chip>
                        <Plus />
                        Assign
                      </Chip>
                    }
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
