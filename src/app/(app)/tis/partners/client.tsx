"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { CalendarPlus, Handshake, Mail, MessageSquare, Phone, Plus, Trash2, Users } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Dialog, Field, IconButton, Select, Stat, useAction, useToast } from "@/components/ui";
import { MeetingDialog } from "@/components/meetings";
import { useTis } from "@/components/tis";
import { deleteInteraction, logInteraction, savePartner, setPartnerStage } from "@/lib/actions/tis";
import { isPR } from "@/lib/perm";
import { cn, daysUntil, money, shortDate, todayISO } from "@/lib/utils";
import type { InteractionKind, PartnerStage } from "@/db/schema";

export const STAGES: { id: PartnerStage; label: string; color: string }[] = [
  { id: "lead", label: "Lead", color: "#8D8A86" },
  { id: "contacted", label: "Contacted", color: "#3E63DD" },
  { id: "meeting", label: "Meeting scheduled", color: "#7C5CDB" },
  { id: "proposal", label: "Proposal sent", color: "#C2780A" },
  { id: "negotiating", label: "Negotiating", color: "#D6409F" },
  { id: "won", label: "Partner", color: "#18794E" },
  { id: "lost", label: "Lost", color: "#CE2C31" },
];
const KINDS: { id: InteractionKind; label: string }[] = [
  { id: "call", label: "Call" },
  { id: "visit", label: "Visit" },
  { id: "meeting", label: "Meeting" },
  { id: "email", label: "Email" },
  { id: "message", label: "Message" },
  { id: "note", label: "Note" },
];

type M = { id: string; title: string; startsAt: string; schoolId: string | null; meetingUrl: string | null; location: string | null };

