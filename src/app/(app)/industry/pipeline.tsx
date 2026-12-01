"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Factory, List, Plus, Settings2, SquareKanban } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Empty, Progress, Stat, useAction, useToast } from "@/components/ui";
import { IndustryProjectDialog, PhasesDialog, useIndustry } from "@/components/industry";
import { setProjectPhase } from "@/lib/actions/industry";
import { cn, money, shortDate } from "@/lib/utils";

export function PipelineClient() {
  const ind = useIndustry();
  const { person, settings } = useApp();
  const { run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const [view, setView] = React.useState<"board" | "list">("board");
  const [dialog, setDialog] = React.useState<null | "new" | "phases">(null);
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [local, setLocal] = React.useState(ind.projects);
  React.useEffect(() => setLocal(ind.projects), [ind.projects]);
  const fmt = (n: number) => money(n, settings.currency, { compact: true });
  const recv = (pid: string) => ind.receivables.filter((r) => r.projectId === pid && r.status === "received").reduce((a, r) => a + r.amount, 0);
  const open = local.filter((p) => !ind.phase(p.phaseId)?.closed && p.status !== "done");
  const pipelineValue = open.reduce((a, p) => a + (p.contractValue ?? 0), 0);
  const outstanding = ind.receivables.filter((r) => r.status === "expected" || r.status === "invoiced").reduce((a, r) => a + r.amount, 0);
  const receivedAll = ind.receivables.filter((r) => r.status === "received").reduce((a, r) => a + r.amount, 0);
  const spent = ind.txs.filter((t) => t.type === "expense").reduce((a, t) => a + t.amount, 0);

  const Card = ({ p }: { p: (typeof local)[number] }) => {
    const c = ind.client(p.clientId);
    const got = recv(p.id);
    return (
      <Link
        href={`/industry/${p.id}`}
        draggable={ind.canEdit(p)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          setDrag(p.id);
        }}
        className={cn("block rounded-md border border-line bg-surface p-3 hover:border-line-strong", drag === p.id && "opacity-40")}
      >
        <div className="text-[13px] font-medium leading-snug">{p.name}</div>
        <div className="mt-0.5 truncate text-xs text-muted">{c?.name ?? "No client yet"}</div>
        {p.contractValue ? (
          <div className="mt-2">
            <Progress value={got / p.contractValue} color="var(--chart-1)" />
            <div className="tabular mt-1 text-[11px] text-muted">
              {fmt(got)} of {fmt(p.contractValue)}
            </div>
          </div>
        ) : null}
        <div className="mt-2 flex items-center gap-2 text-[11px] text-subtle">
          {p.targetDate && <span>Due {shortDate(p.targetDate)}</span>}
          {p.status === "on_hold" && <Badge tone="amber">On hold</Badge>}
          <span className="ml-auto">{p.leadId && <Avatar id={p.leadId} name={person(p.leadId)?.name ?? "?"} size={18} />}</span>
        </div>
      </Link>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-2 gap-3 px-4 pt-4 md:px-6 lg:grid-cols-4">
        <Stat label="Open projects" value={open.length} sub={`${local.length} total`} />
        <Stat label="Pipeline value" value={fmt(pipelineValue)} sub="Contract value of open projects" />
        <Stat label="Expected from clients" value={fmt(outstanding)} sub={`${fmt(receivedAll)} received so far`} />
        <Stat label="Spent on industry" value={fmt(spent)} />
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
        <div className="flex rounded-md border border-line bg-surface p-0.5">
          {(
            [
              ["board", <SquareKanban key="b" />, "Board"],
              ["list", <List key="l" />, "List"],
            ] as const
          ).map(([id, icon, label]) => (
            <button key={id} onClick={() => setView(id)} className={cn("flex h-6 items-center gap-1.5 rounded px-2 text-[12.5px] [&_svg]:size-3.5", view === id ? "bg-surface-3 font-medium" : "text-muted hover:text-fg")}>
              {icon}
              {label}
            </button>
          ))}
        </div>
        {ind.isManager && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setDialog("phases")}>
              <Settings2 />
              Edit phases
            </Button>
            <Button size="sm" variant="primary" className="ml-auto" onClick={() => setDialog("new")}>
              <Plus />
              New project
            </Button>
          </>
        )}
      </div>
      {!local.length ? (
        <Empty icon={<Factory />} title="No industry projects yet">
          Track each factory project from first contact through brainstorming, prototype, deployment and payment.
        </Empty>
      ) : view === "board" ? (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-6 md:px-6">
          {ind.phases.map((ph) => {
            const items = local.filter((p) => p.phaseId === ph.id);
            return (
              <div
                key={ph.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(ph.id);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  const p = local.find((x) => x.id === drag);
                  setDrag(null);
                  setOver(null);
                  if (!p || p.phaseId === ph.id) return;
                  if (!ind.canEdit(p)) return toast("Only the project lead or Industry leads can move this project.", "error");
                  setLocal((l) => l.map((x) => (x.id === p.id ? { ...x, phaseId: ph.id } : x)));
                  run(() => setProjectPhase(p.id, ph.id), { success: `Moved to ${ph.name}` });
                }}
                className={cn("flex w-64 shrink-0 flex-col rounded-lg bg-surface-2/60", over === ph.id && "bg-surface-3", ph.closed && "opacity-75")}
              >
                <div className="flex h-10 items-center gap-2 px-3 text-[13px] font-medium">
                  <span className="size-2 rounded-full" style={{ background: ph.color }} />
                  {ph.name}
                  <span className="font-normal text-subtle">{items.length}</span>
                  {items.some((p) => p.contractValue) && <span className="tabular ml-auto text-xs font-normal text-muted">{fmt(items.reduce((a, p) => a + (p.contractValue ?? 0), 0))}</span>}
                </div>
                <div className="flex min-h-[80px] flex-col gap-1.5 px-1.5 pb-2">
                  {items.map((p) => (
                    <Card key={p.id} p={p} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="px-4 pb-6 md:px-6">
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-4 py-2 font-normal">Project</th>
                  <th className="px-2 py-2 font-normal">Phase</th>
                  <th className="px-2 py-2 font-normal">Lead</th>
                  <th className="px-2 py-2 font-normal">Target</th>
                  <th className="px-2 py-2 text-right font-normal">Contract</th>
                  <th className="px-4 py-2 text-right font-normal">Received</th>
                </tr>
              </thead>
              <tbody>
                {local.map((p) => {
                  const ph = ind.phase(p.phaseId);
                  return (
                    <tr key={p.id} onClick={() => router.push(`/industry/${p.id}`)} className="cursor-default border-b border-line/70 last:border-0 hover:bg-surface-2/60">
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted">{ind.client(p.clientId)?.name ?? "—"}</div>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="flex items-center gap-1.5 text-muted">
                          <span className="size-2 rounded-full" style={{ background: ph?.color }} />
                          {ph?.name ?? "—"}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-muted">{person(p.leadId)?.name ?? "—"}</td>
                      <td className="px-2 py-2.5 text-xs text-muted">{p.targetDate ? shortDate(p.targetDate) : "—"}</td>
                      <td className="tabular px-2 py-2.5 text-right">{p.contractValue ? money(p.contractValue, settings.currency) : "—"}</td>
                      <td className="tabular px-4 py-2.5 text-right">{money(recv(p.id), settings.currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {dialog === "new" && <IndustryProjectDialog onClose={() => setDialog(null)} onSaved={(id) => router.push(`/industry/${id}`)} />}
      {dialog === "phases" && <PhasesDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
