"use client";

import * as React from "react";
import { format, parseISO } from "date-fns";
import { BadgeCheck, CircleAlert, CircleX } from "lucide-react";
import { verifyCertificate } from "@/lib/actions/tis";
import { Button } from "@/components/ui";

type Result = Awaited<ReturnType<typeof verifyCertificate>>;

export function VerifyClient({ code: initialCode = "", initial }: { code?: string; initial?: Result }) {
  const [code, setCode] = React.useState(initialCode);
  const [name, setName] = React.useState("");
  const [result, setResult] = React.useState<Result | undefined>(initial);
  const [pending, start] = React.useTransition();
  const check = (withName: boolean) =>
    start(async () => {
      setResult(await verifyCertificate(code, withName ? name : undefined));
    });
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-16">
      <div className="w-full max-w-md">
        <img src="/brand/wordmark-dark.png" alt="Overflow Robotics" className="mb-10 h-7 w-auto dark:hidden" />
        <img src="/brand/wordmark-white.png" alt="Overflow Robotics" className="mb-10 hidden h-7 w-auto dark:block" />
        <h1 className="text-lg font-semibold tracking-tight">Verify a certificate</h1>
        <p className="mt-1 text-[13px] text-muted">Enter the code printed on a Tech in Schools certificate, or scan its QR code.</p>
        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            check(false);
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="OVR-XXXX-XXXX" className="input h-9 font-mono" aria-label="Certificate code" />
          <Button variant="primary" className="h-9" disabled={pending || !code.trim()}>
            Check
          </Button>
        </form>

        {result && !result.found && (
          <div className="mt-6 flex gap-3 rounded-lg border border-bad/30 bg-bad/5 p-4 text-[13px]">
            <CircleX className="size-5 shrink-0 text-bad" />
            <div>
              <div className="font-medium text-bad">No certificate with this code</div>
              <div className="mt-0.5 text-muted">Check the code for typos. Genuine codes look like OVR-7K2D-9QF3.</div>
            </div>
          </div>
        )}
        {result?.found && (
          <div className={`mt-6 rounded-lg border p-4 ${result.revoked ? "border-warn/40 bg-warn/5" : "border-ok/30 bg-ok/5"}`}>
            <div className="flex gap-3">
              {result.revoked ? <CircleAlert className="size-5 shrink-0 text-warn" /> : <BadgeCheck className="size-5 shrink-0 text-ok" />}
              <div className="text-[13px]">
                <div className={`font-medium ${result.revoked ? "text-warn" : "text-ok"}`}>{result.revoked ? "This certificate was revoked" : "Genuine certificate"}</div>
                <dl className="mt-2 grid grid-cols-[90px_1fr] gap-y-1 text-muted">
                  <dt>Course</dt>
                  <dd className="text-fg">{result.title}</dd>
                  {result.school && (
                    <>
                      <dt>School</dt>
                      <dd className="text-fg">{result.school}</dd>
                    </>
                  )}
                  <dt>Issued</dt>
                  <dd className="text-fg">{format(parseISO(result.issuedOn), "MMMM d, yyyy")}</dd>
                  <dt>Code</dt>
                  <dd className="font-mono text-fg">{result.code}</dd>
                </dl>
              </div>
            </div>
            <form
              className="mt-4 border-t border-line pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                check(true);
              }}
            >
              <label className="label">Confirm the holder&apos;s name</label>
              <div className="flex gap-2">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name as printed" className="input h-9" />
                <Button className="h-9" disabled={pending || !name.trim()}>
                  Confirm
                </Button>
              </div>
              {result.nameMatches === true && <p className="mt-2 text-[13px] font-medium text-ok">The name matches this certificate.</p>}
              {result.nameMatches === false && <p className="mt-2 text-[13px] font-medium text-bad">The name does not match this certificate.</p>}
              <p className="mt-2 text-xs text-subtle">We don&apos;t store students&apos; names, only a fingerprint that lets us check a name you type.</p>
            </form>
          </div>
        )}
        <p className="mt-10 text-xs text-subtle">Tech in Schools is Overflow Robotics&apos; robotics education program in Alexandria, Egypt.</p>
      </div>
    </main>
  );
}
