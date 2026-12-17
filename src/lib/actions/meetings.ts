"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { addMonths, addWeeks } from "date-fns";
import { z } from "zod";
import { getDb, schema as s } from "@/db";
import type { DB } from "@/db";
import { actor, deny } from "@/lib/auth";
import { isExec, manages, type Me } from "@/lib/perm";
import { log, notify } from "@/lib/log";
import { safe } from "@/lib/safe";
import { getSettings, setSecret } from "@/lib/settings";
import { emailMeeting, formatWhen } from "@/lib/notify/meetings";
import { getSmtp, sendMails, emailLayout, type SmtpConfig } from "@/lib/notify/mail";

const done = () => revalidatePath("/", "layout");
const optStr = z
  .string()
  .trim()
  .max(8000)
  .nullish()
  .transform((v) => v || null);
const optId = z
  .string()
  .uuid()
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);

/** Background email so the action returns immediately. */
function emailLater(fn: () => Promise<unknown>) {
  try {
    after(() => fn().catch((e) => console.error("meeting email", e)));
  } catch {
    void fn();
  }
}

const MeetingInput = z.object({
  title: z.string().trim().min(1, "Give the meeting a title").max(200),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  meetingUrl: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .or(z.literal(""))
    .transform((v) => (v ? (/^https?:\/\//.test(v) ? v : `https://${v}`) : null)),
  location: optStr,
  agenda: optStr,
  attendees: z.array(z.object({ userId: z.string().uuid(), optional: z.boolean() })).max(300),
  reminders: z.array(z.number().int().min(0).max(10080)).max(5),
  emailAttendees: z.boolean(),
  division: z.enum(["rov", "tis", "industry", "shared"]).nullish().or(z.literal("")).transform((v) => v || null),
  subteamId: optId,
  projectId: optId,
  taskId: optId,
  schoolId: optId,
  repeat: z.enum(["none", "weekly", "biweekly", "monthly"]).default("none"),
  repeatCount: z.number().int().min(1).max(52).default(1),
});

async function load(db: DB, id: string) {
  const [m] = await db.select().from(s.events).where(eq(s.events.id, id));
  if (!m || m.type !== "meeting") deny("Meeting not found");
  return m;
}
const canManage = (me: Me, m: { createdBy: string | null; subteamId: string | null }) => m.createdBy === me.id || isExec(me) || (!!m.subteamId && manages(me, m.subteamId));

async function when(m: { startsAt: Date }) {
  const settings = await getSettings();
  return formatWhen(m.startsAt, settings.timeZone || "Africa/Cairo");
}

export async function scheduleMeeting(input: z.input<typeof MeetingInput>) {
  return safe(async () => {
    const me = await actor();
    const v = MeetingInput.parse(input);
    const start = new Date(v.startsAt);
    const end = new Date(v.endsAt);
    if (end <= start) deny("The meeting has to end after it starts.");
    const db = await getDb();
    const count = v.repeat === "none" ? 1 : v.repeatCount;
    const seriesId = count > 1 ? randomUUID() : null;
    const len = end.getTime() - start.getTime();
    const attendees = v.attendees.filter((a) => a.userId !== me.id);
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const st = v.repeat === "monthly" ? addMonths(start, i) : addWeeks(start, v.repeat === "biweekly" ? i * 2 : i);
      const [m] = await db
        .insert(s.events)
        .values({
          title: v.title,
          type: "meeting",
          startsAt: st,
          endsAt: new Date(st.getTime() + len),
          meetingUrl: v.meetingUrl,
          location: v.location,
          agenda: v.agenda,
          reminders: [...new Set(v.reminders)].sort((a, b) => b - a),
          emailAttendees: v.emailAttendees,
          division: v.division,
          subteamId: v.subteamId,
          projectId: v.projectId,
          taskId: v.taskId,
          schoolId: v.schoolId,
          seriesId,
          createdBy: me.id,
        })
        .returning();
      ids.push(m.id);
      await db.insert(s.eventAttendees).values([{ eventId: m.id, userId: me.id, rsvp: "yes" as const }, ...attendees.map((a) => ({ eventId: m.id, userId: a.userId, optional: a.optional }))]);
    }
    const first = ids[0];
    await log(db, me.id, "meeting", first, "scheduled", { title: v.title, occurrences: count });
    await notify(db, me.id, attendees.map((a) => a.userId), {
      title: `${me.name} invited you: ${v.title}`,
      body: `${await when({ startsAt: start })}${count > 1 ? ` · repeats ${v.repeat === "biweekly" ? "every 2 weeks" : v.repeat}, ${count} times` : ""}`,
      href: `/meetings/${first}`,
    });
    const recipients = attendees.map((a) => a.userId);
    // one invite per occurrence keeps each in people's calendars
    emailLater(async () => {
      for (const id of ids) await emailMeeting(id, "invite", recipients);
    });
    done();
    return first;
  });
}

const UpdateInput = MeetingInput.omit({ repeat: true, repeatCount: true }).extend({ scope: z.enum(["one", "future"]).default("one") });

export async function updateMeeting(id: string, input: z.input<typeof UpdateInput>) {
  return safe(async () => {
    const me = await actor();
    const v = UpdateInput.parse(input);
    const db = await getDb();
    const m = await load(db, id);
    if (!canManage(me, m)) deny("Only the organizer can edit this meeting.");
    const start = new Date(v.startsAt);
    const end = new Date(v.endsAt);
    if (end <= start) deny("The meeting has to end after it starts.");
    const targets =
      v.scope === "future" && m.seriesId
        ? await db.select().from(s.events).where(and(eq(s.events.seriesId, m.seriesId), gte(s.events.startsAt, m.startsAt), eq(s.events.cancelled, false)))
        : [m];
    const shift = start.getTime() - m.startsAt.getTime();
    const len = end.getTime() - start.getTime();
    const wanted = v.attendees.filter((a) => a.userId !== m.createdBy);
    for (const t of targets) {
      const st = new Date(t.startsAt.getTime() + shift);
      const timeChanged = shift !== 0 || len !== (t.endsAt ?? t.startsAt).getTime() - t.startsAt.getTime() || v.meetingUrl !== t.meetingUrl || v.location !== t.location;
      await db
        .update(s.events)
        .set({
          title: v.title,
          startsAt: st,
          endsAt: new Date(st.getTime() + len),
          meetingUrl: v.meetingUrl,
          location: v.location,
          agenda: v.agenda,
          reminders: [...new Set(v.reminders)].sort((a, b) => b - a),
          emailAttendees: v.emailAttendees,
          division: v.division,
          subteamId: v.subteamId,
          projectId: v.projectId,
          taskId: v.taskId,
          schoolId: v.schoolId,
          sequence: t.sequence + 1,
        })
        .where(eq(s.events.id, t.id));
      if (shift !== 0) await db.delete(s.eventRemindersSent).where(eq(s.eventRemindersSent.eventId, t.id));
      const current = await db.select().from(s.eventAttendees).where(eq(s.eventAttendees.eventId, t.id));
      const added = wanted.filter((a) => !current.some((c) => c.userId === a.userId));
      const removed = current.filter((c) => c.userId !== m.createdBy && !wanted.some((a) => a.userId === c.userId));
      if (added.length) await db.insert(s.eventAttendees).values(added.map((a) => ({ eventId: t.id, userId: a.userId, optional: a.optional })));
      for (const a of wanted) {
        const c = current.find((x) => x.userId === a.userId);
        if (c && c.optional !== a.optional) await db.update(s.eventAttendees).set({ optional: a.optional }).where(and(eq(s.eventAttendees.eventId, t.id), eq(s.eventAttendees.userId, a.userId)));
      }
      // removed people get a cancellation for their calendar before they're dropped
      if (removed.length) {
        const ids = removed.map((r) => r.userId);
        await emailMeeting(t.id, "cancel", ids, { reason: "You were removed from this meeting." });
        await db.delete(s.eventAttendees).where(and(eq(s.eventAttendees.eventId, t.id), inArray(s.eventAttendees.userId, ids)));
      }
      const stay = current.filter((c) => !removed.some((r) => r.userId === c.userId)).map((c) => c.userId);
      emailLater(async () => {
        if (added.length) await emailMeeting(t.id, "invite", added.map((a) => a.userId));
        if (timeChanged) await emailMeeting(t.id, "update", stay);
      });
      if (t.id === m.id) {
        await notify(db, me.id, added.map((a) => a.userId), { title: `${me.name} invited you: ${v.title}`, body: await when({ startsAt: st }), href: `/meetings/${t.id}` });
        if (timeChanged) await notify(db, me.id, stay, { title: `Meeting changed: ${v.title}`, body: `Now ${await when({ startsAt: st })}`, href: `/meetings/${t.id}` });
      }
    }
    await log(db, me.id, "meeting", id, "updated", { title: v.title, scope: v.scope, count: targets.length });
    done();
  });
}

export async function cancelMeeting(id: string, scope: "one" | "future", reason: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const m = await load(db, id);
    if (!canManage(me, m)) deny("Only the organizer can cancel this meeting.");
    const targets = scope === "future" && m.seriesId ? await db.select().from(s.events).where(and(eq(s.events.seriesId, m.seriesId), gte(s.events.startsAt, m.startsAt), eq(s.events.cancelled, false))) : [m];
    for (const t of targets) {
      await db.update(s.events).set({ cancelled: true, sequence: t.sequence + 1 }).where(eq(s.events.id, t.id));
      const people = (await db.select().from(s.eventAttendees).where(eq(s.eventAttendees.eventId, t.id))).map((a) => a.userId);
      emailLater(() => emailMeeting(t.id, "cancel", people, { reason: reason.trim() || undefined }));
      if (t.id === m.id) await notify(db, me.id, people, { title: `Cancelled: ${m.title}`, body: reason.trim() || (await when(m)), href: `/meetings/${m.id}` });
    }
    await log(db, me.id, "meeting", id, "cancelled", { title: m.title, count: targets.length });
    done();
  });
}

