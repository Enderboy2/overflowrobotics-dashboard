"use client";

import * as React from "react";
import Link from "next/link";
import { Building2, Mail, Phone, Plus } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Button, Card, Empty } from "@/components/ui";
import { ClientDialog, useIndustry } from "@/components/industry";
import { money } from "@/lib/utils";

export function ClientsClient() {
  const ind = useIndustry();
  const { settings } = useApp();
  const [edit, setEdit] = React.useState<string | "new" | null>(null);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-4 md:px-6">
      {ind.isManager && (
        <div className="mb-3 flex justify-end">
          <Button size="sm" variant="primary" onClick={() => setEdit("new")}>
            <Plus />
            Add client
          </Button>
        </div>
      )}
      {!ind.clients.length ? (
        <Empty icon={<Building2 />} title="No clients yet" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ind.clients.map((c) => {
            const projects = ind.projects.filter((p) => p.clientId === c.id);
            const paid = ind.receivables.filter((r) => projects.some((p) => p.id === r.projectId) && r.status === "received").reduce((a, r) => a + r.amount, 0);
            return (
              <Card key={c.id}>
                <button onClick={() => setEdit(c.id)} className="block w-full p-4 text-left">
                  <div className="text-[13.5px] font-semibold">{c.name}</div>
                  <div className="text-xs text-muted">{[c.sector, c.address].filter(Boolean).join(" · ")}</div>
                  {c.contactName && (
                    <div className="mt-2 text-[13px]">
                      {c.contactName}
                      {c.contactRole && <span className="text-muted">, {c.contactRole}</span>}
                    </div>
                  )}
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
                    {c.contactPhone && (
                      <span className="flex items-center gap-1">
                        <Phone className="size-3" />
                        {c.contactPhone}
                      </span>
                    )}
                    {c.contactEmail && (
                      <span className="flex items-center gap-1">
                        <Mail className="size-3" />
                        {c.contactEmail}
                      </span>
                    )}
                  </div>
                </button>
                <div className="border-t border-line px-4 py-2.5">
                  {projects.map((p) => (
                    <Link key={p.id} href={`/industry/${p.id}`} className="flex items-center gap-2 py-0.5 text-[13px] hover:underline">
                      <span className="size-1.5 rounded-full" style={{ background: ind.phase(p.phaseId)?.color }} />
                      <span className="truncate">{p.name}</span>
                    </Link>
                  ))}
                  {!projects.length && <span className="text-xs text-subtle">No projects</span>}
                  {paid > 0 && <div className="tabular mt-1 text-xs text-muted">Paid us {money(paid, settings.currency, { compact: true })}</div>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {edit && <ClientDialog client={edit === "new" ? undefined : ind.clients.find((c) => c.id === edit)} onClose={() => setEdit(null)} />}
    </div>
  );
}
