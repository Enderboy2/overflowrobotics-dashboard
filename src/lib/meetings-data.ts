import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { isExec, type Me } from "@/lib/perm";

/** Meetings this person can see: ones they organize or are invited to (executives see all). */
export async function getMeetings(me: Me, ids?: string[]) {
  const db = await getDb();
  const [rows, attendees] = await Promise.all([
    db.select().from(s.events).where(ids ? inArray(s.events.id, ids) : eq(s.events.type, "meeting")).orderBy(asc(s.events.startsAt)),
    db.select().from(s.eventAttendees),
  ]);
  return rows
    .filter((m) => m.type === "meeting")
    .map((m) => ({
      ...m,
      startsAt: m.startsAt.toISOString(),
      endsAt: m.endsAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
      attendees: attendees.filter((a) => a.eventId === m.id).map((a) => ({ userId: a.userId, optional: a.optional, rsvp: a.rsvp, rsvpNote: a.rsvpNote, attended: a.attended })),
    }))
    .filter((m) => isExec(me) || m.createdBy === me.id || m.attendees.some((a) => a.userId === me.id) || m.attendees.length === 0);
}

export type MeetingRow = Awaited<ReturnType<typeof getMeetings>>[number];