export async function rsvp(id: string, answer: "yes" | "maybe" | "no", note?: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const m = await load(db, id);
    const [a] = await db.select().from(s.eventAttendees).where(and(eq(s.eventAttendees.eventId, id), eq(s.eventAttendees.userId, me.id)));
    if (!a) deny("You're not invited to this meeting.");
    await db
      .update(s.eventAttendees)
      .set({ rsvp: answer, rsvpNote: note?.trim() || null })
      .where(and(eq(s.eventAttendees.eventId, id), eq(s.eventAttendees.userId, me.id)));
    if (answer !== a.rsvp && m.createdBy !== me.id) {
      const word = { yes: "is going to", maybe: "might attend", no: "can't attend" }[answer];
      await db.insert(s.notifications).values({ userId: m.createdBy!, actorId: me.id, title: `${me.name} ${word} ${m.title}`, body: note?.trim() || undefined, href: `/meetings/${id}` });
    }
    done();
  });
}

export async function saveMinutes(id: string, minutes: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const m = await load(db, id);
    const invited = (await db.select().from(s.eventAttendees).where(and(eq(s.eventAttendees.eventId, id), eq(s.eventAttendees.userId, me.id)))).length > 0;
    if (!invited && !canManage(me, m)) deny("Only attendees can edit the notes.");
    await db.update(s.events).set({ minutes: z.string().max(50000).parse(minutes) }).where(eq(s.events.id, id));
    done();
  });
}

