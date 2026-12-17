"use client";

import * as React from "react";
import { format, parseISO } from "date-fns";
import { Camera, Check, CircleHelp, Plus, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Chip, Dot, Empty, Picker, useAction } from "@/components/ui";
import { setEventCoverage } from "@/lib/actions/misc";
import { updateSession } from "@/lib/actions/tis";
import { setAvailability, setNeedsCoverage } from "@/lib/actions/availability";
import { DIVISIONS, divisionColor } from "@/lib/meta";
import { cn } from "@/lib/utils";

export type CoverageItem = {
  kind: "event" | "session";
  id: string;
  title: string;
  start: string;
  allDay: boolean;
  where: string | null;
  division: string | null;
  type: string;
  needsCoverage: boolean;
  assigned: string[];
  responses: { userId: string; status: "yes" | "no" | "maybe"; note: string | null }[];
};

type Filter = "needs" | "mine" | "covered" | "all";

export function CoverageClient({ items, canAssign, canRequest }: { items: CoverageItem[]; canAssign: boolean; canRequest: boolean }) {
  const { me, dir, activePeople } = useApp();
  const mediaUnits = dir.teams.filter((t) => t.division === "shared").map((t) => t.id);
  const inMedia = dir.memberships.some((m) => m.userId === me.id && mediaUnits.includes(m.subteamId));
  const open = (i: CoverageItem) => i.needsCoverage && !i.assigned.length;
  const [filter, setFilter] = React.useState<Filter>(canAssign ? "needs" : inMedia ? "needs" : "all");
  const list = items.filter((i) =>
    filter === "needs" ? open(i) : filter === "mine" ? i.assigned.includes(me.id) : filter === "covered" ? i.assigned.length > 0 : true,
  );
  const mediaPeople = activePeople.filter((p) => dir.memberships.some((m) => m.userId === p.id && mediaUnits.includes(m.subteamId)));
  const counts = { needs: items.filter(open).length, mine: items.filter((i) => i.assigned.includes(me.id)).length };
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-5 md:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <Chip active={filter === "needs"} onClick={() => setFilter("needs")}>
          Needs someone <span className="tabular text-subtle">{counts.needs}</span>
        </Chip>
        <Chip active={filter === "mine"} onClick={() => setFilter("mine")}>
          I&apos;m covering <span className="tabular text-subtle">{counts.mine}</span>
        </Chip>
        <Chip active={filter === "covered"} onClick={() => setFilter("covered")}>
          Covered
        </Chip>
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>
          Everything upcoming
        </Chip>
        <span className="ml-auto text-xs text-muted">
          {inMedia ? "Say which ones you can cover. The media head assigns from people who can." : "Leads can request coverage for any event or TIS session."}
        </span>
      </div>
      {!list.length ? (
        <Empty icon={<Camera />} title={filter === "needs" ? "Everything is covered" : filter === "mine" ? "You're not covering anything yet" : "Nothing here"}>
          Events and TIS sessions that need photos or video show up here. Leads can request coverage from “Everything upcoming”.
        </Empty>
      ) : (
        <div className="space-y-2">
          {list.map((i) => (
            <Row key={i.kind + i.id} i={i} canAssign={canAssign} canRequest={canRequest} inMedia={inMedia} mediaPeople={mediaPeople} />
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ i, canAssign, canRequest, inMedia, mediaPeople }: { i: CoverageItem; canAssign: boolean; canRequest: boolean; inMedia: boolean; mediaPeople: { id: string; name: string }[] }) {
  const { me, person, activePeople } = useApp();
  const { run, pending } = useAction();
  const d = parseISO(i.start);
  const mine = i.responses.find((r) => r.userId === me.id);
  const iAmAssigned = i.assigned.includes(me.id);
  const can = i.responses.filter((r) => r.status === "yes" && !i.assigned.includes(r.userId));
  const maybe = i.responses.filter((r) => r.status === "maybe" && !i.assigned.includes(r.userId));
  const cant = i.responses.filter((r) => r.status === "no");
  const assign = (ids: string[]) =>
    i.kind === "event"
      ? run(() => setEventCoverage(i.id, ids.map((userId) => ({ userId, role: null })), true), { success: "Coverage updated, people notified" })
      : run(() => updateSession(i.id, { staff: ids.map((userId) => ({ userId, role: "media" as const })), needsCoverage: true }), { success: "Coverage updated, people notified" });
  const respond = (status: "yes" | "no" | "maybe") => {
    const note = status === "no" ? prompt(iAmAssigned ? "You're assigned. Why can't you make it? (the media head is told)" : "Optional: why not?") : "";
    if (note === null) return;
    run(() => setAvailability({ kind: i.kind, itemId: i.id, purpose: "cover", status, note }), { success: status === "no" && iAmAssigned ? "You've been taken off. The media head was told." : "Saved" });
  };
  const status = i.assigned.length ? "covered" : i.needsCoverage ? "needs" : "none";
  // sorted for assigning: available first, then no answer, then unavailable
  const rank = (id: string) => {
    const r = i.responses.find((x) => x.userId === id);
    return r?.status === "yes" ? 0 : r?.status === "maybe" ? 1 : !r ? 2 : 3;
  };
  const pickable = [...mediaPeople, ...activePeople.filter((p) => !mediaPeople.some((m) => m.id === p.id))]
    .filter((p) => !i.assigned.includes(p.id))
    .sort((a, b) => rank(a.id) - rank(b.id));
  return (
    <div className={cn("rounded-lg border bg-surface", status === "needs" ? "border-warn/40" : "border-line")}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="w-12 shrink-0 text-center">
          <div className="text-[10px] uppercase text-muted">{format(d, "EEE")}</div>
          <div className="text-[15px] font-semibold leading-tight">{format(d, "d")}</div>
          <div className="text-[10px] text-subtle">{format(d, "MMM")}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[13.5px] font-medium">
            <Dot color={divisionColor(i.division ?? "general")} />
            <span className="truncate">{i.title}</span>
          </div>
          <div className="pl-4 text-xs text-muted">{[DIVISIONS.find((x) => x.id === i.division)?.label ?? "All of Overflow", !i.allDay && format(d, "HH:mm"), i.where].filter(Boolean).join(" · ")}</div>
        </div>
        {status === "needs" ? <Badge tone="amber">Needs coverage</Badge> : status === "covered" ? <Badge tone="green">Covered</Badge> : null}
        {canRequest && !i.assigned.length && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setNeedsCoverage(i.kind, i.id, !i.needsCoverage))}>
            {i.needsCoverage ? "No coverage needed" : "Request coverage"}
          </Button>
        )}
      </div>

      {(i.needsCoverage || i.assigned.length > 0 || i.responses.length > 0) && (
        <div className="space-y-2 border-t border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-24 shrink-0 text-xs text-muted">Covering</span>
            {i.assigned.map((id) => (
              <span key={id} className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border pl-1.5 pr-1 text-[12.5px]", id === me.id ? "border-accent/40 bg-accent-soft" : "border-line")}>
                <Avatar id={id} name={person(id)?.name ?? "?"} size={16} />
                {person(id)?.name}
                {canAssign && (
                  <button aria-label="Unassign" onClick={() => assign(i.assigned.filter((x) => x !== id))} className="rounded p-0.5 text-subtle hover:bg-surface-2 hover:text-fg">
                    <X className="size-3" />
                  </button>
                )}
              </span>
            ))}
            {!i.assigned.length && <span className="text-xs text-subtle">Nobody yet</span>}
            {canAssign && (
              <Picker
                options={pickable.map((p) => {
                  const r = i.responses.find((x) => x.userId === p.id);
                  return { value: p.id, label: p.name, hint: r?.status === "yes" ? "Can cover" : r?.status === "maybe" ? "Maybe" : r?.status === "no" ? "Can't" : mediaPeople.some((m) => m.id === p.id) ? "Media" : undefined, icon: <Avatar id={p.id} name={p.name} size={16} /> };
                })}
                value={null}
                align="end"
                onChange={(v) => typeof v === "string" && assign([...i.assigned, v])}
                trigger={
                  <Chip>
                    <Plus />
                    Assign
                  </Chip>
                }
              />
            )}
          </div>
          {(can.length > 0 || maybe.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-24 shrink-0 text-xs text-muted">Can cover</span>
              {[...can, ...maybe].map((r) => (
                <button
                  key={r.userId}
                  disabled={!canAssign}
                  onClick={() => assign([...i.assigned, r.userId])}
                  title={canAssign ? `Assign ${person(r.userId)?.name}${r.note ? ` · ${r.note}` : ""}` : (r.note ?? "")}
                  className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-1.5 text-[12.5px]", r.status === "yes" ? "border-ok/40 text-fg" : "border-warn/40 text-muted", canAssign && "hover:bg-surface-2")}
                >
                  <Avatar id={r.userId} name={person(r.userId)?.name ?? "?"} size={16} />
                  {person(r.userId)?.name.split(" ")[0]}
                  {r.status === "maybe" && <span className="text-[11px] text-warn">maybe</span>}
                  {canAssign && <Plus className="size-3 text-subtle" />}
                </button>
              ))}
            </div>
          )}
          {cant.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-24 shrink-0 text-xs text-muted">Can&apos;t</span>
              {cant.map((r) => (
                <span key={r.userId} title={r.note ?? ""} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-1.5 text-[12.5px] text-muted line-through decoration-subtle">
                  <Avatar id={r.userId} name={person(r.userId)?.name ?? "?"} size={16} />
                  {person(r.userId)?.name.split(" ")[0]}
                  {r.note && <span className="max-w-[160px] truncate text-[11px] no-underline">“{r.note}”</span>}
                </span>
              ))}
            </div>
          )}
          {(inMedia || iAmAssigned) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="w-24 shrink-0 text-xs font-medium">{iAmAssigned ? "You're covering" : "Can you cover?"}</span>
              {iAmAssigned ? (
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => respond("no")}>
                  <X />
                  I can&apos;t make it anymore
                </Button>
              ) : (
                <div className="flex rounded-md border border-line bg-surface p-0.5">
                  {(
                    [
                      ["yes", "I can", <Check key="y" />],
                      ["maybe", "Maybe", <CircleHelp key="m" />],
                      ["no", "Can't", <X key="n" />],
                    ] as const
                  ).map(([k, label, icon]) => (
                    <button
                      key={k}
                      disabled={pending}
                      onClick={() => respond(k)}
                      className={cn(
                        "flex h-6 items-center gap-1 rounded px-2.5 text-[12.5px] [&_svg]:size-3.5",
                        mine?.status === k ? (k === "yes" ? "bg-ok/15 font-medium text-ok" : k === "maybe" ? "bg-warn/15 font-medium text-warn" : "bg-bad/10 font-medium text-bad") : "text-muted hover:text-fg",
                      )}
                    >
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
