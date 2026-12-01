"use client";

import * as React from "react";
import { format, parseISO } from "date-fns";
import { Check, HandCoins } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Avatar, Badge, Button, Dialog, Empty, Field, Select, Stat, useAction } from "@/components/ui";
import { METHODS } from "@/components/finance-forms";
import { sessionTitle, useTis } from "@/components/tis";
import { payInstructor } from "@/lib/actions/tis";
import { isFinance } from "@/lib/perm";
import { cn, hours, money, todayISO } from "@/lib/utils";

export function PayrollClient({ accounts }: { accounts: { id: string; name: string }[] }) {
  const t = useTis();
  const { me, person, settings } = useApp();
  const canPay = isFinance(me);
  const all = !!(canPay || t.isManager);
  const [tab, setTab] = React.useState<"unpaid" | "paid">("unpaid");
  const [who, setWho] = React.useState(all ? "all" : me.id);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [paying, setPaying] = React.useState(false);
  const lines = t.sessions
    .flatMap((ses) => ses.staff.filter((x) => x.payStatus !== "none").map((x) => ({ ...x, ses, key: `${x.sessionId}:${x.userId}` })))
    .filter((l) => (all ? who === "all" || l.userId === who : l.userId === me.id))
    .sort((a, b) => b.ses.date.localeCompare(a.ses.date));
  const list = lines.filter((l) => l.payStatus === tab);
  const byPerson = new Map<string, typeof list>();
  for (const l of list) byPerson.set(l.userId, [...(byPerson.get(l.userId) ?? []), l]);
  const unpaidTotal = lines.filter((l) => l.payStatus === "unpaid").reduce((a, l) => a + (l.amount ?? 0), 0);
  const monthKey = todayISO().slice(0, 7);
  const paidMonth = lines.filter((l) => l.payStatus === "paid" && l.paidAt?.startsWith(monthKey)).reduce((a, l) => a + (l.amount ?? 0), 0);
  const people = [...new Set(t.sessions.flatMap((s) => s.staff.filter((x) => x.payStatus !== "none").map((x) => x.userId)))];
  const sel = list.filter((l) => selected.has(l.key));
  const toggle = (keys: string[], on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      keys.forEach((k) => (on ? n.add(k) : n.delete(k)));
      return n;
    });
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-5 md:px-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label={all ? "Owed to instructors" : "Waiting to be paid"} value={money(unpaidTotal, settings.currency)} tone={unpaidTotal ? "warn" : undefined} />
        <Stat label="Paid this month" value={money(paidMonth, settings.currency)} />
        <Stat label="Hours taught (all time)" value={hours(lines.reduce((a, l) => a + (l.minutes ?? 0), 0))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-line bg-surface p-0.5">
          {(["unpaid", "paid"] as const).map((x) => (
            <button key={x} onClick={() => (setTab(x), setSelected(new Set()))} className={cn("h-6 rounded px-2.5 text-[12.5px] capitalize", tab === x ? "bg-surface-3 font-medium" : "text-muted hover:text-fg")}>
              {x}
            </button>
          ))}
        </div>
        {all && (
          <Select value={who} onChange={(e) => setWho(e.target.value)} className="h-7 w-auto text-xs">
            <option value="all">All instructors</option>
            {people.map((id) => (
              <option key={id} value={id}>
                {person(id)?.name}
              </option>
            ))}
          </Select>
        )}
        {canPay && tab === "unpaid" && sel.length > 0 && (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => setPaying(true)}>
            <Check />
            Record payout · {money(sel.reduce((a, l) => a + (l.amount ?? 0), 0), settings.currency)}
          </Button>
        )}
      </div>
      {!list.length ? (
        <Empty icon={<HandCoins />} title={tab === "unpaid" ? "Nothing owed" : "No payouts yet"}>
          Pay is calculated when a session is marked delivered: minutes worked × the instructor&apos;s hourly rate at that school.
        </Empty>
      ) : (
        [...byPerson].map(([userId, items]) => {
          const p = person(userId);
          const keys = items.map((i) => i.key);
          const allSel = keys.every((k) => selected.has(k));
          return (
            <section key={userId} className="overflow-hidden rounded-lg border border-line bg-surface">
              <header className="flex items-center gap-3 border-b border-line bg-surface-2/50 px-4 py-2.5">
                {canPay && tab === "unpaid" && <input type="checkbox" checked={allSel} onChange={(e) => toggle(keys, e.target.checked)} aria-label={`Select all for ${p?.name}`} className="size-3.5 accent-[var(--accent)]" />}
                <Avatar id={userId} name={p?.name ?? "?"} size={22} />
                <span className="flex-1 text-[13px] font-medium">{p?.name}</span>
                <span className="text-xs text-muted">{items.length} sessions · {hours(items.reduce((a, l) => a + (l.minutes ?? 0), 0))}</span>
                <span className="tabular text-[13px] font-semibold">{money(items.reduce((a, l) => a + (l.amount ?? 0), 0), settings.currency)}</span>
              </header>
              {items.map((l) => (
                <label key={l.key} className="flex items-center gap-3 border-b border-line/70 px-4 py-2 text-[13px] last:border-0">
                  {canPay && tab === "unpaid" && <input type="checkbox" checked={selected.has(l.key)} onChange={(e) => toggle([l.key], e.target.checked)} className="size-3.5 accent-[var(--accent)]" />}
                  <span className="w-16 shrink-0 text-xs text-muted">{format(parseISO(l.ses.date), "MMM d")}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {sessionTitle(t, l.ses)} <span className="text-xs text-muted">· {t.school(l.ses.schoolId)?.name}</span>
                  </span>
                  <Badge>{l.role === "lead" ? "Lead" : "Assistant"}</Badge>
                  <span className="tabular w-28 text-right text-xs text-muted">
                    {hours(l.minutes ?? 0)} × {money(l.rate ?? 0, "")}
                  </span>
                  <span className="tabular w-24 text-right">{money(l.amount ?? 0, settings.currency)}</span>
                  {l.paidAt && <span className="w-20 text-right text-xs text-subtle">Paid {format(parseISO(l.paidAt), "MMM d")}</span>}
                </label>
              ))}
            </section>
          );
        })
      )}
      {paying && <PayDialog lines={sel.map((l) => ({ sessionId: l.sessionId, userId: l.userId, amount: l.amount ?? 0 }))} accounts={accounts} onClose={(ok) => (setPaying(false), ok && setSelected(new Set()))} />}
    </div>
  );
}

function PayDialog({ lines, accounts, onClose }: { lines: { sessionId: string; userId: string; amount: number }[]; accounts: { id: string; name: string }[]; onClose: (ok: boolean) => void }) {
  const { settings } = useApp();
  const { run, pending } = useAction();
  const [date, setDate] = React.useState(todayISO());
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [method, setMethod] = React.useState("InstaPay");
  const people = new Set(lines.map((l) => l.userId)).size;
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose(false)}
      title="Record payout"
      description={`Books ${people} expense${people === 1 ? "" : "s"} under TIS → Instructor pay and marks the sessions paid.`}
      footer={
        <>
          <Button onClick={() => onClose(false)}>Cancel</Button>
          <Button variant="primary" disabled={pending} onClick={() => run(() => payInstructor(lines, { date, accountId: accountId || null, method }), { success: "Payout recorded", then: (r) => r.ok && onClose(true) })}>
            Pay {money(lines.reduce((a, l) => a + l.amount, 0), settings.currency)}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-3">
        <Field label="Paid on">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
        </Field>
        <Field label="From account">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">—</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}
