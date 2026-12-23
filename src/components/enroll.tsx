"use client";

import * as React from "react";
import { Copy, UserPlus } from "lucide-react";
import { useApp } from "./app-context";
import { Button, Dialog, Field, Select, useAction, useToast } from "./ui";
import { enrollMember } from "@/lib/actions/admin";
import { manages } from "@/lib/perm";

type Secret = { name: string; email: string; password: string };

/** Shows a temporary password once, as a message ready to send. */
export function SecretDialog({ name, email, password, onClose }: Secret & { onClose: () => void }) {
  const toast = useToast();
  const text = `Your Overflow dashboard account is ready.\n\nSign in at ${typeof location !== "undefined" ? location.origin : ""}/login\nEmail: ${email}\nTemporary password: ${password}\n\nYou'll be asked to choose your own password when you sign in.`;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={`Login details for ${name}`} description="Share these privately. The temporary password is only shown once." footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="space-y-3 pb-2">
        <pre className="whitespace-pre-wrap rounded-md border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed">{text}</pre>
        <Button
          size="sm"
          onClick={() => {
            navigator.clipboard.writeText(text);
            toast("Copied");
          }}
        >
          <Copy />
          Copy message
        </Button>
      </div>
    </Dialog>
  );
}

/** "Add person" for heads and subheads. Hidden from people who don't lead the unit. */
export function EnrollButton({ subteamId, primary }: { subteamId?: string; primary?: boolean }) {
  const { me, dir } = useApp();
  const [open, setOpen] = React.useState(false);
  const [secret, setSecret] = React.useState<Secret | null>(null);
  const units = dir.teams.filter((t) => manages(me, t.id));
  if (subteamId ? !manages(me, subteamId) : !units.length) return null;
  return (
    <>
      <Button size="sm" variant={primary ? "primary" : "ghost"} onClick={() => setOpen(true)}>
        <UserPlus />
        Add person
      </Button>
      {open && <EnrollDialog initialUnit={subteamId ?? units[0].id} onClose={() => setOpen(false)} onSecret={setSecret} />}
      {secret && <SecretDialog {...secret} onClose={() => setSecret(null)} />}
    </>
  );
}

function EnrollDialog({ initialUnit, onClose, onSecret }: { initialUnit: string; onClose: () => void; onSecret: (s: Secret) => void }) {
  const { me, dir } = useApp();
  const toast = useToast();
  const { run, pending } = useAction();
  const units = dir.teams.filter((t) => manages(me, t.id));
  const [f, setF] = React.useState({ name: "", email: "", title: "", subteamId: initialUnit, role: "member" as "member" | "pr" });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const unit = dir.teams.find((t) => t.id === f.subteamId);
  const known = dir.people.find((p) => p.email.toLowerCase() === f.email.trim().toLowerCase());
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => enrollMember(f), {
      then: (r) => {
        if (!r.ok) return;
        onClose();
        if (r.data.password) onSecret({ name: r.data.name, email: r.data.email, password: r.data.password });
        else toast(`${r.data.name} was added to ${unit?.name}`);
      },
    });
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Add person" description="They get a temporary password and choose their own when they first sign in.">
      <form onSubmit={submit} className="grid gap-3 pb-4 sm:grid-cols-2">
        <Field label="Full name">
          <input autoFocus required value={f.name} onChange={(e) => set({ name: e.target.value })} className="input" />
        </Field>
        <Field label="Email">
          <input type="email" required value={f.email} onChange={(e) => set({ email: e.target.value })} className="input" />
        </Field>
        <Field label="Unit">
          <Select value={f.subteamId} onChange={(e) => set({ subteamId: e.target.value, role: "member" })} disabled={units.length === 1}>
            {units.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Role">
          <Select value={f.role} onChange={(e) => set({ role: e.target.value as "member" | "pr" })}>
            <option value="member">Member</option>
            {unit?.division === "tis" && <option value="pr">PR (school partnerships)</option>}
          </Select>
        </Field>
        <Field label="Title (optional)" className="sm:col-span-2">
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} className="input" placeholder="e.g. Pilot, CAD, Instructor" />
        </Field>
        <p className="text-xs text-subtle sm:col-span-2">
          {known ? `${known.name} already has an account. They'll be added to ${unit?.name} and keep their current password.` : "To make someone a subhead or head, or to give finance access, ask an admin, the CEO, CFO or Operations."}
        </p>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending || !f.name.trim() || !f.email.trim()}>
            {known ? "Add to unit" : "Create account"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
