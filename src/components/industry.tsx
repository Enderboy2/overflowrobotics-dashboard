"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useApp } from "./app-context";
import { Button, Dialog, Field, IconButton, Select, useAction } from "./ui";
import { deleteClient, deleteDevice, deleteIndustryProject, saveClient, saveDevice, saveIdea, saveIndustryProject, saveNote, savePhases } from "@/lib/actions/industry";
import { NOTE_KINDS } from "@/lib/meta";
import { managesDivision } from "@/lib/perm";
import { todayISO } from "@/lib/utils";
import type { IndustryData } from "@/lib/industry-data";
import type { DeviceStatus, NoteKind, ProjectStatus } from "@/db/schema";

type Ctx = IndustryData & {
  client: (id: string | null | undefined) => IndustryData["clients"][number] | undefined;
  phase: (id: string | null | undefined) => IndustryData["phases"][number] | undefined;
  isManager: boolean;
  canEdit: (p: { leadId: string | null }) => boolean;
};
const C = React.createContext<Ctx | null>(null);
export const useIndustry = () => {
  const v = React.useContext(C);
  if (!v) throw new Error("useIndustry outside IndustryProvider");
  return v;
};

export function IndustryProvider({ data, children }: { data: IndustryData; children: React.ReactNode }) {
  const { me } = useApp();
  const value = React.useMemo<Ctx>(() => {
    const clients = new Map(data.clients.map((c) => [c.id, c]));
    const phases = new Map(data.phases.map((p) => [p.id, p]));
    const isManager = managesDivision(me, "industry");
    return {
      ...data,
      client: (id) => (id ? clients.get(id) : undefined),
      phase: (id) => (id ? phases.get(id) : undefined),
      isManager,
      canEdit: (p) => isManager || p.leadId === me.id,
    };
  }, [data, me]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

/* ───────── Project ───────── */

export function IndustryProjectDialog({ project, onClose, onSaved }: { project?: IndustryData["projects"][number]; onClose: () => void; onSaved?: (id: string) => void }) {
  const ind = useIndustry();
  const { activePeople, dir, settings, me } = useApp();
  const { run, pending } = useAction();
  const industryPeople = activePeople.filter((p) => dir.memberships.some((m) => m.userId === p.id && dir.teams.find((t) => t.id === m.subteamId)?.division === "industry"));
  const [f, setF] = React.useState({
    name: project?.name ?? "",
    clientId: project?.clientId ?? ind.clients[0]?.id ?? "",
    phaseId: project?.phaseId ?? ind.phases[0]?.id ?? "",
    leadId: project?.leadId ?? me.id,
    contractValue: project?.contractValue?.toString() ?? "",
    budget: project?.budget?.toString() ?? "",
    problem: project?.problem ?? "",
    description: project?.description ?? "",
    startDate: project?.startDate ?? todayISO(),
    targetDate: project?.targetDate ?? "",
    status: (project?.status ?? "active") as ProjectStatus,
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={project ? "Edit project" : "New industry project"}
      wide
      footer={
        <>
          {project && ind.isManager && (
            <Button variant="danger" className="mr-auto" onClick={() => confirm(`Delete ${project.name}, its ideas, notes, devices and expected payments?`) && run(() => deleteIndustryProject(project.id), { then: () => (location.href = "/industry") })}>
              Delete
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={pending || !f.name.trim()}
            onClick={() =>
              run(() => saveIndustryProject(project?.id ?? null, { ...f, contractValue: f.contractValue ? Number(f.contractValue) : null, budget: f.budget ? Number(f.budget) : null }), {
                success: "Project saved",
                then: (r) => {
                  if (!r.ok) return;
                  onClose();
                  onSaved?.(r.data);
                },
              })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Project name" className="sm:col-span-2">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" placeholder="e.g. Machine downtime monitor" />
        </Field>
        <Field label="Client">
          <Select value={f.clientId} onChange={(e) => set({ clientId: e.target.value })}>
            <option value="">No client yet</option>
            {ind.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Phase">
          <Select value={f.phaseId} onChange={(e) => set({ phaseId: e.target.value })}>
            {ind.phases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project lead">
          <Select value={f.leadId ?? ""} onChange={(e) => set({ leadId: e.target.value })}>
            <option value="">—</option>
            {(industryPeople.length ? industryPeople : activePeople).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => set({ status: e.target.value as ProjectStatus })}>
            <option value="planned">Planned</option>
            <option value="active">Active</option>
            <option value="on_hold">On hold</option>
            <option value="done">Completed / closed</option>
          </Select>
        </Field>
        <Field label={`Contract value (${settings.currency})`}>
          <input type="number" min={0} value={f.contractValue} onChange={(e) => set({ contractValue: e.target.value })} className="input tabular" placeholder="What the client pays" />
        </Field>
        <Field label={`Cost budget (${settings.currency})`}>
          <input type="number" min={0} value={f.budget} onChange={(e) => set({ budget: e.target.value })} className="input tabular" placeholder="What we plan to spend" />
        </Field>
        <Field label="Start">
          <input type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} className="input" />
        </Field>
        <Field label="Target handover">
          <input type="date" value={f.targetDate} onChange={(e) => set({ targetDate: e.target.value })} className="input" />
        </Field>
        <Field label="The client's problem" className="sm:col-span-2">
          <textarea rows={3} value={f.problem} onChange={(e) => set({ problem: e.target.value })} className="input" placeholder="What's going wrong for them, in their words" />
        </Field>
        <Field label="Scope / our solution" className="sm:col-span-2">
          <textarea rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} className="input" />
        </Field>
      </div>
    </Dialog>
  );
}

/* ───────── Clients ───────── */

export function ClientDialog({ client, onClose }: { client?: IndustryData["clients"][number]; onClose: () => void }) {
  const ind = useIndustry();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({
    name: client?.name ?? "",
    sector: client?.sector ?? "",
    address: client?.address ?? "",
    contactName: client?.contactName ?? "",
    contactRole: client?.contactRole ?? "",
    contactPhone: client?.contactPhone ?? "",
    contactEmail: client?.contactEmail ?? "",
    notes: client?.notes ?? "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={client ? client.name : "Add client"}
      wide
      footer={
        ind.isManager ? (
          <>
            {client && (
              <Button variant="danger" className="mr-auto" onClick={() => confirm("Delete this client? Their projects stay.") && run(() => deleteClient(client.id), { then: onClose })}>
                Delete
              </Button>
            )}
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={pending || !f.name.trim()} onClick={() => run(() => saveClient(client?.id ?? null, f), { success: "Saved", then: (r) => r.ok && onClose() })}>
              Save
            </Button>
          </>
        ) : undefined
      }
    >
      <fieldset disabled={!ind.isManager} className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Company">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" />
        </Field>
        <Field label="Sector">
          <input value={f.sector} onChange={(e) => set({ sector: e.target.value })} className="input" placeholder="Plastics, food, textiles…" />
        </Field>
        <Field label="Address / site" className="sm:col-span-2">
          <input value={f.address} onChange={(e) => set({ address: e.target.value })} className="input" />
        </Field>
        <Field label="Contact person">
          <input value={f.contactName} onChange={(e) => set({ contactName: e.target.value })} className="input" />
        </Field>
        <Field label="Their role">
          <input value={f.contactRole} onChange={(e) => set({ contactRole: e.target.value })} className="input" />
        </Field>
        <Field label="Phone">
          <input value={f.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} className="input" />
        </Field>
        <Field label="Email">
          <input type="email" value={f.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} className="input" />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <textarea rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} className="input" />
        </Field>
      </fieldset>
    </Dialog>
  );
}

/* ───────── Phases ───────── */

export function PhasesDialog({ onClose }: { onClose: () => void }) {
  const ind = useIndustry();
  const { run, pending } = useAction();
  const [rows, setRows] = React.useState(ind.phases.map((p) => ({ id: p.id as string | undefined, name: p.name, color: p.color, closed: p.closed })));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const n = [...rows];
    [n[i], n[j]] = [n[j], n[i]];
    setRows(n);
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Project phases"
      description="Rename, reorder, add or remove phases. Mark end states like “Lost” as closed."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending} onClick={() => run(() => savePhases(rows), { success: "Phases saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-1.5 pb-3">
        {rows.map((r, i) => {
          const used = r.id ? ind.projects.filter((p) => p.phaseId === r.id).length : 0;
          return (
            <div key={r.id ?? `new-${i}`} className="flex items-center gap-1.5">
              <input type="color" value={r.color} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} className="h-8 w-9 cursor-pointer rounded-md border border-line bg-surface" aria-label="Color" />
              <input value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="input flex-1" />
              <label className="flex items-center gap-1 whitespace-nowrap text-xs text-muted">
                <input type="checkbox" checked={r.closed} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, closed: e.target.checked } : x)))} className="accent-[var(--accent)]" />
                Closed
              </label>
              <IconButton label="Up" onClick={() => move(i, -1)} disabled={i === 0}>
                <ArrowUp />
              </IconButton>
              <IconButton label="Down" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>
                <ArrowDown />
              </IconButton>
              <IconButton label={used ? `${used} project(s) use this phase` : "Remove"} disabled={used > 0} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                <Trash2 />
              </IconButton>
            </div>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => setRows([...rows, { id: undefined, name: "New phase", color: "#8D8A86", closed: false }])}>
          <Plus />
          Add phase
        </Button>
      </div>
    </Dialog>
  );
}

/* ───────── Brainstorm / notes / devices ───────── */

function Score({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(value === n ? null : n)}
            className={`flex size-8 items-center justify-center rounded-md border text-[13px] ${value !== null && n <= value ? "border-fg bg-fg text-bg" : "border-line bg-surface text-muted hover:text-fg"}`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function IdeaDialog({ idea, projectId, onClose }: { idea?: IndustryData["ideas"][number]; projectId: string; onClose: () => void }) {
  const { settings } = useApp();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({
    title: idea?.title ?? "",
    description: idea?.description ?? "",
    feasibility: idea?.feasibility ?? null,
    impact: idea?.impact ?? null,
    costEstimate: idea?.costEstimate?.toString() ?? "",
    effortDays: idea?.effortDays?.toString() ?? "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={idea ? "Edit idea" : "New idea"}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={pending || !f.title.trim()}
            onClick={() =>
              run(() => saveIdea(idea?.id ?? null, { ...f, projectId, costEstimate: f.costEstimate ? Number(f.costEstimate) : null, effortDays: f.effortDays ? Number(f.effortDays) : null }), { success: "Idea saved", then: (r) => r.ok && onClose() })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Idea" className="sm:col-span-2">
          <input autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" placeholder="e.g. LoRa sensor nodes with a single gateway" />
        </Field>
        <Field label="How it works, pros and cons" className="sm:col-span-2">
          <textarea rows={4} value={f.description} onChange={(e) => set({ description: e.target.value })} className="input" />
        </Field>
        <Score label="Feasibility (how sure we can build it)" value={f.feasibility} onChange={(feasibility) => set({ feasibility })} />
        <Score label="Impact (how well it solves the problem)" value={f.impact} onChange={(impact) => set({ impact })} />
        <Field label={`Cost estimate (${settings.currency})`}>
          <input type="number" min={0} value={f.costEstimate} onChange={(e) => set({ costEstimate: e.target.value })} className="input tabular" />
        </Field>
        <Field label="Effort (working days)">
          <input type="number" min={0} step={0.5} value={f.effortDays} onChange={(e) => set({ effortDays: e.target.value })} className="input tabular" />
        </Field>
      </div>
    </Dialog>
  );
}

export function NoteDialog({ note, projectId, onClose }: { note?: IndustryData["notes"][number]; projectId: string; onClose: () => void }) {
  const { run, pending } = useAction();
  const [f, setF] = React.useState({ kind: (note?.kind ?? "site_visit") as NoteKind, title: note?.title ?? "", body: note?.body ?? "", date: note?.date ?? todayISO() });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={note ? "Edit note" : "New note"}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.title.trim()} onClick={() => run(() => saveNote(note?.id ?? null, { ...f, projectId }), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-[160px_1fr_150px]">
        <Field label="Type">
          <Select value={f.kind} onChange={(e) => set({ kind: e.target.value as NoteKind })}>
            {NOTE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title">
          <input autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" />
        </Field>
        <Field label="Date">
          <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} className="input" />
        </Field>
        <Field label="Details" className="sm:col-span-3">
          <textarea rows={8} value={f.body} onChange={(e) => set({ body: e.target.value })} className="input" placeholder={"- What we saw\n- Measurements, photos links\n- Constraints and open questions"} />
        </Field>
      </div>
    </Dialog>
  );
}

export function DeviceDialog({ device, projectId, onClose }: { device?: IndustryData["devices"][number]; projectId: string; onClose: () => void }) {
  const ind = useIndustry();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({
    name: device?.name ?? "",
    kind: device?.kind ?? "",
    serial: device?.serial ?? "",
    location: device?.location ?? "",
    status: (device?.status ?? "planned") as DeviceStatus,
    installedOn: device?.installedOn ?? "",
    nextService: device?.nextService ?? "",
    notes: device?.notes ?? "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={device ? device.name : "Add device"}
      wide
      footer={
        <>
          {device && ind.isManager && (
            <Button variant="danger" className="mr-auto" onClick={() => confirm("Remove this device?") && run(() => deleteDevice(device.id), { then: onClose })}>
              Delete
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.name.trim()} onClick={() => run(() => saveDevice(device?.id ?? null, { ...f, projectId }), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Name">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" placeholder="Node M-03" />
        </Field>
        <Field label="Type">
          <input value={f.kind} onChange={(e) => set({ kind: e.target.value })} className="input" placeholder="Temperature node, gateway…" />
        </Field>
        <Field label="Serial / ID">
          <input value={f.serial} onChange={(e) => set({ serial: e.target.value })} className="input font-mono" />
        </Field>
        <Field label="Location on site">
          <input value={f.location} onChange={(e) => set({ location: e.target.value })} className="input" />
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => set({ status: e.target.value as DeviceStatus })}>
            <option value="planned">Planned</option>
            <option value="installed">Installed</option>
            <option value="needs_service">Needs service</option>
            <option value="retired">Retired</option>
          </Select>
        </Field>
        <Field label="Installed on">
          <input type="date" value={f.installedOn} onChange={(e) => set({ installedOn: e.target.value })} className="input" />
        </Field>
        <Field label="Next service">
          <input type="date" value={f.nextService} onChange={(e) => set({ nextService: e.target.value })} className="input" />
        </Field>
        <div />
        <Field label="Notes" className="sm:col-span-2">
          <textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} className="input" placeholder="Firmware version, credentials location, wiring" />
        </Field>
      </div>
    </Dialog>
  );
}
