import "server-only";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/url";
import { buildIcs, googleCalendarUrl } from "./ics";
import { emailLayout, escapeHtml, sendMails, type Mail } from "./mail";
import { sendPush } from "./push";

type Meeting = typeof s.events.$inferSelect;

export function meetingEnd(m: Pick<Meeting, "startsAt" | "endsAt">) {
  return m.endsAt ?? new Date(m.startsAt.getTime() + 60 * 60e3);
}

export function formatWhen(d: Date, tz: string, withDay = true) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    ...(withDay ? { weekday: "long", day: "numeric", month: "long" } : {}),
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function reminderLabel(min: number) {
  if (min >= 1440 && min % 1440 === 0) return min === 1440 ? "1 day" : `${min / 1440} days`;
  if (min >= 60 && min % 60 === 0) return min === 60 ? "1 hour" : `${min / 60} hours`;
  return `${min} minutes`;
}

async function people(ids: string[]) {
  if (!ids.length) return [];
  const db = await getDb();
  return db.select({ id: s.users.id, name: s.users.name, email: s.users.email, emailMeetings: s.users.emailMeetings, active: s.users.active }).from(s.users).where(inArray(s.users.id, ids));
}

type Kind = "invite" | "update" | "cancel" | "reminder";

/** Emails a meeting to the given attendees, with a calendar attachment so it shows up in their calendar app. */
export async function emailMeeting(meetingId: string, kind: Kind, recipientIds: string[], extra?: { reminderMin?: number; reason?: string }) {
  const db = await getDb();
  const [m] = await db.select().from(s.events).where(eq(s.events.id, meetingId));
  if (!m || !m.emailAttendees || !recipientIds.length) return { sent: 0, failed: 0, configured: true };
  const settings = await getSettings();
  const tz = settings.timeZone || "Africa/Cairo";
  const attendees = await db.select().from(s.eventAttendees).where(eq(s.eventAttendees.eventId, meetingId));
  const everyone = await people([...new Set([...attendees.map((a) => a.userId), ...(m.createdBy ? [m.createdBy] : [])])]);
  const organizer = everyone.find((p) => p.id === m.createdBy) ?? { name: "Overflow Robotics", email: "overflowrobotics@gmail.com" };
  const end = meetingEnd(m);
  const url = `${appUrl()}/meetings/${m.id}`;
  const where = [m.meetingUrl ? `<a href="${m.meetingUrl}">${escapeHtml(m.meetingUrl.replace(/^https?:\/\//, ""))}</a>` : null, m.location ? escapeHtml(m.location) : null].filter(Boolean).join("<br>");
  const going = attendees.filter((a) => a.rsvp === "yes").length;
  const ics = buildIcs({
    uid: m.id,
    sequence: m.sequence,
    method: kind === "cancel" ? "CANCEL" : "REQUEST",
    start: m.startsAt,
    end,
    allDay: m.allDay,
    title: m.title,
    description: [m.agenda, m.meetingUrl ? `Join: ${m.meetingUrl}` : null, `Details: ${url}`].filter(Boolean).join("\n\n"),
    location: m.meetingUrl ?? m.location ?? undefined,
    url: m.meetingUrl ?? url,
    organizer: { name: organizer.name, email: organizer.email },
    attendees: everyone.filter((p) => p.id !== m.createdBy).map((p) => ({ name: p.name, email: p.email })),
  });
  const heading =
    kind === "invite"
      ? `You're invited: ${m.title}`
      : kind === "update"
        ? `Updated: ${m.title}`
        : kind === "cancel"
          ? `Cancelled: ${m.title}`
          : `Starting in ${reminderLabel(extra?.reminderMin ?? 60)}: ${m.title}`;
  const recipients = everyone.filter((p) => recipientIds.includes(p.id) && p.active && p.emailMeetings);
  const mails: Mail[] = recipients.map((p) => {
    const { html, text } = emailLayout({
      heading,
      intro: kind === "cancel" ? (extra?.reason ? `${organizer.name} cancelled this meeting: ${extra.reason}` : `${organizer.name} cancelled this meeting.`) : kind === "invite" ? `${organizer.name} invited you to a meeting.` : undefined,
      rows: [
        ["When", `${escapeHtml(formatWhen(m.startsAt, tz))} – ${escapeHtml(formatWhen(end, tz, false))}`],
        ...(where ? [["Where", where] as [string, string]] : []),
        ["Organizer", escapeHtml(organizer.name)],
        ["Attendees", `${attendees.length} invited${going ? `, ${going} going` : ""}`],
      ],
      body: kind !== "cancel" && m.agenda ? `Agenda\n${m.agenda}` : undefined,
      button: kind === "cancel" ? undefined : m.meetingUrl ? { label: "Join meeting", url: m.meetingUrl } : { label: "Open in dashboard", url },
      secondary: kind === "cancel" ? { label: "Open in dashboard", url } : m.meetingUrl ? { label: "RSVP in the dashboard", url } : { label: "Add to Google Calendar", url: googleCalendarUrl({ title: m.title, start: m.startsAt, end, details: url, location: m.location ?? undefined }) },
      footer: "You get this because you were invited in the Overflow dashboard. You can turn off meeting emails in your dashboard settings.",
    });
    return { to: `${p.name} <${p.email}>`, subject: heading, html, text, ics: kind === "reminder" ? undefined : { content: ics, method: kind === "cancel" ? "CANCEL" : "REQUEST" } };
  });
  return sendMails(mails);
}

