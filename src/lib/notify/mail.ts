import "server-only";
import nodemailer from "nodemailer";
import { getDb, schema as s } from "@/db";
import { getSecret } from "@/lib/settings";

export type SmtpConfig = { host: string; port: number; secure: boolean; user: string; pass: string; fromName: string; fromEmail: string };

export async function getSmtp(): Promise<SmtpConfig | null> {
  const cfg = await getSecret<SmtpConfig>("smtp");
  return cfg?.host && cfg.user && cfg.pass ? cfg : null;
}

export type Mail = { to: string; subject: string; html: string; text: string; ics?: { content: string; method: "REQUEST" | "CANCEL" | "PUBLISH" } };

/** Sends mail through the team's SMTP account (e.g. Gmail with an app password). Logs every attempt. */
export async function sendMails(mails: Mail[], cfgOverride?: SmtpConfig) {
  if (!mails.length) return { sent: 0, failed: 0, configured: true };
  const cfg = cfgOverride ?? (await getSmtp());
  if (!cfg) return { sent: 0, failed: 0, configured: false };
  const transport = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: { user: cfg.user, pass: cfg.pass } });
  const db = await getDb();
  let sent = 0;
  let failed = 0;
  for (const m of mails) {
    try {
      await transport.sendMail({
        from: { name: cfg.fromName || "Overflow Robotics", address: cfg.fromEmail || cfg.user },
        to: m.to,
        subject: m.subject,
        text: m.text,
        html: m.html,
        ...(m.ics ? { icalEvent: { method: m.ics.method, filename: "invite.ics", content: m.ics.content } } : {}),
      });
      sent++;
      await db.insert(s.emailLog).values({ to: m.to, subject: m.subject, ok: true });
    } catch (e) {
      failed++;
      await db.insert(s.emailLog).values({ to: m.to, subject: m.subject, ok: false, error: (e as Error).message.slice(0, 500) });
    }
  }
  transport.close();
  return { sent, failed, configured: true };
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain, readable email layout matching the dashboard. */
export function emailLayout(o: { heading: string; intro?: string; rows?: [string, string][]; button?: { label: string; url: string }; secondary?: { label: string; url: string }; body?: string; footer: string }) {
  const rows = (o.rows ?? [])
    .map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#64605d;white-space:nowrap;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0;color:#201e1d">${v}</td></tr>`)
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f7f6f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;font-size:14px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;padding:32px 16px">
<div style="font-weight:600;font-size:13px;letter-spacing:.02em;color:#d62e14;margin-bottom:16px">OVERFLOW ROBOTICS</div>
<div style="background:#fff;border:1px solid #e7e4e1;border-radius:10px;padding:24px">
<h1 style="margin:0 0 8px;font-size:18px;color:#201e1d">${escapeHtml(o.heading)}</h1>
${o.intro ? `<p style="margin:0 0 16px;color:#64605d">${escapeHtml(o.intro)}</p>` : ""}
${rows ? `<table style="border-collapse:collapse;margin:0 0 16px">${rows}</table>` : ""}
${o.body ? `<div style="margin:0 0 16px;padding:12px;background:#f7f6f5;border-radius:8px;color:#201e1d;white-space:pre-wrap">${escapeHtml(o.body)}</div>` : ""}
${o.button ? `<a href="${o.button.url}" style="display:inline-block;background:#d62e14;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">${escapeHtml(o.button.label)}</a>` : ""}
${o.secondary ? `<a href="${o.secondary.url}" style="display:inline-block;margin-left:12px;color:#201e1d">${escapeHtml(o.secondary.label)}</a>` : ""}
</div>
<p style="color:#98938f;font-size:12px;margin-top:16px">${escapeHtml(o.footer)}</p>
</div></body></html>`;
  const text = [o.heading, o.intro, ...(o.rows ?? []).map(([k, v]) => `${k}: ${v.replace(/<[^>]+>/g, "")}`), o.body, o.button ? `${o.button.label}: ${o.button.url}` : "", o.secondary ? `${o.secondary.label}: ${o.secondary.url}` : "", "", o.footer]
    .filter((x) => x !== undefined && x !== null)
    .join("\n");
  return { html, text };
}
export { escapeHtml };
