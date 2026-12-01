import { redirect } from "next/navigation";
import { and, asc, gte, ne } from "drizzle-orm";
import { subDays, format } from "date-fns";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { getEvents } from "@/lib/queries";
import { inDivision, managesDivision } from "@/lib/perm";
import { PageHeader } from "@/components/ui";
import { CoverageClient } from "./client";

export const metadata = { title: "Media coverage" };

export default async function Page() {
  const me = await requireMe();
  if (!inDivision(me, "shared") && !managesDivision(me, "tis")) redirect("/");
  const db = await getDb();
  const from = format(subDays(new Date(), 1), "yyyy-MM-dd");
  const [events, sessions, staff, schools, lessons] = await Promise.all([
    getEvents(subDays(new Date(), 1).toISOString()),
    db.select().from(s.tisSessions).where(and(gte(s.tisSessions.date, from), ne(s.tisSessions.status, "cancelled"))).orderBy(asc(s.tisSessions.date)),
    db.select().from(s.sessionStaff),
    db.select({ id: s.schools.id, name: s.schools.name, color: s.schools.color }).from(s.schools),
    db.select({ id: s.lessons.id, title: s.lessons.title }).from(s.lessons),
  ]);
  const items = [
    ...events.map((e) => ({ kind: "event" as const, id: e.id, title: e.title, date: e.startsAt, allDay: e.allDay, where: e.location, division: e.division, needsCoverage: e.needsCoverage, media: e.staff })),
    ...sessions
      .map((x) => ({ x, media: staff.filter((st) => st.sessionId === x.id && st.role === "media") }))
      .filter(({ x, media }) => x.needsCoverage || media.length)
      .map(({ x, media }) => ({
        kind: "session" as const,
        id: x.id,
        title: `TIS · ${lessons.find((l) => l.id === x.lessonId)?.title ?? x.title ?? "Session"}`,
        date: `${x.date}T${x.startTime ?? "00:00"}:00`,
        allDay: !x.startTime,
        where: schools.find((sc) => sc.id === x.schoolId)?.name ?? null,
        division: "tis" as const,
        needsCoverage: x.needsCoverage,
        media: media.map((m) => ({ userId: m.userId, role: null as string | null })),
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <PageHeader title="Media coverage" />
      <CoverageClient items={items} canAssign={managesDivision(me, "shared")} />
    </>
  );
}
