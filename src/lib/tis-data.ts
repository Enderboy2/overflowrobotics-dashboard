import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";

export async function getTisData() {
  const db = await getDb();
  const [schools, staff, tracks, lessons, classes, sessions, sessionStaff, receivables] = await Promise.all([
    db.select().from(s.schools).orderBy(asc(s.schools.name)),
    db.select().from(s.schoolStaff),
    db.select().from(s.tracks).orderBy(asc(s.tracks.sort)),
    db.select().from(s.lessons).orderBy(asc(s.lessons.sort)),
    db.select().from(s.classes).orderBy(asc(s.classes.name)),
    db.select().from(s.tisSessions).orderBy(asc(s.tisSessions.date), asc(s.tisSessions.startTime)),
    db.select().from(s.sessionStaff),
    db.select().from(s.receivables).where(eq(s.receivables.division, "tis")).orderBy(desc(s.receivables.createdAt)),
  ]);
  return {
    schools: schools.map((x) => ({ ...x, createdAt: x.createdAt.toISOString() })),
    staff,
    tracks,
    lessons,
    classes,
    sessions: sessions.map((x) => ({
      ...x,
      createdAt: x.createdAt.toISOString(),
      deliveredAt: x.deliveredAt?.toISOString() ?? null,
      staff: sessionStaff.filter((st) => st.sessionId === x.id),
    })),
    receivables: receivables.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
}

export type TisData = Awaited<ReturnType<typeof getTisData>>;
export type TisSession = TisData["sessions"][number];
export type TisSchool = TisData["schools"][number];