let lastRun = 0;

/** Sends due meeting reminders (dashboard + push + email). Safe to call often: each reminder is claimed once. */
export async function processDueReminders(opts: { throttleMs?: number } = {}) {
  const now = Date.now();
  if (opts.throttleMs && now - lastRun < opts.throttleMs) return { skipped: true };
  lastRun = now;
  const db = await getDb();
  const settings = await getSettings();
  const tz = settings.timeZone || "Africa/Cairo";
  const soon = await db
    .select()
    .from(s.events)
    .where(and(eq(s.events.type, "meeting"), eq(s.events.cancelled, false), gt(s.events.startsAt, new Date(now - 5 * 60e3)), lt(s.events.startsAt, new Date(now + 8 * 864e5))));
  let reminders = 0;
  for (const m of soon) {
    const due = (m.reminders ?? []).filter((r) => m.startsAt.getTime() - r * 60e3 <= now).sort((a, b) => a - b);
    if (!due.length) continue;
    // claim every due offset atomically; only the newly claimed ones get sent
    const claimed = await db
      .insert(s.eventRemindersSent)
      .values(due.map((offsetMin) => ({ eventId: m.id, offsetMin })))
      .onConflictDoNothing()
      .returning();
    if (!claimed.length) continue;
    // if several were due at once (e.g. the server was asleep), only send the most relevant one
    const offset = Math.min(...claimed.map((c) => c.offsetMin));
    if (due.some((d) => d < offset)) continue; // a closer reminder was already sent
    const attendees = await db.select().from(s.eventAttendees).where(eq(s.eventAttendees.eventId, m.id));
    const ids = [...new Set([...attendees.filter((a) => a.rsvp !== "no").map((a) => a.userId), ...(m.createdBy ? [m.createdBy] : [])])];
    if (!ids.length) continue;
    const mins = Math.max(0, Math.round((m.startsAt.getTime() - now) / 60e3));
    const title = mins <= 2 ? `Starting now: ${m.title}` : `In ${reminderLabel(Math.min(offset, mins))}: ${m.title}`;
    const body = `${formatWhen(m.startsAt, tz, mins > 600)}${m.meetingUrl ? " · Tap to join" : m.location ? ` · ${m.location}` : ""}`;
    await db.insert(s.notifications).values(ids.map((userId) => ({ userId, actorId: m.createdBy, title, body, href: `/meetings/${m.id}` })));
    await sendPush(ids, { title, body, url: `/meetings/${m.id}`, tag: `meeting-${m.id}` });
    await emailMeeting(m.id, "reminder", ids, { reminderMin: offset });
    reminders++;
  }
  return { checked: soon.length, reminders };
}
