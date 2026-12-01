"use client";

import * as React from "react";
import QRCode from "qrcode";
import { format, parseISO } from "date-fns";
import { Award, Ban, Printer, Search, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, Empty, Field, IconButton, Select, useAction } from "@/components/ui";
import { useTis } from "@/components/tis";
import { issueCertificates, revokeCertificate } from "@/lib/actions/tis";
import { cn, todayISO } from "@/lib/utils";

type Issued = { id: string; code: string; title: string; schoolId: string | null; classId: string | null; issuedOn: string; issuedBy: string | null; revoked: boolean; revokedReason: string | null };

export function CertificatesClient({ issued }: { issued: Issued[] }) {
  const t = useTis();
  const { person } = useApp();
  const { run, pending } = useAction();
  const schools = t.schools.filter((s) => t.leadsSchool(s.id));
  const [f, setF] = React.useState(() => {
    const schoolId = schools[0]?.id ?? "";
    const cls = t.classes.find((c) => c.schoolId === schoolId && c.active);
    return { schoolId, classId: cls?.id ?? "", title: t.track(cls?.trackId)?.name ?? "", issuedOn: todayISO(), names: "" };
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const [printing, setPrinting] = React.useState<{ code: string; name: string }[] | null>(null);
  const [q, setQ] = React.useState("");
  const names = f.names.split("\n").map((n) => n.trim()).filter(Boolean);
  const list = issued.filter((c) => !q || `${c.code} ${c.title} ${t.school(c.schoolId)?.name ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const printMeta = { title: f.title, school: t.school(f.schoolId)?.name ?? "", date: f.issuedOn };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 md:px-6">
      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card title="Issue certificates">
          <div className="space-y-3 p-4">
            <Field label="School">
              <Select
                value={f.schoolId}
                onChange={(e) => {
                  const cls = t.classes.find((c) => c.schoolId === e.target.value && c.active);
                  set({ schoolId: e.target.value, classId: cls?.id ?? "", title: t.track(cls?.trackId)?.name ?? f.title });
                }}
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Class">
              <Select value={f.classId} onChange={(e) => set({ classId: e.target.value, title: t.track(t.cls(e.target.value)?.trackId)?.name ?? f.title })}>
                <option value="">—</option>
                {t.classes
                  .filter((c) => c.schoolId === f.schoolId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Course name as printed">
              <input value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" placeholder="Robotics Foundations" />
            </Field>
            <Field label="Date">
              <input type="date" value={f.issuedOn} onChange={(e) => set({ issuedOn: e.target.value })} className="input" />
            </Field>
            <Field label={`Student names, one per line${names.length ? ` (${names.length})` : ""}`}>
              <textarea rows={8} value={f.names} onChange={(e) => set({ names: e.target.value })} className="input" placeholder={"Ahmed Mohamed\nMariam Ali\n…"} />
            </Field>
            <p className="text-xs leading-relaxed text-subtle">
              Names are printed but never saved. Each certificate gets a unique code and QR code. Anyone can scan it to confirm it&apos;s genuine, and check the holder&apos;s name against it.
            </p>
            <Button
              variant="primary"
              className="w-full"
              disabled={pending || !names.length || !f.title.trim()}
              onClick={() =>
                run(() => issueCertificates({ title: f.title, schoolId: f.schoolId || null, classId: f.classId || null, trackId: t.cls(f.classId)?.trackId ?? null, issuedOn: f.issuedOn, names }), {
                  then: (r) => {
                    if (!r.ok) return;
                    setPrinting(r.data);
                    set({ names: "" });
                  },
                })
              }
            >
              <Award />
              Issue {names.length || ""} certificate{names.length === 1 ? "" : "s"}
            </Button>
          </div>
        </Card>
        <Card
          title={`Issued · ${issued.length}`}
          action={
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, course, school" className="h-7 w-48 rounded-md border border-line bg-surface pl-7 pr-2 text-[12.5px] outline-none placeholder:text-subtle" />
            </div>
          }
        >
          {!list.length ? (
            <Empty icon={<Award />} title="No certificates yet" />
          ) : (
            <div className="max-h-[640px] overflow-y-auto">
              {list.map((c) => (
                <div key={c.id} className={cn("flex items-center gap-3 border-b border-line/70 px-4 py-2 text-[13px] last:border-0", c.revoked && "opacity-60")}>
                  <a href={`/verify/${c.code}`} target="_blank" className="font-mono text-xs hover:underline">
                    {c.code}
                  </a>
                  <span className="min-w-0 flex-1 truncate">
                    {c.title} <span className="text-xs text-muted">· {t.school(c.schoolId)?.name ?? "—"}</span>
                  </span>
                  <span className="text-xs text-muted">{format(parseISO(c.issuedOn), "MMM d, yyyy")}</span>
                  <span className="hidden text-xs text-subtle sm:inline">{person(c.issuedBy)?.name.split(" ")[0]}</span>
                  {c.revoked ? (
                    <Badge tone="red">Revoked</Badge>
                  ) : (
                    t.isManager && (
                      <IconButton
                        label="Revoke"
                        onClick={() => {
                          const reason = prompt(`Revoke ${c.code}? Reason (optional):`);
                          if (reason !== null) run(() => revokeCertificate(c.id, reason), { success: "Revoked" });
                        }}
                      >
                        <Ban />
                      </IconButton>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
      {printing && <PrintSheet certs={printing} meta={printMeta} onClose={() => setPrinting(null)} />}
    </div>
  );
}

function PrintSheet({ certs, meta, onClose }: { certs: { code: string; name: string }[]; meta: { title: string; school: string; date: string }; onClose: () => void }) {
  const [qr, setQr] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    Promise.all(certs.map(async (c) => [c.code, await QRCode.toString(`${location.origin}/verify/${c.code}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" })] as const)).then((pairs) => setQr(Object.fromEntries(pairs)));
  }, [certs]);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-surface-3">
      <div className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <div className="flex-1 text-[13px]">
          <span className="font-medium">{certs.length} certificates ready.</span> <span className="text-muted">Print now, or save as PDF. Names aren&apos;t stored, so this is the only time this sheet is available.</span>
        </div>
        <Button variant="primary" onClick={() => window.print()}>
          <Printer />
          Print / Save PDF
        </Button>
        <IconButton label="Close" onClick={() => confirm("Close? Make sure you printed or saved the PDF first.") && onClose()}>
          <X />
        </IconButton>
      </div>
      <div id="print-area" className="mx-auto flex max-w-[1123px] flex-col items-center gap-6 py-6">
        {certs.map((c) => (
          <article key={c.code} className="cert relative flex aspect-[297/210] w-full flex-col bg-white p-[5%] text-[#201e1d] shadow-card">
            <div className="absolute inset-[2.2%] rounded-sm border-2 border-[#201e1d]" />
            <div className="absolute inset-[3%] rounded-sm border border-[#d62e14]/60" />
            <div className="relative flex flex-1 flex-col items-center justify-center text-center">
              <img src="/brand/wordmark-dark.png" alt="Overflow Robotics" className="mb-[3%] h-[7%] w-auto" />
              <div className="text-[1.1vw] font-semibold uppercase tracking-[0.35em] text-[#d62e14] print:text-[11pt]">Certificate of completion</div>
              <div className="mt-[3%] text-[1.2vw] text-[#605d5d] print:text-[12pt]">This certifies that</div>
              <div className="mt-[1.5%] font-serif text-[3.4vw] font-semibold leading-tight print:text-[34pt]" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
                {c.name}
              </div>
              <div className="mx-auto mt-[1.5%] h-px w-1/2 bg-[#201e1d]/30" />
              <div className="mt-[2%] text-[1.2vw] text-[#605d5d] print:text-[12pt]">has successfully completed</div>
              <div className="mt-[1%] text-[2vw] font-semibold print:text-[20pt]">{meta.title}</div>
              <div className="mt-[1%] text-[1.1vw] text-[#605d5d] print:text-[11pt]">
                {meta.school ? `at ${meta.school} · ` : ""}Tech in Schools by Overflow Robotics
              </div>
            </div>
            <div className="relative flex items-end justify-between gap-6">
              <div className="text-left">
                <div className="h-px w-[18vw] bg-[#201e1d]/50 print:w-[170pt]" />
                <div className="mt-1 text-[0.9vw] text-[#605d5d] print:text-[9pt]">TIS Head</div>
              </div>
              <div className="text-center text-[0.9vw] text-[#605d5d] print:text-[9pt]">{format(parseISO(meta.date), "MMMM d, yyyy")}</div>
              <div className="flex items-end gap-2 text-right">
                <div className="text-[0.75vw] leading-tight text-[#605d5d] print:text-[7.5pt]">
                  Verify at
                  <br />
                  {typeof location !== "undefined" ? location.host : ""}/verify
                  <br />
                  <span className="font-mono font-semibold text-[#201e1d]">{c.code}</span>
                </div>
                <div className="size-[7vw] print:size-[70pt] [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr[c.code] ?? "" }} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
