"use client";

import * as React from "react";
import { ArrowRight, Landmark, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, Dialog, Dot, Empty, Field, IconButton, Select, Toggle, useAction } from "@/components/ui";
import { deleteTransfer, saveAccount, saveTransfer } from "@/lib/actions/finance";
import { DIVISIONS, divisionColor } from "@/lib/meta";
import { cn, money, shortDate, todayISO } from "@/lib/utils";
import type { AccountKind, MoneyDivision } from "@/db/schema";

type Bal = { id: string; name: string; kind: AccountKind; archived: boolean; openingBalance: number; balance: number };
type Tr = { id: string; date: string; amount: number; fromAccountId: string | null; toAccountId: string | null; fromDivision: MoneyDivision; toDivision: MoneyDivision; note: string | null; createdBy: string | null };

export function AccountsClient({ balances, unassigned, transfers }: { balances: Bal[]; unassigned: number; transfers: Tr[] }) {
  const { settings, person } = useApp();
  const { run } = useAction();
  const [acct, setAcct] = React.useState<Bal | "new" | null>(null);
  const [transfer, setTransfer] = React.useState(false);
  const name = (id: string | null) => balances.find((b) => b.id === id)?.name ?? "—";
  const dl = (d: string) => DIVISIONS.find((x) => x.id === d)?.label ?? d;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-5 md:px-6">
      <Card title="Accounts" action={<Button size="sm" variant="ghost" onClick={() => setAcct("new")}><Plus />Add account</Button>}>
        <div className="divide-y divide-line">
          {balances.map((b) => (
            <button key={b.id} onClick={() => setAcct(b)} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2/60", b.archived && "opacity-50")}>
              <Landmark className="size-4 text-subtle" />
              <span className="flex-1 text-[13px] font-medium">
                {b.name} <span className="ml-1 text-xs font-normal capitalize text-muted">{b.kind}</span>
              </span>
              {b.archived && <Badge>Archived</Badge>}
              <span className={cn("tabular text-[15px] font-semibold", b.balance < 0 && "text-bad")}>{money(b.balance, settings.currency)}</span>
            </button>
          ))}
          {unassigned !== 0 && (
            <div className="flex items-center gap-3 px-4 py-3 text-[13px] text-muted">
              <span className="size-4" />
              <span className="flex-1">Transactions with no account</span>
              <span className="tabular">{money(unassigned, settings.currency)}</span>
            </div>
          )}
        </div>
      </Card>
      <Card title="Transfers" action={<Button size="sm" variant="ghost" onClick={() => setTransfer(true)}><Plus />New transfer</Button>}>
        {!transfers.length ? (
          <Empty icon={<ArrowRight />} title="No transfers">
            Move money between accounts (cash box → bank) or between divisions (e.g. TIS profit funding the ROV trip).
          </Empty>
        ) : (
          transfers.map((t) => (
            <div key={t.id} className="group flex items-center gap-3 border-b border-line/70 px-4 py-2.5 text-[13px] last:border-0">
              <span className="w-16 text-xs text-muted">{shortDate(t.date)}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="flex items-center gap-1.5">
                  <Dot color={divisionColor(t.fromDivision)} />
                  {dl(t.fromDivision)}
                  {t.fromAccountId && <span className="text-xs text-muted">({name(t.fromAccountId)})</span>}
                </span>
                <ArrowRight className="size-3.5 text-subtle" />
                <span className="flex items-center gap-1.5">
                  <Dot color={divisionColor(t.toDivision)} />
                  {dl(t.toDivision)}
                  {t.toAccountId && <span className="text-xs text-muted">({name(t.toAccountId)})</span>}
                </span>
                {t.note && <span className="w-full truncate text-xs text-muted">{t.note}</span>}
              </span>
              <span className="text-xs text-subtle">{person(t.createdBy)?.name.split(" ")[0]}</span>
              <span className="tabular w-24 text-right font-medium">{money(t.amount, settings.currency)}</span>
              <IconButton label="Delete transfer" className="opacity-0 group-hover:opacity-100" onClick={() => confirm("Delete this transfer?") && run(() => deleteTransfer(t.id))}>
                <Trash2 />
              </IconButton>
            </div>
          ))
        )}
      </Card>
      {acct && <AccountDialog acct={acct === "new" ? undefined : acct} onClose={() => setAcct(null)} />}
      {transfer && <TransferDialog accounts={balances.filter((b) => !b.archived)} onClose={() => setTransfer(false)} />}
    </div>
  );
}