export async function markAttendance(id: string, rows: { userId: string; attended: boolean | null }[]) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const m = await load(db, id);
    if (!canManage(me, m)) deny("Only the organizer can take attendance.");
    for (const r of rows) await db.update(s.eventAttendees).set({ attended: r.attended }).where(and(eq(s.eventAttendees.eventId, id), eq(s.eventAttendees.userId, r.userId)));
    done();
  });
}

/** Nudges people who haven't answered (dashboard + push). */
export async function nudgePending(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const m = await load(db, id);
    if (!canManage(me, m)) deny();
    const pending = (await db.select().from(s.eventAttendees).where(and(eq(s.eventAttendees.eventId, id), eq(s.eventAttendees.rsvp, "pending")))).map((a) => a.userId);
    await notify(db, me.id, pending, { title: `Please RSVP: ${m.title}`, body: await when(m), href: `/meetings/${id}` });
    return pending.length;
  });
}

/* ───────── Email settings (admins / executives) ───────── */

const SmtpInput = z.object({
  host: z.string().trim().min(1).max(200),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().min(1).max(200),
  pass: z.string().max(500), // empty = keep the saved one
  fromName: z.string().trim().max(100),
  fromEmail: z.string().trim().max(200),
});

export async function saveSmtp(input: z.input<typeof SmtpInput>, sendTestTo?: string) {
  return safe(async () => {
    const me = await actor();
    if (!isExec(me)) deny("Only admins, the CEO, CFO or Operations can change email settings.");
    const v = SmtpInput.parse(input);
    const current = await getSmtp();
    const cfg: SmtpConfig = { ...v, pass: v.pass ? v.pass.replace(/\s+/g, "") : (current?.pass ?? "") };
    if (!cfg.pass) deny("Enter the password (for Gmail, an app password).");
    if (sendTestTo) {
      const { html, text } = emailLayout({ heading: "Email is working", intro: "The Overflow dashboard can now send meeting invites and reminders from this account.", footer: "Sent from the dashboard's email settings." });
      const r = await sendMails([{ to: sendTestTo, subject: "Overflow dashboard: test email", html, text }], cfg);
      if (!r.sent) {
        const db = await getDb();
        const [last] = await db.select().from(s.emailLog).orderBy(desc(s.emailLog.createdAt)).limit(1);
        deny(`Couldn't send with these settings. ${last?.error ?? "Check the host, port, username and password."}`);
      }
    }
    await setSecret("smtp", cfg);
    const db = await getDb();
    await log(db, me.id, "settings", me.id, "email_updated", { host: cfg.host, user: cfg.user });
    done();
  });
}
