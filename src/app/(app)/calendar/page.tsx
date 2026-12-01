import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { isExec } from "@/lib/perm";
import { getTaskRows } from "@/lib/data";
import { getEvents } from "@/lib/queries";
import { PageHeader } from "@/components/ui";
import { CalendarClient } from "./client";

export const metadata = { title: "Calendar" };

export default async function CalendarPage() {
  const me = await requireMe();
  const [tasks, all, db] = await Promise.all([getTaskRows(), getEvents(), getDb()]);
  const attendees = await db.select({ eventId: s.eventAttendees.eventId, userId: s.eventAttendees.userId }).from(s.eventAttendees);
  // meetings only show for the people invited (executives see everything)
  const events = all.filter((e) => {
    if (e.type !== "meeting" || e.cancelled || isExec(me) || e.createdBy === me.id) return !e.cancelled;
    const inv = attendees.filter((a) => a.eventId === e.id);
    return !inv.length || inv.some((a) => a.userId === me.id);
  });
  return (
    <>
      <PageHeader title="Calendar" />
      <CalendarClient tasks={tasks} events={events.map((e) => ({ ...e, attendeeCount: attendees.filter((a) => a.eventId === e.id).length }))} />
    </>
  );
}
