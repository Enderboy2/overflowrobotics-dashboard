"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { Check, Cpu, Lightbulb, ListChecks, Pencil, Plus, Receipt, StickyNote, ThumbsUp, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Card, Empty, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, PageHeader, Stat, useAction } from "@/components/ui";
import { DeviceDialog, IdeaDialog, IndustryProjectDialog, NoteDialog, useIndustry } from "@/components/industry";
import { ReceivableDialog, ReceiveDialog, type Receivable } from "@/components/finance-forms";
import { TaskWorkspace } from "@/components/workspace";
import { RichText } from "@/components/task-detail";
import { deleteIdea, deleteNote, ideaToTask, setIdeaStatus, setProjectPhase, toggleVote } from "@/lib/actions/industry";
import { DEVICE_STATUSES, IDEA_STATUSES, NOTE_KINDS, RECEIVABLE_STATUSES, REQUEST_STATUSES, isClosed } from "@/lib/meta";
import { isFinance, managesDivision } from "@/lib/perm";
import { cn, daysUntil, longDate, money, shortDate } from "@/lib/utils";
import type { TaskRow } from "@/lib/data";

type Tab = "overview" | "brainstorm" | "tasks" | "notes" | "devices" | "money";

export function ProjectWorkspace({ id, tasks, requests }: { id: string; tasks: TaskRow[]; requests: { id: string; number: number; title: string; status: string; total: number }[] }) {
  const ind = useIndustry();
  const { me, person, settings, dir } = useApp();
  const { run } = useAction();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const tab = (sp.get("tab") as Tab) ?? "overview";
  const setTab = (t: Tab) => router.replace(`${path}?tab=${t}`, { scroll: false });
  const [dialog, setDialog] = React.useState<null | { kind: "edit" } | { kind: "idea"; id?: string } | { kind: "note"; id?: string } | { kind: "device"; id?: string } | { kind: "recv"; id?: string } | { kind: "receive"; id: string }>(null);
  const p = ind.projects.find((x) => x.id === id);
  if (!p) return <Empty title="Project not found" />;
  const canEdit = ind.canEdit(p);
  const seesMoney = isFinance(me) || managesDivision(me, "industry") || me.memberships.some((m) => m.division === "industry");
  const client = ind.client(p.clientId);
  const ideas = ind.ideas.filter((i) => i.projectId === id);
  const notes = ind.notes.filter((n) => n.projectId === id);
  const devices = ind.devices.filter((d) => d.projectId === id);
  const milestones = ind.receivables.filter((r) => r.projectId === id);
  const txs = ind.txs.filter((t) => t.projectId === id);
  const myTasks = tasks.filter((t) => t.projectId === id && t.status !== "cancelled");
  const received = milestones.filter((r) => r.status === "received").reduce((a, r) => a + r.amount, 0);
  const expected = milestones.filter((r) => r.status === "expected" || r.status === "invoiced").reduce((a, r) => a + r.amount, 0);
  const spent = txs.filter((t) => t.type === "expense").reduce((a, t) => a + t.amount, 0);
  const fmt = (n: number) => money(n, settings.currency, { compact: true });
  const phaseIdx = ind.phases.findIndex((ph) => ph.id === p.phaseId);
  const industryUnit = dir.teams.find((t) => t.division === "industry");
  const score = (i: (typeof ideas)[number]) => (i.feasibility ?? 0) * (i.impact ?? 0);

  const tabs: [Tab, string, number?][] = [
    ["overview", "Overview"],
    ["brainstorm", "Brainstorm", ideas.length],
    ["tasks", "Tasks", myTasks.filter((t) => !isClosed(t.status)).length],
    ["notes", "Notes & visits", notes.length],
    ["devices", "Devices", devices.length],
    ...(seesMoney ? ([["money", "Money", milestones.length]] as [Tab, string, number][]) : []),
  ];

  return (
    <>
      <PageHeader title={p.name} crumbs={[{ label: "Industry", href: "/industry" }]}>
        {canEdit && (
          <Button size="sm" onClick={() => setDialog({ kind: "edit" })}>
            <Pencil />
            Edit
          </Button>
        )}
      </PageHeader>
      <div className="border-b border-line px-4 pb-0 pt-4 md:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
          {client && <span className="font-medium text-fg">{client.name}</span>}
          {client?.sector && <span>{client.sector}</span>}
          {p.leadId && (
            <span className="flex items-center gap-1.5">
              <Avatar id={p.leadId} name={person(p.leadId)?.name ?? "?"} size={16} />
              {person(p.leadId)?.name}
            </span>
          )}
          {p.targetDate && <span className={cn(daysUntil(p.targetDate) < 0 && p.status !== "done" && "text-bad")}>Handover {longDate(p.targetDate)}</span>}
          {p.status === "on_hold" && <Badge tone="amber">On hold</Badge>}
        </div>
        <ol className="mt-4 flex overflow-x-auto pb-4">
          {ind.phases
            .filter((ph) => !ph.closed || ph.id === p.phaseId)
            .map((ph, i, arr) => {
              const idx = ind.phases.findIndex((x) => x.id === ph.id);
              const reached = idx <= phaseIdx;
              const current = ph.id === p.phaseId;
              return (
                <li key={ph.id} className="flex min-w-[96px] flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <span className={cn("h-0.5 flex-1", i === 0 ? "bg-transparent" : reached ? "" : "bg-line")} style={{ background: i && reached ? ph.color : undefined }} />
                    <button
                      disabled={!canEdit || current}
                      onClick={() => run(() => setProjectPhase(p.id, ph.id), { success: `Moved to ${ph.name}` })}
                      title={canEdit ? `Move to ${ph.name}` : ph.name}
                      className={cn("flex size-5 items-center justify-center rounded-full border-2 transition-transform enabled:hover:scale-110", current ? "ring-4 ring-offset-0" : "")}
                      style={{ borderColor: reached ? ph.color : "var(--line-strong)", background: reached ? ph.color : "var(--surface)", ["--tw-ring-color" as string]: `color-mix(in srgb, ${ph.color} 25%, transparent)` }}
                    >
                      {reached && !current && <Check className="size-3 text-white" />}
                    </button>
                    <span className={cn("h-0.5 flex-1", i === arr.length - 1 ? "bg-transparent" : idx < phaseIdx ? "" : "bg-line")} style={{ background: i < arr.length - 1 && idx < phaseIdx ? arr[i + 1].color : undefined }} />
                  </div>
                  <span className={cn("mt-1.5 text-center text-[11.5px]", current ? "font-semibold" : reached ? "text-fg" : "text-subtle")}>{ph.name}</span>
                </li>
              );
            })}
        </ol>
        <nav className="-mb-px flex gap-1 overflow-x-auto">
          {tabs.map(([tid, label, n]) => (
            <button
              key={tid}
              onClick={() => setTab(tid)}
              className={cn("relative flex h-10 items-center gap-1.5 whitespace-nowrap px-2 text-[13px]", tab === tid ? "font-medium after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full after:bg-fg" : "text-muted hover:text-fg")}
            >
              {label}
              {!!n && <span className="tabular rounded bg-surface-3 px-1 text-[11px] text-muted">{n}</span>}
            </button>
          ))}
        </nav>
      </div>

      {tab === "overview" && (
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 md:px-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Tasks done" value={`${myTasks.filter((t) => t.status === "done").length}/${myTasks.length}`} sub={`${myTasks.filter((t) => !isClosed(t.status) && t.dueDate && daysUntil(t.dueDate) < 0).length} overdue`} />
            {seesMoney ? (
              <>
                <Stat label="Contract" value={p.contractValue ? fmt(p.contractValue) : "—"} sub={`${fmt(received)} received`} />
                <Stat label="Still expected" value={fmt(expected)} tone={expected ? "warn" : undefined} />
                <Stat label="Margin so far" value={fmt(received - spent)} sub={`${fmt(spent)} spent${p.budget ? ` of ${fmt(p.budget)} budget` : ""}`} tone={received - spent < 0 ? "bad" : undefined} />
              </>
            ) : (
              <>
                <Stat label="Ideas" value={ideas.length} />
                <Stat label="Devices" value={devices.length} />
                <Stat label="Notes" value={notes.length} />
              </>
            )}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="The problem">
              <div className="p-4 text-[13.5px]">{p.problem ? <RichText text={p.problem} /> : <span className="text-subtle">Not written yet.</span>}</div>
            </Card>
            <Card title="Scope / solution">
              <div className="p-4 text-[13.5px]">{p.description ? <RichText text={p.description} /> : <span className="text-subtle">Not written yet.</span>}</div>
            </Card>
            <Card title="Latest notes" action={<button className="text-xs text-muted hover:text-fg" onClick={() => setTab("notes")}>All</button>}>
              {notes.slice(0, 4).map((n) => (
                <div key={n.id} className="border-b border-line/70 px-4 py-2.5 last:border-0">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    <Badge>{NOTE_KINDS.find((k) => k.id === n.kind)?.label}</Badge>
                    {n.title}
                    <span className="ml-auto text-xs font-normal text-subtle">{shortDate(n.date)}</span>
                  </div>
                </div>
              ))}
              {!notes.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">No notes yet.</p>}
            </Card>
            {seesMoney && (
              <Card title="Payments" action={<button className="text-xs text-muted hover:text-fg" onClick={() => setTab("money")}>Details</button>}>
                {milestones.map((r) => (
                  <MilestoneRow key={r.id} r={r} onOpen={() => setDialog({ kind: "recv", id: r.id })} />
                ))}
                {!milestones.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">No payment milestones yet.</p>}
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "brainstorm" && (
        <div className="mx-auto w-full max-w-6xl px-4 py-5 md:px-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-[13px] text-muted">Score each idea on feasibility and impact, vote, then turn the winner into tasks.</p>
            <Button size="sm" variant="primary" onClick={() => setDialog({ kind: "idea" })}>
              <Plus />
              Add idea
            </Button>
          </div>
          {!ideas.length ? (
            <Empty icon={<Lightbulb />} title="No ideas yet">
              Everyone on Industry can add ideas and vote.
            </Empty>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {[...ideas]
                .sort((a, b) => Number(b.status === "selected") - Number(a.status === "selected") || Number(a.status === "rejected") - Number(b.status === "rejected") || b.voters.length - a.voters.length || score(b) - score(a))
                .map((i) => {
                  const st = IDEA_STATUSES.find((x) => x.id === i.status)!;
                  const voted = i.voters.includes(me.id);
                  return (
                    <div key={i.id} className={cn("flex flex-col rounded-lg border bg-surface p-4", i.status === "selected" ? "border-ok/50" : "border-line", i.status === "rejected" && "opacity-60")}>
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1 text-[13.5px] font-semibold leading-snug">{i.title}</div>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      {i.description && <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap text-[13px] text-muted">{i.description}</p>}
                      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        <dt className="text-muted">Feasibility</dt>
                        <dd className="tabular">{i.feasibility ? `${i.feasibility}/5` : "—"}</dd>
                        <dt className="text-muted">Impact</dt>
                        <dd className="tabular">{i.impact ? `${i.impact}/5` : "—"}</dd>
                        <dt className="text-muted">Cost</dt>
                        <dd className="tabular">{i.costEstimate ? money(i.costEstimate, settings.currency) : "—"}</dd>
                        <dt className="text-muted">Effort</dt>
                        <dd className="tabular">{i.effortDays ? `${i.effortDays} days` : "—"}</dd>
                      </dl>
                      <div className="mt-auto flex items-center gap-1.5 pt-3">
                        <button
                          onClick={() => run(() => toggleVote(i.id))}
                          className={cn("flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs", voted ? "border-fg bg-fg text-bg" : "border-line text-muted hover:text-fg")}
                          title={i.voters.map((v) => person(v)?.name).join(", ")}
                        >
                          <ThumbsUp className="size-3.5" />
                          {i.voters.length}
                        </button>
                        <span className="flex -space-x-1">
                          {i.voters.slice(0, 4).map((v) => (
                            <Avatar key={v} id={v} name={person(v)?.name ?? "?"} size={16} />
                          ))}
                        </span>
                        <span className="ml-auto text-[11px] text-subtle">{person(i.createdBy)?.name.split(" ")[0]}</span>
                        <Menu>
                          <MenuTrigger asChild>
                            <IconButton label="Idea actions">
                              <Pencil />
                            </IconButton>
                          </MenuTrigger>
                          <MenuContent align="end">
                            {(i.createdBy === me.id || ind.isManager) && <MenuItem onSelect={() => setDialog({ kind: "idea", id: i.id })}>Edit</MenuItem>}
                            {canEdit && (
                              <>
                                <MenuItem onSelect={() => run(() => setIdeaStatus(i.id, "shortlisted"))}>Shortlist</MenuItem>
                                <MenuItem onSelect={() => run(() => setIdeaStatus(i.id, "selected"))}>Select</MenuItem>
                                <MenuItem onSelect={() => run(() => setIdeaStatus(i.id, "rejected"))}>Reject</MenuItem>
                                <MenuItem onSelect={() => run(() => setIdeaStatus(i.id, "open"))}>Reopen</MenuItem>
                                <MenuItem icon={<ListChecks />} onSelect={() => run(() => ideaToTask(i.id), { success: "Task created", then: (r) => r.ok && setTab("tasks") })}>
                                  Turn into a task
                                </MenuItem>
                              </>
                            )}
                            {(i.createdBy === me.id || ind.isManager) && (
                              <MenuItem danger icon={<Trash2 />} onSelect={() => confirm("Delete this idea?") && run(() => deleteIdea(i.id))}>
                                Delete
                              </MenuItem>
                            )}
                          </MenuContent>
                        </Menu>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {tab === "tasks" && <TaskWorkspace key={id} tasks={tasks} lock={{ project: [id] }} syncUrl={false} base={{ layout: "board", groupBy: "status", filters: { showClosed: true } }} createDefaults={{ projectId: id, subteamId: industryUnit?.id }} />}

      {tab === "notes" && (
        <div className="mx-auto w-full max-w-4xl px-4 py-5 md:px-6">
          <div className="mb-3 flex justify-end">
            <Button size="sm" variant="primary" onClick={() => setDialog({ kind: "note" })}>
              <Plus />
              Add note
            </Button>
          </div>
          {!notes.length ? (
            <Empty icon={<StickyNote />} title="No notes yet">
              Record site visits, client meetings, requirements and decisions so the whole team has the context.
            </Empty>
          ) : (
            <ol className="space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="rounded-lg border border-line bg-surface">
                  <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
                    <Badge tone={n.kind === "decision" ? "green" : n.kind === "requirement" ? "blue" : n.kind === "site_visit" ? "violet" : "gray"}>{NOTE_KINDS.find((k) => k.id === n.kind)?.label}</Badge>
                    <span className="text-[13px] font-medium">{n.title}</span>
                    <span className="ml-auto text-xs text-muted">
                      {format(parseISO(n.date), "MMM d, yyyy")} · {person(n.createdBy)?.name.split(" ")[0]}
                    </span>
                    {(n.createdBy === me.id || ind.isManager) && (
                      <>
                        <IconButton label="Edit" className="size-6" onClick={() => setDialog({ kind: "note", id: n.id })}>
                          <Pencil />
                        </IconButton>
                        <IconButton label="Delete" className="size-6" onClick={() => confirm("Delete this note?") && run(() => deleteNote(n.id))}>
                          <Trash2 />
                        </IconButton>
                      </>
                    )}
                  </div>
                  {n.body && (
                    <div className="px-4 py-3">
                      <RichText text={n.body} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {tab === "devices" && (
        <div className="mx-auto w-full max-w-5xl px-4 py-5 md:px-6">
          <div className="mb-3 flex justify-end">
            <Button size="sm" variant="primary" onClick={() => setDialog({ kind: "device" })}>
              <Plus />
              Add device
            </Button>
          </div>
          {!devices.length ? (
            <Empty icon={<Cpu />} title="No devices yet">
              List every node and gateway you install so maintenance visits are easy to plan.
            </Empty>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th className="px-4 py-2 font-normal">Device</th>
                    <th className="px-2 py-2 font-normal">Serial</th>
                    <th className="px-2 py-2 font-normal">Location</th>
                    <th className="px-2 py-2 font-normal">Status</th>
                    <th className="px-2 py-2 font-normal">Installed</th>
                    <th className="px-4 py-2 font-normal">Next service</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((d) => {
                    const st = DEVICE_STATUSES.find((x) => x.id === d.status)!;
                    return (
                      <tr key={d.id} onClick={() => setDialog({ kind: "device", id: d.id })} className="cursor-default border-b border-line/70 last:border-0 hover:bg-surface-2/60">
                        <td className="px-4 py-2.5">
                          <div className="font-medium">{d.name}</div>
                          <div className="text-xs text-muted">{d.kind}</div>
                        </td>
                        <td className="px-2 py-2.5 font-mono text-xs">{d.serial ?? "—"}</td>
                        <td className="px-2 py-2.5 text-muted">{d.location ?? "—"}</td>
                        <td className="px-2 py-2.5">
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </td>
                        <td className="px-2 py-2.5 text-xs text-muted">{d.installedOn ? shortDate(d.installedOn) : "—"}</td>
                        <td className={cn("px-4 py-2.5 text-xs", d.nextService && daysUntil(d.nextService) < 0 ? "text-bad" : "text-muted")}>{d.nextService ? shortDate(d.nextService) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "money" && seesMoney && (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-5 md:px-6">
          <Card
            title="Payment milestones"
            action={
              (isFinance(me) || managesDivision(me, "industry")) && (
                <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "recv" })}>
                  <Plus />
                  Add milestone
                </Button>
              )
            }
          >
            {milestones.map((r) => (
              <MilestoneRow key={r.id} r={r} onOpen={() => setDialog({ kind: "recv", id: r.id })} onReceive={isFinance(me) && r.status !== "received" && r.status !== "cancelled" ? () => setDialog({ kind: "receive", id: r.id }) : undefined} />
            ))}
            {!milestones.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">Split the contract into payments tied to phases (e.g. 30% at contract, 40% at prototype, 30% at handover).</p>}
            {p.contractValue ? (
              <div className="tabular flex justify-between border-t border-line px-4 py-2.5 text-xs text-muted">
                <span>Milestones total {money(milestones.filter((r) => r.status !== "cancelled").reduce((a, r) => a + r.amount, 0), settings.currency)}</span>
                <span>Contract {money(p.contractValue, settings.currency)}</span>
              </div>
            ) : null}
          </Card>
          <Card
            title="Spending"
            action={
              <Link href={`/finance/requests?new=1&project=${id}${industryUnit ? `&team=${industryUnit.id}` : ""}`}>
                <Button size="sm" variant="ghost">
                  <Receipt />
                  Request purchase
                </Button>
              </Link>
            }
          >
            {requests.map((r) => {
              const st = REQUEST_STATUSES.find((x) => x.id === r.status)!;
              return (
                <Link key={r.id} href={`/finance/requests?r=${r.number}`} className="flex items-center gap-2 border-b border-line/70 px-4 py-2.5 text-[13px] hover:bg-surface-2/60">
                  <span className="font-mono text-[11px] text-subtle">PR-{r.number}</span>
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <span className="tabular w-24 text-right text-xs">{money(r.total, settings.currency)}</span>
                </Link>
              );
            })}
            {txs.map((t) => (
              <div key={t.id} className="flex items-center gap-2 border-b border-line/70 px-4 py-2.5 text-[13px] last:border-0">
                <span className="min-w-0 flex-1 truncate">{t.description}</span>
                <span className="text-xs text-subtle">{shortDate(t.date)}</span>
                <span className={cn("tabular w-24 text-right text-xs", t.type === "income" && "text-ok")}>{money(t.type === "income" ? t.amount : -t.amount, settings.currency, { sign: true })}</span>
              </div>
            ))}
            {!txs.length && !requests.length && <p className="px-4 py-6 text-center text-[13px] text-subtle">Nothing spent yet.</p>}
          </Card>
        </div>
      )}

      {dialog?.kind === "edit" && <IndustryProjectDialog project={p} onClose={() => setDialog(null)} />}
      {dialog?.kind === "idea" && <IdeaDialog idea={ideas.find((i) => i.id === dialog.id)} projectId={id} onClose={() => setDialog(null)} />}
      {dialog?.kind === "note" && <NoteDialog note={notes.find((n) => n.id === dialog.id)} projectId={id} onClose={() => setDialog(null)} />}
      {dialog?.kind === "device" && <DeviceDialog device={devices.find((d) => d.id === dialog.id)} projectId={id} onClose={() => setDialog(null)} />}
      {dialog?.kind === "recv" && (
        <ReceivableDialog
          item={milestones.find((r) => r.id === dialog.id) as Receivable | undefined}
          defaults={{ division: "industry", projectId: id, phaseId: p.phaseId }}
          refs={{ schools: [], phases: ind.phases, sponsors: [] }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "receive" && <ReceiveDialog item={milestones.find((r) => r.id === dialog.id) as Receivable} accounts={ind.accounts} onClose={() => setDialog(null)} />}
    </>
  );
}

function MilestoneRow({ r, onOpen, onReceive }: { r: { id: string; title: string; amount: number; dueDate: string | null; status: string; phaseId: string | null; receivedAt: string | null }; onOpen: () => void; onReceive?: () => void }) {
  const ind = useIndustry();
  const { settings } = useApp();
  const st = RECEIVABLE_STATUSES.find((x) => x.id === r.status)!;
  const ph = ind.phase(r.phaseId);
  const late = r.dueDate && (r.status === "expected" || r.status === "invoiced") && daysUntil(r.dueDate) < 0;
  return (
    <div className="flex items-center gap-2 border-b border-line/70 px-4 py-2.5 text-[13px] last:border-0">
      <button onClick={onOpen} className="min-w-0 flex-1 truncate text-left hover:underline">
        {r.title}
      </button>
      {ph && (
        <span className="hidden items-center gap-1 text-xs text-muted sm:flex">
          <span className="size-1.5 rounded-full" style={{ background: ph.color }} />
          {ph.name}
        </span>
      )}
      <span className={cn("w-20 text-right text-xs", late ? "text-bad" : "text-subtle")}>{r.status === "received" && r.receivedAt ? `Paid ${shortDate(r.receivedAt)}` : r.dueDate ? shortDate(r.dueDate) : "—"}</span>
      <Badge tone={late ? "red" : st.tone}>{late ? "Overdue" : st.label}</Badge>
      <span className="tabular w-24 text-right">{money(r.amount, settings.currency)}</span>
      {onReceive && (
        <Button size="sm" onClick={onReceive}>
          Received
        </Button>
      )}
    </div>
  );
}
