import { redirect } from "next/navigation";
import { and, asc, eq, gte, isNotNull } from "drizzle-orm";
import { subDays } from "date-fns";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { isFinance, isPR } from "@/lib/perm";
import { PartnersClient } from "./client";

export const metadata = { title: "School partnerships" };

export default async function Page() {
  const me = await requireMe();
  if (!isPR(me) && !isFinance(me)) redirect("/tis");
  const db = await getDb();
  const meetings = await db
    .select({ id: s.events.id, title: s.events.title, startsAt: s.events.startsAt, schoolId: s.events.schoolId, meetingUrl: s.events.meetingUrl, location: s.events.location })
    .from(s.events)
    .where(and(eq(s.events.type, "meeting"), eq(s.events.cancelled, false), isNotNull(s.events.schoolId), gte(s.events.startsAt, subDays(new Date(), 1))))
    .orderBy(asc(s.events.startsAt));
  return <PartnersClient meetings={meetings.map((m) => ({ ...m, startsAt: m.startsAt.toISOString() }))} />;
}