export function PartnersClient({ meetings }: { meetings: M[] }) {
  const t = useTis();
  const { me, person, settings } = useApp();
  const { run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const [open, setOpen] = React.useState<string | null>(sp.get("s"));
  const [adding, setAdding] = React.useState(false);
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [mineOnly, setMineOnly] = React.useState(false);
  const canEdit = isPR(me);
  const pipeline = t.schools.filter((s) => s.stage && (!mineOnly || s.ownerId === me.id));
  const openDeals = pipeline.filter((s) => s.stage !== "won" && s.stage !== "lost");
  const today = todayISO();
  const due = openDeals.filter((s) => s.nextFollowUp && s.nextFollowUp <= today).sort((a, b) => a.nextFollowUp!.localeCompare(b.nextFollowUp!));
  const nextMeeting = (id: string) => meetings.find((m) => m.schoolId === id);
  const won = t.schools.filter((s) => s.stage === "won").length;
  const selected = t.schools.find((s) => s.id === open);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-2 gap-3 px-4 pt-4 md:px-6 lg:grid-cols-4">
        <Stat label="Open leads" value={openDeals.length} sub={`${pipeline.filter((s) => s.stage === "lead").length} not contacted yet`} />
        <Stat label="Follow-ups due" value={due.length} tone={due.length ? "warn" : undefined} sub={due.length ? `Oldest ${shortDate(due[0].nextFollowUp!)}` : "All caught up"} />
        <Stat label="School meetings coming up" value={meetings.length} sub={meetings[0] ? `Next ${format(parseISO(meetings[0].startsAt), "EEE d MMM, HH:mm")}` : undefined} />
        <Stat label="Pipeline" value={money(openDeals.reduce((a, s) => a + (s.expectedValue ?? 0), 0), settings.currency, { compact: true })} sub={`${won} partner schools`} />
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
        <Button size="sm" variant={mineOnly ? "secondary" : "ghost"} onClick={() => setMineOnly((v) => !v)}>
          <Users />
          {mineOnly ? "Showing mine" : "Only mine"}
        </Button>
        {canEdit && (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus />
            Add school lead
          </Button>
        )}
      </div>

      {due.length > 0 && (
        <div className="mx-4 mb-3 rounded-lg border border-warn/40 bg-warn/5 px-4 py-2.5 md:mx-6">
          <div className="mb-1 text-xs font-medium text-warn">Follow up</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {due.map((s) => (
              <button key={s.id} onClick={() => setOpen(s.id)} className="hover:underline">
                {s.name}
                <span className={cn("ml-1 text-xs", s.nextFollowUp! < today ? "text-bad" : "text-muted")}>{s.nextFollowUp! < today ? `overdue since ${shortDate(s.nextFollowUp!)}` : "today"}</span>
                {s.ownerId && <span className="ml-1 text-xs text-subtle">· {person(s.ownerId)?.name.split(" ")[0]}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {!pipeline.length ? (
        <div className="px-4 py-10 text-center text-[13px] text-muted md:px-6">
          <Handshake className="mx-auto mb-2 size-6 text-subtle" />
          No schools in the pipeline yet. Add schools you want to work with and track every call, visit and meeting until they sign.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-6 md:px-6">
          {STAGES.map((st) => {
            const items = pipeline.filter((s) => s.stage === st.id);
            return (
              <div
                key={st.id}
                onDragOver={(e) => {
                  if (!canEdit) return;
                  e.preventDefault();
                  setOver(st.id);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = drag;
                  setDrag(null);
                  if (!id) return;
                  run(() => setPartnerStage(id, st.id), { success: st.id === "won" ? "Partner school added. TIS leads were told to set it up." : `Moved to ${st.label}` });
                }}
                className={cn("flex w-60 shrink-0 flex-col rounded-lg bg-surface-2/60", over === st.id && "bg-surface-3")}
              >
                <div className="flex h-10 items-center gap-2 px-3 text-[13px] font-medium">
                  <span className="size-2 rounded-full" style={{ background: st.color }} />
                  {st.label}
                  <span className="font-normal text-subtle">{items.length}</span>
                </div>
                <div className="flex min-h-[80px] flex-col gap-1.5 px-1.5 pb-2">
                  {items.map((s) => {
                    const m = nextMeeting(s.id);
                    const late = s.nextFollowUp && s.nextFollowUp < today && st.id !== "won" && st.id !== "lost";
                    return (
                      <button
                        key={s.id}
                        draggable={canEdit}
                        onDragStart={() => setDrag(s.id)}
                        onClick={() => setOpen(s.id)}
                        className={cn("rounded-md border border-line bg-surface p-2.5 text-left hover:border-line-strong", drag === s.id && "opacity-40")}
                      >
                        <div className="flex items-start gap-2">
                          <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug">{s.name}</span>
                          {s.ownerId && <Avatar id={s.ownerId} name={person(s.ownerId)?.name ?? "?"} size={18} />}
                        </div>
                        {s.area && <div className="truncate text-xs text-muted">{s.area}</div>}
                        {m && <div className="mt-1.5 text-[11.5px] text-[#6e56cf] dark:text-[#b197fc]">Meeting {format(parseISO(m.startsAt), "EEE d MMM, HH:mm")}</div>}
                        {s.nextFollowUp && st.id !== "won" && st.id !== "lost" && <div className={cn("mt-1 text-[11.5px]", late ? "font-medium text-bad" : "text-subtle")}>Follow up {shortDate(s.nextFollowUp)}</div>}
                        {(s.expectedStudents || s.expectedValue) && (
                          <div className="mt-1 text-[11px] text-subtle">
                            {[s.expectedStudents ? `${s.expectedStudents} students` : null, s.expectedValue ? money(s.expectedValue, settings.currency, { compact: true }) : null].filter(Boolean).join(" · ")}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {adding && <PartnerDialog onClose={() => setAdding(false)} onSaved={(id) => setOpen(id)} />}
      {selected && <PartnerDetail school={selected} meetings={meetings.filter((m) => m.schoolId === selected.id)} canEdit={canEdit} onClose={() => (setOpen(null), router.replace("/tis/partners", { scroll: false }))} onToast={toast} />}
    </div>
  );
}

function PartnerDialog({ school, onClose, onSaved }: { school?: ReturnType<typeof useTis>["schools"][number]; onClose: () => void; onSaved?: (id: string) => void }) {
  const t = useTis();
  const { me, settings, activePeople } = useApp();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({
    name: school?.name ?? "",
    area: school?.area ?? "",
    address: school?.address ?? "",
    contactName: school?.contactName ?? "",
    contactRole: school?.contactRole ?? "",
    contactPhone: school?.contactPhone ?? "",
    contactEmail: school?.contactEmail ?? "",
    stage: (school?.stage ?? "lead") as PartnerStage,
    ownerId: school?.ownerId ?? me.id,
    nextFollowUp: school?.nextFollowUp ?? "",
    source: school?.source ?? "",
    expectedStudents: school?.expectedStudents?.toString() ?? "",
    expectedValue: school?.expectedValue?.toString() ?? "",
    lostReason: school?.lostReason ?? "",
    notes: school?.notes ?? "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const owners = [...t.tisPeople, ...activePeople.filter((p) => !t.tisPeople.some((x) => x.id === p.id))];
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={school ? `Edit ${school.name}` : "Add school lead"}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={pending || !f.name.trim()}
            onClick={() =>
              run(() => savePartner(school?.id ?? null, { ...f, expectedStudents: f.expectedStudents ? Number(f.expectedStudents) : null, expectedValue: f.expectedValue ? Number(f.expectedValue) : null }), {
                success: "Saved",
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
        <Field label="School name">
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" />
        </Field>
        <Field label="Area">
          <input value={f.area} onChange={(e) => set({ area: e.target.value })} className="input" placeholder="Smouha, Sporting…" />
        </Field>
        <Field label="Stage">
          <Select value={f.stage} onChange={(e) => set({ stage: e.target.value as PartnerStage })}>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Owner (who follows up)">
          <Select value={f.ownerId ?? ""} onChange={(e) => set({ ownerId: e.target.value })}>
            <option value="">Nobody</option>
            {owners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Contact person">
          <input value={f.contactName} onChange={(e) => set({ contactName: e.target.value })} className="input" />
        </Field>
        <Field label="Their role">
          <input value={f.contactRole} onChange={(e) => set({ contactRole: e.target.value })} className="input" placeholder="Principal, activities coordinator…" />
        </Field>
        <Field label="Phone">
          <input value={f.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} className="input" />
        </Field>
        <Field label="Email">
          <input type="email" value={f.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} className="input" />
        </Field>
        <Field label="Next follow-up">
          <input type="date" value={f.nextFollowUp} onChange={(e) => set({ nextFollowUp: e.target.value })} className="input" />
        </Field>
        <Field label="How we found them">
          <input value={f.source} onChange={(e) => set({ source: e.target.value })} className="input" placeholder="Referral, event, cold call…" />
        </Field>
        <Field label="Expected students">
          <input type="number" min={0} value={f.expectedStudents} onChange={(e) => set({ expectedStudents: e.target.value })} className="input tabular" />
        </Field>
        <Field label={`Expected value per year (${settings.currency})`}>
          <input type="number" min={0} value={f.expectedValue} onChange={(e) => set({ expectedValue: e.target.value })} className="input tabular" />
        </Field>
        {f.stage === "lost" && (
          <Field label="Why we lost it" className="sm:col-span-2">
            <input value={f.lostReason} onChange={(e) => set({ lostReason: e.target.value })} className="input" />
          </Field>
        )}
        <Field label="Notes" className="sm:col-span-2">
          <textarea rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} className="input" />
        </Field>
      </div>
    </Dialog>
  );
}

function PartnerDetail({ school, meetings, canEdit, onClose, onToast }: { school: ReturnType<typeof useTis>["schools"][number]; meetings: M[]; canEdit: boolean; onClose: () => void; onToast: (t: string) => void }) {
  const t = useTis();
  const { person, me, settings } = useApp();
  const { run, pending } = useAction();
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [meeting, setMeeting] = React.useState(false);
  const [f, setF] = React.useState({ kind: "call" as InteractionKind, summary: "", date: todayISO(), nextFollowUp: "" });
  const log = t.interactions.filter((i) => i.schoolId === school.id);
  const stage = STAGES.find((s) => s.id === school.stage);
  return (
    <>
      <Dialog open onOpenChange={(v) => !v && onClose()} title={school.name} description={[school.area, school.source && `via ${school.source}`].filter(Boolean).join(" · ") || undefined} wide>
        <div className="space-y-5 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {stage && (
              <span className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[12.5px]">
                <span className="size-2 rounded-full" style={{ background: stage.color }} />
                {stage.label}
              </span>
            )}
            {school.ownerId && <span className="text-xs text-muted">Owner: {person(school.ownerId)?.name}</span>}
            {school.nextFollowUp && school.stage !== "won" && school.stage !== "lost" && (
              <Badge tone={daysUntil(school.nextFollowUp) < 0 ? "red" : daysUntil(school.nextFollowUp) === 0 ? "amber" : "gray"}>Follow up {shortDate(school.nextFollowUp)}</Badge>
            )}
            <span className="ml-auto flex gap-1.5">
              {canEdit && (
                <>
                  <Button size="sm" onClick={() => setMeeting(true)}>
                    <CalendarPlus />
                    Schedule meeting
                  </Button>
                  <Button size="sm" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                </>
              )}
              {school.stage === "won" && (
                <Link href={`/tis/schools/${school.id}`}>
                  <Button size="sm" variant="primary">
                    Open school
                  </Button>
                </Link>
              )}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 text-[13px]">
              <div className="text-xs font-medium text-muted">Contact</div>
              {school.contactName ? (
                <div>
                  {school.contactName}
                  {school.contactRole && <span className="text-muted">, {school.contactRole}</span>}
                </div>
              ) : (
                <div className="text-subtle">No contact yet</div>
              )}
              {school.contactPhone && (
                <a href={`tel:${school.contactPhone}`} className="flex items-center gap-1.5 text-muted hover:text-fg">
                  <Phone className="size-3.5" />
                  {school.contactPhone}
                </a>
              )}
              {school.contactEmail && (
                <a href={`mailto:${school.contactEmail}`} className="flex items-center gap-1.5 text-muted hover:text-fg">
                  <Mail className="size-3.5" />
                  {school.contactEmail}
                </a>
              )}
            </div>
            <div className="space-y-1 text-[13px]">
              <div className="text-xs font-medium text-muted">Meetings</div>
              {meetings.length ? (
                meetings.map((m) => (
                  <Link key={m.id} href={`/meetings/${m.id}`} className="block hover:underline">
                    {format(parseISO(m.startsAt), "EEE d MMM, HH:mm")} · <span className="text-muted">{m.title}</span>
                  </Link>
                ))
              ) : (
                <div className="text-subtle">None scheduled</div>
              )}
              {(school.expectedStudents || school.expectedValue) && (
                <div className="pt-1 text-xs text-muted">
                  Expected: {[school.expectedStudents ? `${school.expectedStudents} students` : null, school.expectedValue ? money(school.expectedValue, settings.currency) : null].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
          </div>
          {school.notes && <p className="whitespace-pre-wrap rounded-md bg-surface-2 px-3 py-2 text-[13px]">{school.notes}</p>}
          {school.stage === "lost" && school.lostReason && <p className="text-[13px] text-bad">Lost: {school.lostReason}</p>}

          {canEdit && (
            <div className="rounded-lg border border-line p-3">
              <div className="mb-2 text-xs font-medium text-muted">Log contact</div>
              <div className="flex flex-wrap gap-2">
                <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as InteractionKind })} className="h-8 w-28">
                  {KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </Select>
                <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="input w-36" aria-label="Date" />
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  Next follow-up
                  <input type="date" value={f.nextFollowUp} onChange={(e) => setF({ ...f, nextFollowUp: e.target.value })} className="input w-36" />
                </label>
              </div>
              <textarea rows={2} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} className="input mt-2" placeholder="What happened, what they said, what's next" />
              <div className="mt-2 flex justify-end">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={pending || !f.summary.trim()}
                  onClick={() =>
                    run(() => logInteraction({ schoolId: school.id, ...f, nextFollowUp: f.nextFollowUp || undefined }), {
                      success: "Logged",
                      then: (r) => r.ok && setF({ kind: "call", summary: "", date: todayISO(), nextFollowUp: "" }),
                    })
                  }
                >
                  <MessageSquare />
                  Log
                </Button>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 text-xs font-medium text-muted">History</div>
            <ol className="space-y-2">
              {log.map((i) => (
                <li key={i.id} className="group flex gap-3 text-[13px]">
                  <span className="w-20 shrink-0 pt-0.5 text-xs text-subtle">{shortDate(i.date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="mr-1.5 text-xs font-medium text-muted">{KINDS.find((k) => k.id === i.kind)?.label}</span>
                    <span className="whitespace-pre-wrap">{i.summary}</span>
                    <span className="ml-1.5 text-xs text-subtle">· {person(i.userId)?.name.split(" ")[0]}</span>
                  </span>
                  {(i.userId === me.id || t.isManager) && (
                    <IconButton label="Delete" className="size-6 opacity-0 group-hover:opacity-100" onClick={() => confirm("Delete this entry?") && run(() => deleteInteraction(i.id))}>
                      <Trash2 />
                    </IconButton>
                  )}
                </li>
              ))}
              {!log.length && <li className="text-[13px] text-subtle">No contact logged yet.</li>}
            </ol>
          </div>
        </div>
      </Dialog>
      {editing && <PartnerDialog school={school} onClose={() => setEditing(false)} />}
      {meeting && (
        <MeetingDialog
          defaults={{ title: `Meeting with ${school.name}`, schoolId: school.id, division: "tis", location: school.address ?? school.name, attendeeIds: school.ownerId ? [school.ownerId] : [] }}
          onClose={() => setMeeting(false)}
          onSaved={(id) => {
            onToast("Meeting scheduled");
            if (school.stage === "lead" || school.stage === "contacted") run(() => setPartnerStage(school.id, "meeting"));
            router.refresh();
            void id;
          }}
        />
      )}
    </>
  );
}
