import { redirect } from "next/navigation";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { addDays, format, subDays } from "date-fns";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { inDivision, isLead, managesDivision } from "@/lib/perm";
import { PageHeader } from "@/components/ui";
import { CoverageClient, type CoverageItem } from "./client";

export const metadata = { title: "Media coverage" };

export default async function Page() {
  const me = await requireMe();
  if (!inDivision(me, "shared") && !isLead(me)) redirect("/");
  const db = await getDb();
  const from = subDays(new Date(), 1);
  const until = addDays(new Date(), 90);
  const [events, eventStaff, sessions, sessionStaff, schools, lessons] = await Promise.all([
    db
      .select()
      .from(s.events)
      .where(and(gte(s.events.startsAt, from), lte(s.events.startsAt, until), eq(s.events.cancelled, false), ne(s.events.type, "deadline")))
      .orderBy(asc(s.events.startsAt)),
    db.select().from(s.eventStaff),
    db
      .select()
      .from(s.tisSessions)
      .where(and(gte(s.tisSessions.date, format(from, "yyyy-MM-dd")), lte(s.tisSessions.date, format(until, "yyyy-MM-dd")), eq(s.tisSessions.status, "scheduled")))
      .orderBy(asc(s.tisSessions.date)),
    db.select().from(s.sessionStaff).where(eq(s.sessionStaff.role, "media")),
    db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools),
    db.select({ id: s.lessons.id, title: s.lessons.title }).from(s.lessons),
  ]);
  const ids = [...events.map((e) => e.id), ...sessions.map((x) => x.id)];
  const avail = ids.length ? await db.select().from(s.availability).where(and(eq(s.availability.purpose, "cover"), inArray(s.availability.itemId, ids))) : [];
  const items: CoverageItem[] = [
    ...events.map((e) => ({
      kind: "event" as const,
      id: e.id,
      title: e.title,
      start: e.startsAt.toISOString(),
      allDay: e.allDay,
      where: e.location,
      division: e.division,
      type: e.type,
      needsCoverage: e.needsCoverage,
      assigned: eventStaff.filter((x) => x.eventId === e.id).map((x) => x.userId),
      responses: avail.filter((a) => a.itemId === e.id).map((a) => ({ userId: a.userId, status: a.status, note: a.note })),
    })),
    ...sessions.map((x) => ({
      kind: "session" as const,
      id: x.id,
      title: `TIS · ${lessons.find((l) => l.id === x.lessonId)?.title ?? x.title ?? "Session"}`,
      start: new Date(`${x.date}T${x.startTime ?? "09:00"}:00`).toISOString(),
      allDay: !x.startTime,
      where: schools.find((sc) => sc.id === x.schoolId)?.name ?? null,
      division: "tis" as const,
      type: "tis",
      needsCoverage: x.needsCoverage,
      assigned: sessionStaff.filter((st) => st.sessionId === x.id).map((st) => st.userId),
      responses: avail.filter((a) => a.itemId === x.id).map((a) => ({ userId: a.userId, status: a.status, note: a.note })),
    })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  return (
    <>
      <PageHeader title="Media coverage" />
      <CoverageClient items={items} canAssign={managesDivision(me, "shared")} canRequest={isLead(me)} />
    </>
  );
}