function AccountDialog({ acct, onClose }: { acct?: Bal; onClose: () => void }) {
  const { settings } = useApp();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({ name: acct?.name ?? "", kind: (acct?.kind ?? "bank") as AccountKind, openingBalance: String(acct?.openingBalance ?? 0), archived: acct?.archived ?? false });
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={acct ? acct.name : "Add account"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !f.name.trim()} onClick={() => run(() => saveAccount(acct?.id ?? null, { ...f, openingBalance: Number(f.openingBalance) || 0 }), { success: "Saved", then: (r) => r.ok && onClose() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="input" placeholder="CIB account, Cash box…" />
        </Field>
        <Field label="Type">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as AccountKind })}>
            <option value="bank">Bank</option>
            <option value="cash">Cash</option>
            <option value="wallet">Wallet (InstaPay, Vodafone Cash)</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label={`Starting balance (${settings.currency})`}>
          <input type="number" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} className="input tabular" />
        </Field>
        <Toggle checked={f.archived} onChange={(archived) => setF({ ...f, archived })} label="Archived" />
      </div>
    </Dialog>
  );
}

function TransferDialog({ accounts, onClose }: { accounts: Bal[]; onClose: () => void }) {
  const { settings } = useApp();
  const { run, pending } = useAction();
  const [f, setF] = React.useState({ date: todayISO(), amount: "", fromAccountId: accounts[0]?.id ?? "", toAccountId: accounts[0]?.id ?? "", fromDivision: "tis" as MoneyDivision, toDivision: "rov" as MoneyDivision, note: "" });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="New transfer"
      description="Money changing hands inside Overflow. It isn't income or an expense, so it doesn't change the total."
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !Number(f.amount)} onClick={() => run(() => saveTransfer(null, { ...f, amount: Number(f.amount) }), { success: "Transfer saved", then: (r) => r.ok && onClose() })}>
            Save transfer
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <Field label={`Amount (${settings.currency})`}>
          <input autoFocus type="number" min={0} value={f.amount} onChange={(e) => set({ amount: e.target.value })} className="input tabular" />
        </Field>
        <Field label="Date">
          <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} className="input" />
        </Field>
        <div className="space-y-3 rounded-md border border-line p-3">
          <div className="text-xs font-medium text-muted">From</div>
          <Select value={f.fromDivision} onChange={(e) => set({ fromDivision: e.target.value as MoneyDivision })} aria-label="From division">
            {DIVISIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
          <Select value={f.fromAccountId} onChange={(e) => set({ fromAccountId: e.target.value })} aria-label="From account">
            <option value="">No account change</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-3 rounded-md border border-line p-3">
          <div className="text-xs font-medium text-muted">To</div>
          <Select value={f.toDivision} onChange={(e) => set({ toDivision: e.target.value as MoneyDivision })} aria-label="To division">
            {DIVISIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
          <Select value={f.toAccountId} onChange={(e) => set({ toAccountId: e.target.value })} aria-label="To account">
            <option value="">No account change</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
        <Field label="Note" className="sm:col-span-2">
          <input value={f.note} onChange={(e) => set({ note: e.target.value })} className="input" placeholder="e.g. TIS term 1 surplus toward MATE travel" />
        </Field>
      </div>
    </Dialog>
  );
}
